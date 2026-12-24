
import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (
    typeof APP_CONFIG?.dependencies?.ethers?.source !== "string" ||
    !APP_CONFIG.dependencies.ethers.source.trim()
) {
    throw new Error(
        "Central ethers dependency configuration is unavailable."
    );
}

const {
    Contract,
    Interface,
    parseUnits,
    formatUnits
} = await import(
    APP_CONFIG.dependencies.ethers.source
);

if (
    typeof Contract !== "function" ||
    typeof Interface !== "function" ||
    typeof parseUnits !== "function" ||
    typeof formatUnits !== "function"
) {
    throw new Error(
        "Required ethers functions are unavailable."
    );
}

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

// ============================================================
// 1. INITIALIZATION
// ============================================================

const tokenInterface = new Interface(TOKEN_ABI);

if (
    !Number.isSafeInteger(Number(CONFIG.chainId)) ||
    Number(CONFIG.chainId) <= 0
) {
    throw new Error(
        "Invalid staking network configuration."
    );
}

if (
    !Number.isInteger(Number(CONFIG.decimals)) ||
    Number(CONFIG.decimals) < 0 ||
    Number(CONFIG.decimals) > 255
) {
    throw new Error(
        "Invalid JJS token decimal configuration."
    );
}

if (
    !Number.isSafeInteger(CONFIG.transactionConfirmations) ||
    CONFIG.transactionConfirmations <= 0 ||
    !Number.isSafeInteger(CONFIG.transactionTimeout) ||
    CONFIG.transactionTimeout <= 0
) {
    throw new Error(
        "Invalid transaction confirmation configuration."
    );
}

// ============================================================
// 2. ERROR SERIALIZATION
// ============================================================

function serializeError(error) {
    const seen = new WeakSet();

    function clean(value, depth = 0) {
        if (
            value === null ||
            value === undefined
        ) {
            return null;
        }

        if (typeof value === "bigint") {
            return value.toString();
        }

        if (
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
        ) {
            return value;
        }

        if (typeof value !== "object") {
            return String(value);
        }

        if (depth > 5) {
            return "[MAX_DEPTH]";
        }

        if (seen.has(value)) {
            return "[CIRCULAR]";
        }

        seen.add(value);

        if (Array.isArray(value)) {
            return value.map(item =>
                clean(item, depth + 1)
            );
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
                    result[key] = clean(
                        value[key],
                        depth + 1
                    );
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
            serializationError:
                serializationError?.message ||
                String(serializationError)
        });
    }
}

function getErrorMessage(error) {
    return (
        error?.shortMessage ||
        error?.reason ||
        error?.message ||
        String(error)
    );
}

// ============================================================
// 3. INPUT VALIDATION
// ============================================================

function validateAmount(amount) {
    if (
        typeof amount !== "string" &&
        typeof amount !== "number"
    ) {
        throw new Error(
            "Invalid JJS amount."
        );
    }

    if (
        typeof amount === "number" &&
        !Number.isFinite(amount)
    ) {
        throw new Error(
            "Invalid JJS amount."
        );
    }

    const value = String(amount).trim();
    const decimals = Number(CONFIG.decimals);

    if (!value || value.length > 100) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

    const pattern = new RegExp(
        `^\\d+(\\.\\d{1,${decimals}})?$`
    );

    if (!pattern.test(value)) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

    const parsedAmount = parseUnits(
        value,
        decimals
    );

    if (parsedAmount <= 0n) {
        throw new Error(
            "Amount must be greater than zero."
        );
    }

    return parsedAmount;
}

function validatePositionId(positionId) {
    let id;

    try {
        if (
            typeof positionId === "number" &&
            !Number.isSafeInteger(positionId)
        ) {
            throw new Error("Unsafe position ID.");
        }

        if (
            typeof positionId === "string" &&
            !/^\d+$/.test(positionId)
        ) {
            throw new Error("Invalid position ID.");
        }

        id = BigInt(positionId);

    } catch {
        throw new Error(
            "Invalid staking position ID."
        );
    }

    if (id <= 0n) {
        throw new Error(
            "Position ID must be greater than zero."
        );
    }

    return id;
}

function validateDuration(duration) {
    let result;

    try {
        if (
            typeof duration === "number" &&
            !Number.isSafeInteger(duration)
        ) {
            throw new Error("Unsafe duration.");
        }

        if (
            typeof duration === "string" &&
            !/^\d+$/.test(duration)
        ) {
            throw new Error("Invalid duration.");
        }

        result = BigInt(duration);

    } catch {
        throw new Error(
            "Invalid staking duration."
        );
    }

    if (result <= 0n) {
        throw new Error(
            "Staking duration must be greater than zero."
        );
    }

    return result;
}

