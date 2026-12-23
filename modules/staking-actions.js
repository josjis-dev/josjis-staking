
import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

const {
    Contract,
    Interface,
    parseUnits,
    formatUnits
} = await import(APP_CONFIG.dependencies.ethers.source);

import {
    CONFIG,
    TOKEN_ABI,
    STAKING_ABI
} from "./config.js";

import {
    RPC
} from "https://josjis.dev/assets/js/core/public/rpc.js";

import {
    Token
} from "https://josjis.dev/assets/js/core/public/token.js";

import {
    Transaction
} from "https://josjis.dev/assets/js/core/public/transaction.js";

import {
    getSignerContracts,
    getWalletProvider
} from "./wallet.js";

const tokenInterface = new Interface(TOKEN_ABI);

function serializeError(error) {
    const seen = new WeakSet();

    function clean(value, depth = 0) {
        if (value === null || value === undefined) return null;
        if (typeof value === "bigint") return value.toString();

        if (
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
        ) {
            return value;
        }

        if (typeof value !== "object") return String(value);
        if (depth > 5) return "[MAX_DEPTH]";
        if (seen.has(value)) return "[CIRCULAR]";

        seen.add(value);

        if (Array.isArray(value)) {
            return value.map(item => clean(item, depth + 1));
        }

        const result = {};

        for (const key of [
            "name",
            "message",
            "code",
            "shortMessage",
            "reason",
            "action",
            "method",
            "data",
            "error",
            "info",
            "cause",
            "status",
            "statusText",
            "body",
            "response",
            "requestBody",
            "transaction",
            "args"
        ]) {
            try {
                if (value[key] !== undefined) {
                    result[key] = clean(value[key], depth + 1);
                }
            } catch {
                result[key] = "[UNREADABLE]";
            }
        }

        return result;
    }

    try {
        return JSON.stringify(clean(error));
    } catch (serializationError) {
        return JSON.stringify({
            message: error?.message || String(error),
            serializationError: serializationError?.message || String(serializationError)
        });
    }
}

function validateAmount(amount) {
    if (typeof amount !== "string" && typeof amount !== "number") {
        throw new Error("Invalid JJS amount.");
    }

    const value = String(amount).trim();
    const decimals = Number(CONFIG.decimals);

    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
        throw new Error("Invalid JJS token decimal configuration.");
    }

    const pattern = new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);

    if (!pattern.test(value)) {
        throw new Error("Enter a valid JJS amount.");
    }

    const parsedAmount = parseUnits(value, decimals);

    if (parsedAmount <= 0n) {
        throw new Error("Amount must be greater than zero.");
    }

    return parsedAmount;
}

function validatePositionId(positionId) {
    let id;

    try {
        id = BigInt(positionId);
    } catch {
        throw new Error("Invalid staking position ID.");
    }

    if (id <= 0n) {
        throw new Error("Position ID must be greater than zero.");
    }

    return id;
}

async function readStaking(callback) {
    return RPC.rpcRequest(async provider => {
        const contract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        return callback(contract);
    });
}

async function validateReadNetwork() {
    const network = await RPC.rpcRequest(
        provider => provider.getNetwork()
    );

    if (Number(network.chainId) !== Number(CONFIG.chainId)) {
        throw new Error(`Wrong read RPC network: ${network.chainId}`);
    }

    return network;
}

async function getContractCode(address) {
    return RPC.rpcRequest(
        provider => provider.getCode(address)
    );
}

async function waitForTransaction(transaction) {
    const hash = transaction?.hash;

    if (
        typeof hash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(hash)
    ) {
        throw new Error("Wallet did not return a valid transaction hash.");
    }

    const provider = await RPC.getHealthyProvider();

    const receipt = await provider.waitForTransaction(
        hash,
        CONFIG.transactionConfirmations,
        CONFIG.transactionTimeout
    );

    if (!receipt) {
        throw new Error(
            "Transaction confirmation timed out. Check the transaction hash before retrying."
        );
    }

    if (Number(receipt.status) !== 1) {
        throw new Error("Transaction failed on Polygon.");
    }

    return receipt;
}

async function checkContractCode(address, label) {
    const code = await getContractCode(address);

    if (!code || code === "0x") {
        throw new Error(`${label} contract code not found.`);
    }

    return true;
}

