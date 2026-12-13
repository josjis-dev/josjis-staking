
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING CONTRACTS
 * FILE: modules/contracts.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Provides read-only access to the deployed JJS token
 * and JosJis staking smart contracts.
 *
 * RESPONSIBILITIES:
 * 1. Use JosJis Core RPC Manager for blockchain reads.
 * 2. Use JosJis Core Token Manager for ERC-20 operations.
 * 3. Create read-only staking contract instances.
 * 4. Validate the configured network and contract deployments.
 * 5. Verify the staking contract uses the expected JJS token.
 * 6. Read global staking status and duration configurations.
 * 7. Retrieve individual staking positions.
 * 8. Read wallet JJS balances and staking allowances.
 *
 * ARCHITECTURE:
 * - Core RPC Manager: Shared Polygon RPC and failover.
 * - Core Token Manager: ERC-20 balance and allowance reads.
 * - config.js: Staking addresses and ABI definitions.
 * - config-loader.js: Central application configuration.
 *
 * This module does not create its own RPC provider.
 * ============================================================
 */

// ============================================================
// 1. LOAD CENTRAL CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (
    !APP_CONFIG?.dependencies?.ethers?.source
) {
    throw new Error(
        "Central ethers dependency configuration is unavailable."
    );
}

// ============================================================
// 2. LOAD ETHERS FROM CENTRAL DEPENDENCIES
// ============================================================

const { Contract } = await import(
    APP_CONFIG.dependencies.ethers.source
);

if (typeof Contract !== "function") {
    throw new Error(
        "Ethers Contract constructor is unavailable."
    );
}

// ============================================================
// 3. IMPORT JOSJIS CORE
// ============================================================

import {
    RPC,
    Token
} from "https://josjis.dev/assets/js/core/index.js";

// ============================================================
// 4. IMPORT STAKING CONFIGURATION
// ============================================================

import {
    CONFIG,
    STAKING_ABI
} from "./config.js";

// ============================================================
// 5. CONFIGURATION VALIDATION
// ============================================================

function validateContractAddress(address, label) {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        throw new Error(
            `Invalid ${label} contract address configuration.`
        );
    }

    return address;
}

validateContractAddress(
    CONFIG.tokenAddress,
    "JJS token"
);

validateContractAddress(
    CONFIG.stakingAddress,
    "staking"
);

if (
    !Number.isInteger(Number(CONFIG.chainId)) ||
    Number(CONFIG.chainId) <= 0
) {
    throw new Error(
        "Invalid blockchain network configuration."
    );
}

if (!Array.isArray(STAKING_ABI) || STAKING_ABI.length === 0) {
    throw new Error(
        "Staking contract ABI is unavailable."
    );
}

// ============================================================
// 6. ERROR HANDLER
// ============================================================

/**
 * Extracts a readable message from common ethers and JSON-RPC
 * error response structures.
 *
 * @param {Error|object|string} error - Original error.
 * @returns {string} Readable error message.
 */
function getRpcErrorMessage(error) {
    if (typeof error === "string") {
        return error;
    }

    return (
        error?.info?.error?.message ||
        error?.error?.message ||
        error?.shortMessage ||
        error?.reason ||
        error?.message ||
        "Unknown RPC error."
    );
}

/**
 * Executes a read operation and adds a descriptive label
 * when the operation fails.
 *
 * @param {string} label - Name of the read operation.
 * @param {Function} callback - Asynchronous operation.
 * @returns {Promise<*>} Operation result.
 * @throws {Error} Labeled error.
 */
async function readWithLabel(label, callback) {
    try {
        return await callback();

    } catch (error) {
        console.error(
            `[Contracts] ${label} failed:`,
            error
        );

        throw new Error(
            `${label}: ${getRpcErrorMessage(error)}`
        );
    }
}

// ============================================================
// 7. INPUT VALIDATION
// ============================================================

/**
 * Validates an EVM wallet address.
 *
 * @param {string} address - Wallet address.
 * @returns {string} Validated address.
 */
function validateWalletAddress(address) {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        throw new Error(
            "A valid wallet address is required."
        );
    }

    return address;
}

/**
 * Converts an integer-like value into a positive BigInt.
 *
 * @param {number|string|bigint} value - Input value.
 * @param {string} label - Input description.
 * @returns {bigint} Validated positive integer.
 */
