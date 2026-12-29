
/**
 * ============================================================
 * PROJECT: josjis
 * MODULE: STAKING ACTIONS
 * FILE: modules/staking-actions.js
 * ============================================================
 *
 * PURPOSE:
 * Handles JJS staking transactions on the configured network.
 *
 * RESPONSIBILITIES:
 * - Read wallet staking status.
 * - Approve JJS token spending.
 * - Create staking positions.
 * - Withdraw staking principal.
 * - Claim staking rewards.
 * - Validate wallet, network, and transaction state.
 *
 * ============================================================
 */

// ============================================================
// 1. LOAD CENTRAL CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

const ETHERS_SOURCE =
    APP_CONFIG?.dependencies?.ethers?.source;

if (
    typeof ETHERS_SOURCE !== "string" ||
    !ETHERS_SOURCE.startsWith("https://")
) {
    throw new Error(
        "Central ethers dependency configuration is unavailable."
    );
}

const {
    Interface,
    parseUnits,
    formatUnits
} = await import(ETHERS_SOURCE);

if (
    typeof Interface !== "function" ||
    typeof parseUnits !== "function" ||
    typeof formatUnits !== "function"
) {
    throw new Error(
        "Required ethers functions are unavailable."
    );
}

// ============================================================
// 2. IMPORT MODULES
// ============================================================

import {
    CONFIG,
    TOKEN_ABI,
    STAKING_ABI
} from "./config.js";

import {
    RPC
} from "https://code.josjis.dev/core/public/rpc.js";

import {
    Token
} from "https://code.josjis.dev/core/public/token.js";

import {
    Transaction
} from "https://code.josjis.dev/core/public/transaction.js";

import {
    getSignerContracts,
    getWalletProvider
} from "./wallet.js";

// ============================================================
// 3. INITIALIZATION
// ============================================================

const tokenInterface = new Interface(TOKEN_ABI);

const stakingInterface = new Interface(STAKING_ABI);

const CHAIN_ID = Number(CONFIG.chainId);
const DECIMALS = Number(CONFIG.decimals);

if (
    !Number.isSafeInteger(CHAIN_ID) ||
    CHAIN_ID <= 0
) {
    throw new Error(
        "Invalid staking network configuration."
    );
}

if (
    !Number.isSafeInteger(DECIMALS) ||
    DECIMALS < 0 ||
    DECIMALS > 255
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

if (
    !/^0x[a-fA-F0-9]{40}$/.test(CONFIG.tokenAddress) ||
    !/^0x[a-fA-F0-9]{40}$/.test(CONFIG.stakingAddress)
) {
    throw new Error(
        "Invalid staking contract address configuration."
    );
}

// ============================================================
// 4. ERROR UTILITIES
// ============================================================

function getErrorMessage(error) {
    const visited = new Set();

    function findMessage(value, depth = 0) {
        if (
            value === null ||
            value === undefined ||
            depth > 5
        ) {
            return null;
        }

        if (typeof value === "string") {
            return value.trim() || null;
        }

        if (typeof value !== "object") {
            return null;
        }

        if (visited.has(value)) {
            return null;
        }

        visited.add(value);

        for (const field of [
            "shortMessage",
            "reason",
            "message"
        ]) {
            if (
                typeof value[field] === "string" &&
                value[field].trim()
            ) {
                return value[field].trim();
            }
        }

        for (const field of [
            "error",
            "info",
            "cause",
            "data",
            "response"
        ]) {
            const result = findMessage(
                value[field],
                depth + 1
            );

            if (result) {
                return result;
            }
        }

        return null;
    }

    return (
        findMessage(error) ||
        "An unexpected error occurred."
    );
}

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
    } catch {
        return JSON.stringify({
            message: getErrorMessage(error)
        });
    }
}

function throwActionError(action, stage, error) {
    console.error(
        `[JJS ${action}]`,
        {
            stage,
            timestamp: new Date().toISOString(),
            error: serializeError(error)
        }
    );

    throw new Error(
        `${action} FAILED [${stage}]: ${getErrorMessage(error)}`
    );
}

// ============================================================
// 5. INPUT VALIDATION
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

    if (
        !value ||
        value.length > 100
    ) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

    const fractionPattern = DECIMALS > 0
        ? `(?:\\.\\d{1,${DECIMALS}})?`
        : "";

    const pattern = new RegExp(
        `^\\d+${fractionPattern}$`
    );

    if (!pattern.test(value)) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

    const parsedAmount = parseUnits(
        value,
        DECIMALS
    );

    if (parsedAmount <= 0n) {
        throw new Error(
            "Amount must be greater than zero."
        );
    }

    return parsedAmount;
}