export async function getJJSWalletStatus() {
    let stage = "START";

    try {
        stage = "GET_WALLET_SIGNER";

        const { signer, address } = await getSignerContracts();

        if (!signer || !address) {
            throw new Error("Wallet signer is unavailable.");
        }

        stage = "CHECK_NETWORK";
        const network = await validateReadNetwork();

        stage = "CHECK_TOKEN_CODE";
        await checkContractCode(CONFIG.tokenAddress, "JJS token");

        stage = "CHECK_STAKING_CODE";
        await checkContractCode(CONFIG.stakingAddress, "Staking");

        stage = "READ_BALANCE";

        const balanceResult = await Token.getTokenBalance(
            "JJS",
            address
        );

        const balance = balanceResult.raw;

        stage = "READ_ALLOWANCE";

        const allowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        const allowance = allowanceResult.raw;

        return {
            address,
            tokenAddress: CONFIG.tokenAddress,
            stakingAddress: CONFIG.stakingAddress,
            balance,
            allowance,
            formattedBalance: formatUnits(balance, CONFIG.decimals),
            formattedAllowance: formatUnits(allowance, CONFIG.decimals),
            hasBalance: balance > 0n,
            hasAllowance: allowance > 0n,
            network: Number(network.chainId),
            tokenCodeValid: true,
            stakingCodeValid: true,
            diagnosticStage: "COMPLETE"
        };
    } catch (error) {
        console.error("[JJS WALLET STATUS]", {
            stage,
            error: serializeError(error)
        });

        throw new Error(
            `JJS diagnostic failed at ${stage}: ${serializeError(error)}`
        );
    }
}

export async function approveJJS(amount) {
    let stage = "VALIDATE_AMOUNT";

    try {
        const parsedAmount = validateAmount(amount);

        stage = "GET_SIGNER";

        const { signer, address } = await getSignerContracts();

        if (!signer || !address) {
            throw new Error("Wallet signer is unavailable.");
        }

        stage = "GET_WALLET_PROVIDER";

        const walletProvider = getWalletProvider();

        if (
            !walletProvider ||
            typeof walletProvider.request !== "function"
        ) {
            throw new Error("JosJis Core wallet provider is unavailable.");
        }

        stage = "CHECK_WALLET_NETWORK";

        const walletChainId = await walletProvider.request({
            method: "eth_chainId"
        });

        if (Number(BigInt(walletChainId)) !== Number(CONFIG.chainId)) {
            throw new Error("Wallet is not connected to Polygon Mainnet.");
        }

        stage = "CHECK_WALLET_ACCOUNT";

        const accounts = await walletProvider.request({
            method: "eth_accounts"
        });

        if (!Array.isArray(accounts) || accounts.length === 0) {
            throw new Error("No connected wallet account found.");
        }

        if (accounts[0].toLowerCase() !== address.toLowerCase()) {
            throw new Error("Wallet account does not match signer address.");
        }

        stage = "CHECK_READ_RPC_NETWORK";
        await validateReadNetwork();

        stage = "READ_ALLOWANCE";

        const allowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        if (allowanceResult.raw >= parsedAmount) {
            return {
                approved: true,
                alreadyApproved: true,
                allowance: allowanceResult.raw,
                formattedAllowance: formatUnits(
                    allowanceResult.raw,
                    CONFIG.decimals
                )
            };
        }

        stage = "CHECK_TOKEN_CODE";
        await checkContractCode(CONFIG.tokenAddress, "JJS token");

        stage = "ESTIMATE_APPROVE_GAS";

        const approveData = tokenInterface.encodeFunctionData(
            "approve",
            [CONFIG.stakingAddress, parsedAmount]
        );

        const estimatedGas = await RPC.rpcRequest(provider =>
            provider.estimateGas({
                from: address,
                to: CONFIG.tokenAddress,
                data: approveData,
                value: 0n
            })
        );

        if (estimatedGas <= 0n) {
            throw new Error("Gas estimation returned zero.");
        }

        stage = "SEND_APPROVE_TO_WALLET";

        const approvalTransaction = await Transaction.approveToken(
            "JJS",
            CONFIG.stakingAddress,
            amount
        );

        stage = "WAIT_APPROVAL_CONFIRMATION";

        const receipt = await waitForTransaction(approvalTransaction);

        stage = "VERIFY_ALLOWANCE";

        const updatedAllowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        const updatedAllowance = updatedAllowanceResult.raw;

        if (updatedAllowance < parsedAmount) {
            throw new Error(
                "Transaction confirmed, but allowance is still insufficient."
            );
        }

        return {
            approved: true,
            alreadyApproved: false,
            transactionHash: approvalTransaction.hash,
            allowance: updatedAllowance,
            formattedAllowance: formatUnits(
                updatedAllowance,
                CONFIG.decimals
            ),
            estimatedGas,
            receipt
        };
    } catch (error) {
        console.error("[JJS APPROVE DIAGNOSTIC]", {
            stage,
            timestamp: new Date().toISOString(),
            tokenAddress: CONFIG.tokenAddress,
            stakingAddress: CONFIG.stakingAddress,
            chainId: CONFIG.chainId,
            error: serializeError(error)
        });

        throw new Error(
            `APPROVE FAILED [${stage}]: ${serializeError(error)}`
        );
    }
}