function validatePositiveInteger(value, label) {
    let result;

    try {
        if (
            typeof value === "number" &&
            !Number.isSafeInteger(value)
        ) {
            throw new Error("Unsafe integer.");
        }

        result = BigInt(value);

    } catch {
        throw new Error(
            `${label} must be a valid integer.`
        );
    }

    if (result <= 0n) {
        throw new Error(
            `${label} must be greater than zero.`
        );
    }

    return result;
}

/**
 * Validates a raw token amount returned by Core Token Manager.
 *
 * @param {*} result - Token Manager response.
 * @returns {bigint} Raw token amount.
 */
function extractRawAmount(result) {
    const raw = result?.raw;

    if (
        typeof raw !== "bigint" &&
        !(
            typeof raw === "string" &&
            /^\d+$/.test(raw)
        )
    ) {
        throw new Error(
            "Core Token Manager returned an invalid token amount."
        );
    }

    return BigInt(raw);
}

// ============================================================
// 8. PROVIDER ACCESS
// ============================================================

/**
 * Returns the active provider managed by JosJis Core.
 *
 * This function does not create a new RPC provider.
 *
 * @returns {object} Active Core RPC provider.
 * @throws {Error} If the Core provider is unavailable.
 */
export function getRpcProvider() {
    const provider = RPC.getProvider();

    if (!provider) {
        throw new Error(
            "JosJis Core RPC provider is unavailable."
        );
    }

    if (
        typeof provider.getNetwork !== "function" ||
        typeof provider.getCode !== "function"
    ) {
        throw new Error(
            "Invalid Core RPC provider."
        );
    }

    return provider;
}

// ============================================================
// 9. NETWORK VALIDATION
// ============================================================

/**
 * Verifies that a provider is connected to the configured network.
 *
 * @param {object} provider - Core RPC provider.
 * @returns {Promise<object>} Network information.
 */
async function assertConfiguredNetwork(provider) {
    const network = await provider.getNetwork();

    if (
        Number(network.chainId) !==
        Number(CONFIG.chainId)
    ) {
        throw new Error(
            "RPC provider is not connected to the configured network."
        );
    }

    return network;
}

// ============================================================
// 10. READ-ONLY CONTRACT ACCESS
// ============================================================

/**
 * Creates read-only token and staking contract instances.
 *
 * This compatibility helper returns contracts connected to
 * the current Core provider. Subsequent calls made directly
 * through these instances do not independently invoke Core
 * RPC failover.
 *
 * Use the exported read functions below for managed reads.
 *
 * @returns {object} Read-only provider and contract instances.
 */
export function getReadContracts() {
    const provider = getRpcProvider();

    const tokenContract = Token.getTokenContract(
        "JJS",
        provider
    );

    const stakingContract = new Contract(
        CONFIG.stakingAddress,
        STAKING_ABI,
        provider
    );

    return {
        provider,
        tokenContract,
        stakingContract
    };
}

// ============================================================
// 11. CORE-MANAGED STAKING READ HELPER
// ============================================================

/**
 * Executes a staking contract read through Core RPC Manager.
 *
 * The RPC Manager supplies the provider for each request,
 * allowing endpoint failover to be handled centrally.
 *
 * @param {Function} callback - Contract read operation.
 * @returns {Promise<*>} Contract read result.
 */
async function readStaking(callback) {
    return RPC.rpcRequest(async provider => {
        await assertConfiguredNetwork(provider);

        const stakingContract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        return callback(stakingContract);
    });
}

// ============================================================
// 12. VALIDATE STAKING CONTRACT
// ============================================================

/**
 * Validates the configured network and deployed contracts.
 *
 * @returns {Promise<object>} Contract validation result.
 */