function validatePositionId(positionId) {
    try {
        if (
            typeof positionId === "number" &&
            !Number.isSafeInteger(positionId)
        ) {
            throw new Error();
        }

        if (
            typeof positionId === "string" &&
            !/^\d+$/.test(positionId)
        ) {
            throw new Error();
        }

        const id = BigInt(positionId);

        if (id <= 0n) {
            throw new Error();
        }

        return id;

    } catch {
        throw new Error(
            "Invalid staking position ID."
        );
    }
}

function validateDuration(duration) {
    try {
        if (
            typeof duration === "number" &&
            !Number.isSafeInteger(duration)
        ) {
            throw new Error();
        }

        if (
            typeof duration === "string" &&
            !/^\d+$/.test(duration)
        ) {
            throw new Error();
        }

        const result = BigInt(duration);

        if (result <= 0n) {
            throw new Error();
        }

        return result;

    } catch {
        throw new Error(
            "Invalid staking duration."
        );
    }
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

function extractRawAmount(result, label) {
    if (
        !result ||
        typeof result !== "object"
    ) {
        throw new Error(
            `Invalid ${label} response from JosJis Core.`
        );
    }

    const raw = result.raw;

    if (
        typeof raw !== "bigint" &&
        !(
            typeof raw === "string" &&
            /^\d+$/.test(raw)
        )
    ) {
        throw new Error(
            `Invalid ${label} amount from JosJis Core.`
        );
    }

    return BigInt(raw);
}

function validateTransactionHash(hash) {
    if (
        typeof hash !== "string" ||
        !/^0x[a-fA-F0-9]{64}$/.test(hash)
    ) {
        throw new Error(
            "Wallet returned an invalid transaction hash."
        );
    }

    return hash;
}

// ============================================================
// 6. RPC READ HELPERS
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
            Number(network.chainId) !== CHAIN_ID
        ) {
            throw new Error(
                "Read RPC is connected to the wrong network."
            );
        }

        const { Contract } = await import(
            ETHERS_SOURCE
        );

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
        Number(network.chainId) !== CHAIN_ID
    ) {
        throw new Error(
            `Wrong read RPC network: ${network.chainId}`
        );
    }

    return network;
}

async function checkContractCode(address, label) {
    const code = await RPC.rpcRequest(
        provider => provider.getCode(address)
    );

    if (
        !code ||
        code === "0x"
    ) {
        throw new Error(
            `${label} contract code not found.`
        );
    }

    return true;
}

// ============================================================
// 7. WALLET VALIDATION
// ============================================================

async function validateWalletContext(
    expectedAddress = null
) {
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

    if (actualChainId !== CHAIN_ID) {
        throw new Error(
            "Wallet is not connected to the configured network."
        );
    }

    if (
        !Array.isArray(accounts) ||
        accounts.length === 0
    ) {
        throw new Error(
            "No connected wallet account found."
        );
    }

    const address = validateWalletAddress(
        accounts[0]
    );

    if (
        expectedAddress &&
        address.toLowerCase() !==
        expectedAddress.toLowerCase()
    ) {
        throw new Error(
            "Wallet account changed. Please reconnect your wallet."
        );
    }

    return {
        provider: walletProvider,
        address,
        chainId: actualChainId
    };
}

// ============================================================
// 8. TRANSACTION CONFIRMATION
// ============================================================

function validateTransactionReceipt(receipt, hash) {
    if (!receipt || typeof receipt !== "object") {
        throw new Error(
            "Transaction confirmation returned an invalid receipt."
        );
    }

    const receiptHash =
        receipt.hash ??
        receipt.transactionHash;

    if (
        typeof receiptHash === "string" &&
        receiptHash.toLowerCase() !== hash.toLowerCase()
    ) {
        throw new Error(
            "Transaction confirmation returned a receipt for a different transaction."
        );
    }

    if (Number(receipt.status) !== 1) {
        throw new Error(
            "Transaction was mined but failed on the configured network."
        );
    }

    return receipt;
}

