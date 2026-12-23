
/**
 * ============================================================
 * PROJECT: josjis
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
 * - Use JosJis Core RPC Manager for blockchain reads.
 * - Use JosJis Core Token Manager for ERC-20 operations.
 * - Create read-only staking contract instances.
 * - Validate the configured network and deployments.
 * - Verify the staking contract uses the expected JJS token.
 * - Read global staking status and duration configurations.
 * - Retrieve individual staking positions.
 * - Read wallet JJS balances and staking allowances.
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
// 3. IMPORT JOSJIS CORE PUBLIC API
// ============================================================

import {
    RPC
} from "https://josjis.dev/assets/js/core/public/rpc.js";

import {
    Token
} from "https://josjis.dev/assets/js/core/public/token.js";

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

if (
    !Array.isArray(STAKING_ABI) ||
    STAKING_ABI.length === 0
) {
    throw new Error(
        "Staking contract ABI is unavailable."
    );
}

// ============================================================
// 6. ERROR HANDLER
// ============================================================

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
 * Returns read-only token and staking contract instances.
 *
 * Direct calls through these instances use the provider
 * returned by Core. Use managed read functions below when
 * RPC failover is required.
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