export async function stakeJJS(amount, duration) {
    const parsedAmount = validateAmount(amount);

    let parsedDuration;

    try {
        parsedDuration = BigInt(duration);
    } catch {
        throw new Error("Invalid staking duration.");
    }

    if (parsedDuration <= 0n) {
        throw new Error("Staking duration must be greater than zero.");
    }

    const { stakingContract, address } = await getSignerContracts();

    if (!stakingContract || !address) {
        throw new Error("Staking contract or wallet is unavailable.");
    }

    await validateReadNetwork();

    const allowanceResult = await Token.getAllowance(
        "JJS",
        address,
        CONFIG.stakingAddress
    );

    if (allowanceResult.raw < parsedAmount) {
        throw new Error(
            "Insufficient JJS allowance. Approve JJS before staking."
        );
    }

    const durationConfig = await readStaking(contract =>
        contract.durationConfigs(parsedDuration)
    );

    if (!durationConfig.enabled) {
        throw new Error("This staking duration is not enabled.");
    }

    const paused = await readStaking(contract =>
        contract.stakingPaused()
    );

    if (paused) {
        throw new Error("Staking is currently paused.");
    }

    const transaction = await stakingContract.stake(
        parsedAmount,
        parsedDuration
    );

    const receipt = await waitForTransaction(transaction);

    let positionId = null;

    for (const log of receipt.logs) {
        try {
            const parsedLog = stakingContract.interface.parseLog(log);

            if (
                parsedLog?.name === "Staked" &&
                parsedLog.args.user.toLowerCase() === address.toLowerCase()
            ) {
                positionId = parsedLog.args.id;
                break;
            }
        } catch {
            // Ignore logs from other contracts.
        }
    }

    return {
        success: true,
        positionId,
        transactionHash: transaction.hash,
        receipt
    };
}

export async function withdrawPrincipal(positionId) {
    const id = validatePositionId(positionId);

    const { stakingContract, address } = await getSignerContracts();

    if (!stakingContract || !address) {
        throw new Error("Staking contract or wallet is unavailable.");
    }

    await validateReadNetwork();

    const position = await readStaking(contract =>
        contract.positions(id)
    );

    if (position.user.toLowerCase() !== address.toLowerCase()) {
        throw new Error(
            "This staking position does not belong to your wallet."
        );
    }

    if (position.principalWithdrawn) {
        throw new Error("Principal has already been withdrawn.");
    }

    const currentTime = BigInt(Math.floor(Date.now() / 1000));

    if (currentTime < position.unlockTime) {
        throw new Error("Staking lock period has not ended.");
    }

    const transaction = await stakingContract.withdrawPrincipal(id);
    const receipt = await waitForTransaction(transaction);

    return {
        success: true,
        positionId: id,
        transactionHash: transaction.hash,
        receipt
    };
}

export async function claimReward(positionId) {
    const id = validatePositionId(positionId);

    const { stakingContract, address } = await getSignerContracts();

    if (!stakingContract || !address) {
        throw new Error("Staking contract or wallet is unavailable.");
    }

    await validateReadNetwork();

    const position = await readStaking(contract =>
        contract.positions(id)
    );

    if (position.user.toLowerCase() !== address.toLowerCase()) {
        throw new Error(
            "This staking position does not belong to your wallet."
        );
    }

    if (position.rewardClaimed) {
        throw new Error("Reward has already been claimed.");
    }

    if (position.reward <= 0n) {
        throw new Error("This position has no reward to claim.");
    }

    const transaction = await stakingContract.claimReward(id);
    const receipt = await waitForTransaction(transaction);

    return {
        success: true,
        positionId: id,
        transactionHash: transaction.hash,
        receipt
    };
}