async function waitForTransaction(transaction) {
    const hash = validateTransactionHash(
        transaction?.hash
    );

    let walletReceipt = null;
    let walletWaitError = null;

    if (typeof transaction.wait === "function") {
        try {
            walletReceipt = await transaction.wait(
                CONFIG.transactionConfirmations,
                CONFIG.transactionTimeout
            );
        } catch (error) {
            const receipt =
                error?.receipt ??
                error?.error?.receipt ??
                error?.info?.receipt;

            if (receipt) {
                return validateTransactionReceipt(
                    receipt,
                    hash
                );
            }

            walletWaitError = error;
        }

        if (walletReceipt) {
            return validateTransactionReceipt(
                walletReceipt,
                hash
            );
        }
    }

    let rpcReceipt;

    try {
        const provider = await RPC.getHealthyProvider();

        if (
            !provider ||
            typeof provider.waitForTransaction !== "function"
        ) {
            throw new Error(
                "Healthy RPC provider cannot confirm transactions."
            );
        }

        const network = await provider.getNetwork();

        if (Number(network.chainId) !== CHAIN_ID) {
            throw new Error(
                "Transaction confirmation RPC is connected to the wrong network."
            );
        }

        rpcReceipt = await provider.waitForTransaction(
            hash,
            CONFIG.transactionConfirmations,
            CONFIG.transactionTimeout
        );

        if (!rpcReceipt) {
            throw new Error(
                "RPC transaction confirmation timed out."
            );
        }

    } catch (rpcError) {
        const walletMessage = walletWaitError
            ? " Wallet provider: " + getErrorMessage(walletWaitError)
            : "";

        throw new Error(
            "Transaction " + hash +
            " was sent, but confirmation could not be verified." +
            walletMessage +
            " RPC provider: " + getErrorMessage(rpcError) +
            " Check the transaction hash before retrying."
        );
    }

    return validateTransactionReceipt(
        rpcReceipt,
        hash
    );
}

// ============================================================
// 9. READ JJS BALANCE AND ALLOWANCE
// ============================================================

async function readJJSBalance(address) {
    const result = await Token.getTokenBalance(
        "JJS",
        address
    );

    return extractRawAmount(
        result,
        "JJS balance"
    );
}

async function readJJSAllowance(address) {
    const result = await Token.getAllowance(
        "JJS",
        address,
        CONFIG.stakingAddress
    );

    return extractRawAmount(
        result,
        "JJS allowance"
    );
}

// ============================================================
// 10. WALLET STATUS
// ============================================================