export async function validateStakingContract() {
    try {
        const result = await readWithLabel(
            "Staking contract validation",
            () => RPC.rpcRequest(async provider => {
                const network = await assertConfiguredNetwork(
                    provider
                );

                const [
                    tokenCode,
                    stakingCode
                ] = await Promise.all([
                    provider.getCode(CONFIG.tokenAddress),
                    provider.getCode(CONFIG.stakingAddress)
                ]);

                if (
                    !tokenCode ||
                    tokenCode === "0x"
                ) {
                    throw new Error(
                        "JJS token contract was not found at the configured address."
                    );
                }

                if (
                    !stakingCode ||
                    stakingCode === "0x"
                ) {
                    throw new Error(
                        "Staking contract was not found at the configured address."
                    );
                }

                const stakingContract = new Contract(
                    CONFIG.stakingAddress,
                    STAKING_ABI,
                    provider
                );

                const [
                    stakingTokenAddress,
                    paused,
                    availableRewards
                ] = await Promise.all([
                    stakingContract.stakingToken(),
                    stakingContract.stakingPaused(),
                    stakingContract.availableRewards()
                ]);

                if (
                    stakingTokenAddress.toLowerCase() !==
                    CONFIG.tokenAddress.toLowerCase()
                ) {
                    throw new Error(
                        "Staking contract is connected to an unexpected JJS token."
                    );
                }

                return {
                    chainId: Number(network.chainId),
                    paused,
                    availableRewards,
                    stakingTokenAddress,
                    tokenAddress: CONFIG.tokenAddress
                };
            })
        );

        return {
            valid: true,
            ...result
        };

    } catch (error) {
        console.error(
            "[Contracts] Contract validation failed:",
            error
        );

        return {
            valid: false,
            error: getRpcErrorMessage(error)
        };
    }
}

// ============================================================
// 13. READ STAKING STATUS
// ============================================================

/**
 * Retrieves the current global staking contract status.
 *
 * @returns {Promise<object>} Global staking statistics.
 */
export async function getStakingStatus() {
    return readWithLabel(
        "Staking status",
        () => readStaking(async stakingContract => {
            const [
                paused,
                availableRewards,
                totalStaked,
                totalReservedRewards,
                nextPositionId
            ] = await Promise.all([
                stakingContract.stakingPaused(),
                stakingContract.availableRewards(),
                stakingContract.totalStaked(),
                stakingContract.totalReservedRewards(),
                stakingContract.nextPositionId()
            ]);

            return {
                paused,
                availableRewards,
                totalStaked,
                totalReservedRewards,
                nextPositionId
            };
        })
    );
}

// ============================================================
// 14. READ DURATION CONFIGURATION
// ============================================================

/**
 * Retrieves the reward configuration for a staking duration.
 *
 * @param {number|string|bigint} duration - Duration in seconds.
 * @returns {Promise<object>} Duration configuration.
 */
export async function getDurationConfig(duration) {
    const validatedDuration = validatePositiveInteger(
        duration,
        "Staking duration"
    );

    const result = await readWithLabel(
        `durationConfigs(${validatedDuration})`,
        () => readStaking(stakingContract =>
            stakingContract.durationConfigs(
                validatedDuration
            )
        )
    );

    return {
        rewardBps: result.rewardBps,
        enabled: result.enabled
    };
}

// ============================================================
// 15. READ USER POSITION
// ============================================================

/**
 * Retrieves an individual staking position by its ID.
 *
 * @param {number|string|bigint} positionId - Position ID.
 * @returns {Promise<object>} Staking position information.
 */
export async function getPosition(positionId) {
    const validatedPositionId = validatePositiveInteger(
        positionId,
        "Position ID"
    );

    const position = await readWithLabel(
        `positions(${validatedPositionId})`,
        () => readStaking(stakingContract =>
            stakingContract.positions(
                validatedPositionId
            )
        )
    );

    return {
        user: position.user,
        amount: position.amount,
        reward: position.reward,
        unlockTime: position.unlockTime,
        principalWithdrawn: position.principalWithdrawn,
        rewardClaimed: position.rewardClaimed
    };
}

// ============================================================
// 16. READ TOKEN BALANCE
// ============================================================

/**
 * Retrieves the JJS token balance of a wallet.
 *
 * @param {string} walletAddress - Wallet address to query.
 * @returns {Promise<bigint>} JJS balance in base units.
 */
export async function getJJSBalance(walletAddress) {
    const address = validateWalletAddress(walletAddress);

    return readWithLabel(
        "JJS balanceOf()",
        async () => {
            const result = await Token.getTokenBalance(
                "JJS",
                address
            );

            return extractRawAmount(result);
        }
    );
}

// ============================================================
// 17. READ TOKEN ALLOWANCE
// ============================================================

/**
 * Retrieves the JJS allowance granted to the staking contract.
 *
 * This function does not request or modify token approval.
 *
 * @param {string} walletAddress - Token owner's wallet address.
 * @returns {Promise<bigint>} Approved amount in base units.
 */
export async function getJJSAllowance(walletAddress) {
    const address = validateWalletAddress(walletAddress);

    return readWithLabel(
        "JJS allowance()",
        async () => {
            const result = await Token.getAllowance(
                "JJS",
                address,
                CONFIG.stakingAddress
            );

            return extractRawAmount(result);
        }
    );
}