function validateWalletAddress(address) {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        throw new Error(
            "Invalid wallet address."
        );
    }

    return address;
}

// ============================================================
// 4. RPC READ HELPERS
// ============================================================

async function readStaking(callback) {
    if (typeof callback !== "function") {
        throw new TypeError(
            "A staking read callback is required."
        );
    }

    return RPC.rpcRequest(async provider => {
        const network = await provider.getNetwork();

        if (
            Number(network.chainId) !==
            Number(CONFIG.chainId)
        ) {
            throw new Error(
                "Read RPC is connected to the wrong network."
            );
        }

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

    if (
        Number(network.chainId) !==
        Number(CONFIG.chainId)
    ) {
        throw new Error(
            `Wrong read RPC network: ${network.chainId}`
        );
    }

    return network;
}

async function getContractCode(address) {
    return RPC.rpcRequest(
        provider => provider.getCode(address)
    );
}

async function checkContractCode(address, label) {
    const code = await getContractCode(address);

    if (!code || code === "0x") {
        throw new Error(
            `${label} contract code not found.`
        );
    }

    return true;
}

// ============================================================
// 5. WALLET VALIDATION
// ============================================================

async function validateWalletContext(expectedAddress = null) {
    const walletProvider = getWalletProvider();

    if (
        !walletProvider ||
        typeof walletProvider.request !== "function"
    ) {
        throw new Error(
            "Wallet provider is unavailable. Reconnect your wallet."
        );
    }

    const [
        chainId,
        accounts
    ] = await Promise.all([
        walletProvider.request({
            method: "eth_chainId"
        }),
        walletProvider.request({
            method: "eth_accounts"
        })
    ]);

    let actualChainId;

    try {
        actualChainId = Number(
            BigInt(chainId)
        );
    } catch {
        throw new Error(
            "Wallet returned an invalid network ID."
        );
    }

    if (actualChainId !== Number(CONFIG.chainId)) {
        throw new Error(
            "Wallet is not connected to Polygon Mainnet."
        );
    }

    if (
        !Array.isArray(accounts) ||
        accounts.length === 0 ||
        typeof accounts[0] !== "string"
    ) {
        throw new Error(
            "No connected wallet account found."
        );
    }

    const activeAddress = validateWalletAddress(
        accounts[0]
    );

    if (
        expectedAddress &&
        activeAddress.toLowerCase() !==
        expectedAddress.toLowerCase()
    ) {
        throw new Error(
            "Wallet account changed. Please reconnect your wallet."
        );
    }

    return {
        provider: walletProvider,
        address: activeAddress,
        chainId: actualChainId
    };
}

// ============================================================
// 6. TRANSACTION CONFIRMATION
// ============================================================

async function waitForTransaction(transaction) {
    const hash = transaction?.hash;

    if (
        typeof hash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(hash)
    ) {
        throw new Error(
            "Wallet did not return a valid transaction hash."
        );
    }

    const provider = await RPC.getHealthyProvider();

    if (
        !provider ||
        typeof provider.waitForTransaction !== "function"
    ) {
        throw new Error(
            "Healthy RPC provider cannot confirm transactions."
        );
    }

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
        throw new Error(
            "Transaction failed on Polygon."
        );
    }

    return receipt;
}

// ============================================================
// 7. WALLET STATUS
// ============================================================

export async function getJJSWalletStatus() {
    let stage = "START";

    try {
        stage = "GET_WALLET_SIGNER";

        const {
            signer,
            address
        } = await getSignerContracts();

        if (!signer || !address) {
            throw new Error(
                "Wallet signer is unavailable."
            );
        }

        validateWalletAddress(address);

        stage = "CHECK_WALLET_CONTEXT";

        const wallet = await validateWalletContext(
            address
        );

        stage = "CHECK_READ_NETWORK";

        const network = await validateReadNetwork();

        stage = "CHECK_TOKEN_CODE";

        await checkContractCode(
            CONFIG.tokenAddress,
            "JJS token"
        );

        stage = "CHECK_STAKING_CODE";

        await checkContractCode(
            CONFIG.stakingAddress,
            "Staking"
        );

        stage = "READ_BALANCE";

        const balanceResult = await Token.getTokenBalance(
            "JJS",
            address
        );

        const balance = BigInt(balanceResult.raw);

        stage = "READ_ALLOWANCE";

        const allowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        const allowance = BigInt(allowanceResult.raw);

        return {
            address,
            tokenAddress: CONFIG.tokenAddress,
            stakingAddress: CONFIG.stakingAddress,
            balance,
            allowance,
            formattedBalance: formatUnits(
                balance,
                CONFIG.decimals
            ),
            formattedAllowance: formatUnits(
                allowance,
                CONFIG.decimals
            ),
            hasBalance: balance > 0n,
            hasAllowance: allowance > 0n,
            network: Number(network.chainId),
            walletChainId: wallet.chainId,
            tokenCodeValid: true,
            stakingCodeValid: true,
            diagnosticStage: "COMPLETE"
        };

    } catch (error) {
        console.error(
            "[JJS WALLET STATUS]",
            {
                stage,
                error: serializeError(error)
            }
        );

        throw new Error(
            `JJS diagnostic failed at ${stage}: ${getErrorMessage(error)}`
        );
    }
}

// ============================================================
// 8. APPROVE JJS
// ============================================================

export async function approveJJS(amount) {
    let stage = "VALIDATE_AMOUNT";

    try {
        const parsedAmount = validateAmount(amount);

        stage = "GET_SIGNER";

        const {
            signer,
            address
        } = await getSignerContracts();

        if (!signer || !address) {
            throw new Error(
                "Wallet signer is unavailable."
            );
        }

        stage = "VALIDATE_WALLET";

        await validateWalletContext(address);

        stage = "CHECK_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_ALLOWANCE";

        const allowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        const currentAllowance = BigInt(
            allowanceResult.raw
        );

        if (currentAllowance >= parsedAmount) {
            return {
                approved: true,
                alreadyApproved: true,
                allowance: currentAllowance,
                formattedAllowance: formatUnits(
                    currentAllowance,
                    CONFIG.decimals
                )
            };
        }

        stage = "CHECK_TOKEN_CODE";

        await checkContractCode(
            CONFIG.tokenAddress,
            "JJS token"
        );

        stage = "ESTIMATE_APPROVE_GAS";

        const approveData = tokenInterface.encodeFunctionData(
            "approve",
            [
                CONFIG.stakingAddress,
                parsedAmount
            ]
        );

        const estimatedGas = await RPC.rpcRequest(
            provider => provider.estimateGas({
                from: address,
                to: CONFIG.tokenAddress,
                data: approveData,
                value: 0n
            })
        );

        if (estimatedGas <= 0n) {
            throw new Error(
                "Gas estimation returned zero."
            );
        }

        stage = "VALIDATE_WALLET_BEFORE_APPROVAL";

        await validateWalletContext(address);

        stage = "SEND_APPROVE_TO_WALLET";

        const approvalTransaction =
            await Transaction.approveToken(
                "JJS",
                CONFIG.stakingAddress,
                amount
            );

        stage = "WAIT_APPROVAL_CONFIRMATION";

        const receipt = await waitForTransaction(
            approvalTransaction
        );

        stage = "VERIFY_ALLOWANCE";

        const updatedAllowanceResult =
            await Token.getAllowance(
                "JJS",
                address,
                CONFIG.stakingAddress
            );

        const updatedAllowance = BigInt(
            updatedAllowanceResult.raw
        );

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
        console.error(
            "[JJS APPROVE DIAGNOSTIC]",
            {
                stage,
                timestamp: new Date().toISOString(),
                tokenAddress: CONFIG.tokenAddress,
                stakingAddress: CONFIG.stakingAddress,
                chainId: CONFIG.chainId,
                error: serializeError(error)
            }
        );

        throw new Error(
            `APPROVE FAILED [${stage}]: ${getErrorMessage(error)}`
        );
    }
}

// ============================================================
// 9. STAKE JJS
// ============================================================

export async function stakeJJS(amount, duration) {
    let stage = "VALIDATE_INPUT";

    try {
        const parsedAmount = validateAmount(amount);
        const parsedDuration = validateDuration(duration);

        stage = "GET_SIGNER";

        const {
            stakingContract,
            address
        } = await getSignerContracts();

        if (!stakingContract || !address) {
            throw new Error(
                "Staking contract or wallet is unavailable."
            );
        }

        stage = "VALIDATE_WALLET";

        await validateWalletContext(address);

        stage = "CHECK_READ_NETWORK";

        await validateReadNetwork();

        stage = "CHECK_ALLOWANCE";

        const allowanceResult = await Token.getAllowance(
            "JJS",
            address,
            CONFIG.stakingAddress
        );

        if (
            BigInt(allowanceResult.raw) < parsedAmount
        ) {
            throw new Error(
                "Insufficient JJS allowance. Approve JJS before staking."
            );
        }

        stage = "CHECK_DURATION";

        const durationConfig = await readStaking(
            contract =>
                contract.durationConfigs(parsedDuration)
        );

        if (
            !durationConfig ||
            durationConfig.enabled !== true
        ) {
            throw new Error(
                "This staking duration is not enabled."
            );
        }

        stage = "CHECK_STAKING_STATUS";

        const paused = await readStaking(
            contract =>
                contract.stakingPaused()
        );

        if (paused) {
            throw new Error(
                "Staking is currently paused."
            );
        }

        stage = "VALIDATE_WALLET_BEFORE_STAKE";

        await validateWalletContext(address);

        stage = "SEND_STAKE_TRANSACTION";

        const transaction = await stakingContract.stake(
            parsedAmount,
            parsedDuration
        );

        stage = "WAIT_STAKE_CONFIRMATION";

        const receipt = await waitForTransaction(
            transaction
        );

        let positionId = null;

        for (const log of receipt.logs) {
            try {
                const parsedLog =
                    stakingContract.interface.parseLog(log);

                if (
                    parsedLog?.name === "Staked" &&
                    parsedLog.args.user.toLowerCase() ===
                    address.toLowerCase()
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

    } catch (error) {
        console.error(
            "[JJS STAKE]",
            {
                stage,
                error: serializeError(error)
            }
        );

        throw new Error(
            `STAKE FAILED [${stage}]: ${getErrorMessage(error)}`
        );
    }
}

// ============================================================
// 10. WITHDRAW PRINCIPAL
// ============================================================

export async function withdrawPrincipal(positionId) {
    let stage = "VALIDATE_POSITION_ID";

    try {
        const id = validatePositionId(positionId);

        stage = "GET_SIGNER";

        const {
            stakingContract,
            address
        } = await getSignerContracts();

        if (!stakingContract || !address) {
            throw new Error(
                "Staking contract or wallet is unavailable."
            );
        }

        stage = "VALIDATE_WALLET";

        await validateWalletContext(address);

        stage = "CHECK_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_POSITION";

        const position = await readStaking(
            contract =>
                contract.positions(id)
        );

        if (
            !position ||
            typeof position.user !== "string" ||
            position.user.toLowerCase() !==
            address.toLowerCase()
        ) {
            throw new Error(
                "This staking position does not belong to your wallet."
            );
        }

        if (position.principalWithdrawn) {
            throw new Error(
                "Principal has already been withdrawn."
            );
        }

        const currentTime = BigInt(
            Math.floor(Date.now() / 1000)
        );

        if (
            currentTime < BigInt(position.unlockTime)
        ) {
            throw new Error(
                "Staking lock period has not ended."
            );
        }

        stage = "VALIDATE_WALLET_BEFORE_WITHDRAW";

        await validateWalletContext(address);

        stage = "SEND_WITHDRAW_TRANSACTION";

        const transaction =
            await stakingContract.withdrawPrincipal(id);

        stage = "WAIT_WITHDRAW_CONFIRMATION";

        const receipt = await waitForTransaction(
            transaction
        );

        return {
            success: true,
            positionId: id,
            transactionHash: transaction.hash,
            receipt
        };

    } catch (error) {
        console.error(
            "[JJS WITHDRAW]",
            {
                stage,
                error: serializeError(error)
            }
        );

        throw new Error(
            `WITHDRAW FAILED [${stage}]: ${getErrorMessage(error)}`
        );
    }
}

// ============================================================
// 11. CLAIM REWARD
// ============================================================

export async function claimReward(positionId) {
    let stage = "VALIDATE_POSITION_ID";

    try {
        const id = validatePositionId(positionId);

        stage = "GET_SIGNER";

        const {
            stakingContract,
            address
        } = await getSignerContracts();

        if (!stakingContract || !address) {
            throw new Error(
                "Staking contract or wallet is unavailable."
            );
        }

        stage = "VALIDATE_WALLET";

        await validateWalletContext(address);

        stage = "CHECK_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_POSITION";

        const position = await readStaking(
            contract =>
                contract.positions(id)
        );

        if (
            !position ||
            typeof position.user !== "string" ||
            position.user.toLowerCase() !==
            address.toLowerCase()
        ) {
            throw new Error(
                "This staking position does not belong to your wallet."
            );
        }

        if (position.rewardClaimed) {
            throw new Error(
                "Reward has already been claimed."
            );
        }

        if (BigInt(position.reward) <= 0n) {
            throw new Error(
                "This position has no reward to claim."
            );
        }

        stage = "VALIDATE_WALLET_BEFORE_CLAIM";

        await validateWalletContext(address);

        stage = "SEND_CLAIM_TRANSACTION";

        const transaction =
            await stakingContract.claimReward(id);

        stage = "WAIT_CLAIM_CONFIRMATION";

        const receipt = await waitForTransaction(
            transaction
        );

        return {
            success: true,
            positionId: id,
            transactionHash: transaction.hash,
            receipt
        };

    } catch (error) {
        console.error(
            "[JJS CLAIM]",
            {
                stage,
                error: serializeError(error)
            }
        );

        throw new Error(
            `CLAIM FAILED [${stage}]: ${getErrorMessage(error)}`
        );
    }
}