export async function getJJSWalletStatus() {
    let stage = "START";

    try {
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

        validateWalletAddress(address);

        stage = "VALIDATE_WALLET";

        const wallet = await validateWalletContext(
            address
        );

        stage = "VALIDATE_READ_NETWORK";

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

        const balance = await readJJSBalance(address);

        stage = "READ_ALLOWANCE";

        const allowance = await readJJSAllowance(address);

        return {
            address,
            tokenAddress: CONFIG.tokenAddress,
            stakingAddress: CONFIG.stakingAddress,
            balance,
            allowance,
            formattedBalance: formatUnits(
                balance,
                DECIMALS
            ),
            formattedAllowance: formatUnits(
                allowance,
                DECIMALS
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
        throwActionError(
            "WALLET STATUS",
            stage,
            error
        );
    }
}

// ============================================================
// 11. APPROVE JJS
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

        stage = "VALIDATE_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_ALLOWANCE";

        const currentAllowance =
            await readJJSAllowance(address);

        if (currentAllowance >= parsedAmount) {
            return {
                approved: true,
                alreadyApproved: true,
                allowance: currentAllowance,
                formattedAllowance: formatUnits(
                    currentAllowance,
                    DECIMALS
                )
            };
        }

        stage = "CHECK_TOKEN_CODE";

        await checkContractCode(
            CONFIG.tokenAddress,
            "JJS token"
        );

        stage = "ESTIMATE_APPROVAL_GAS";

        const approveData =
            tokenInterface.encodeFunctionData(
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

        stage = "REVALIDATE_WALLET";

        await validateWalletContext(address);

        stage = "SEND_APPROVAL";

        const transaction =
            await Transaction.approveToken(
                "JJS",
                CONFIG.stakingAddress,
                amount
            );

        stage = "WAIT_APPROVAL_CONFIRMATION";

        const receipt = await waitForTransaction(
            transaction
        );

        stage = "VERIFY_ALLOWANCE";

        const updatedAllowance =
            await readJJSAllowance(address);

        if (updatedAllowance < parsedAmount) {
            throw new Error(
                "Transaction confirmed, but allowance is still insufficient."
            );
        }

        return {
            approved: true,
            alreadyApproved: false,
            transactionHash: transaction.hash,
            allowance: updatedAllowance,
            formattedAllowance: formatUnits(
                updatedAllowance,
                DECIMALS
            ),
            estimatedGas,
            receipt
        };

    } catch (error) {
        throwActionError(
            "APPROVE",
            stage,
            error
        );
    }
}

// ============================================================
// 12. READ STAKING DURATION
// ============================================================

async function getEnabledDuration(duration) {
    const result = await readStaking(
        contract =>
            contract.durationConfigs(duration)
    );

    if (
        !result ||
        typeof result !== "object"
    ) {
        throw new Error(
            "Invalid staking duration configuration."
        );
    }

    if (result.enabled !== true) {
        throw new Error(
            "This staking duration is not enabled."
        );
    }

    return result;
}

// ============================================================
// 13. STAKE JJS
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

        stage = "VALIDATE_READ_NETWORK";

        await validateReadNetwork();

        stage = "CHECK_ALLOWANCE";

        const allowance = await readJJSAllowance(address);

        if (allowance < parsedAmount) {
            throw new Error(
                "Insufficient JJS allowance. Approve JJS before staking."
            );
        }

        stage = "CHECK_DURATION";

        await getEnabledDuration(parsedDuration);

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

        stage = "CHECK_TOKEN_BALANCE";

        const balance = await readJJSBalance(address);

        if (balance < parsedAmount) {
            throw new Error(
                "Insufficient JJS balance."
            );
        }

        stage = "REVALIDATE_WALLET";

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

        stage = "READ_POSITION_ID";

        let positionId = null;

        for (const log of receipt.logs || []) {
            try {
                const parsedLog =
                    stakingInterface.parseLog({
                        topics: log.topics,
                        data: log.data
                    });

                if (parsedLog?.name !== "Staked") {
                    continue;
                }

                const eventAddress =
                    parsedLog.args.user ??
                    parsedLog.args[0];

                if (
                    typeof eventAddress !== "string" ||
                    eventAddress.toLowerCase() !==
                    address.toLowerCase()
                ) {
                    continue;
                }

                const eventId =
                    parsedLog.args.id ??
                    parsedLog.args.positionId ??
                    parsedLog.args[1];

                if (eventId !== undefined) {
                    positionId = BigInt(eventId);
                    break;
                }

            } catch {
                continue;
            }
        }

        return {
            success: true,
            positionId,
            transactionHash: transaction.hash,
            receipt
        };

    } catch (error) {
        throwActionError(
            "STAKE",
            stage,
            error
        );
    }
}

// ============================================================
// 14. READ POSITION FOR ACTION VALIDATION
// ============================================================

async function getPositionForAction(positionId) {
    const id = validatePositionId(positionId);

    const position = await readStaking(
        contract =>
            contract.positions(id)
    );

    if (
        !position ||
        typeof position.user !== "string"
    ) {
        throw new Error(
            "Invalid staking position response."
        );
    }

    return {
        id,
        user: position.user,
        amount: BigInt(position.amount),
        reward: BigInt(position.reward),
        unlockTime: BigInt(position.unlockTime),
        principalWithdrawn: Boolean(
            position.principalWithdrawn
        ),
        rewardClaimed: Boolean(
            position.rewardClaimed
        )
    };
}

// ============================================================
// 15. WITHDRAW PRINCIPAL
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

        stage = "VALIDATE_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_POSITION";

        const position = await getPositionForAction(id);

        if (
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

        if (currentTime < position.unlockTime) {
            throw new Error(
                "Staking lock period has not ended."
            );
        }

        stage = "REVALIDATE_WALLET";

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
        throwActionError(
            "WITHDRAW",
            stage,
            error
        );
    }
}

// ============================================================
// 16. CLAIM REWARD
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

        stage = "VALIDATE_READ_NETWORK";

        await validateReadNetwork();

        stage = "READ_POSITION";

        const position = await getPositionForAction(id);

        if (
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

        if (position.reward <= 0n) {
            throw new Error(
                "This position has no reward to claim."
            );
        }

        stage = "REVALIDATE_WALLET";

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
        throwActionError(
            "CLAIM",
            stage,
            error
        );
    }
}
