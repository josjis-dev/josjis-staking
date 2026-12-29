
/**
 * ============================================================
 * PROJECT: josjis
 * MODULE: STAKING CONTRACTS
 * FILE: modules/contracts.js
 * NETWORK: Central configuration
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
} from "https://code.josjis.dev/config/config-loader.js";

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

// ============================================================
// 2. LOAD ETHERS
// ============================================================

const {
    Contract,
    Interface
} = await import(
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
    RPC
} from "https://code.josjis.dev/core/public/rpc.js";

import { readWithProvider } from "./read-provider.js";

import {
    Token
} from "https://code.josjis.dev/core/public/token.js";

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
    !Number.isSafeInteger(Number(CONFIG.chainId)) ||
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
// 6. ERROR HANDLING
// ============================================================

function getRpcErrorMessage(error) {
    const messages = [];
    const visited = new Set();

    function collect(value, depth = 0) {
        if (
            value === null ||
            value === undefined ||
            depth > 5
        ) {
            return;
        }

        if (typeof value === "string") {
            if (value.trim()) {
                messages.push(value.trim());
            }

            return;
        }

        if (
            typeof value !== "object" ||
            visited.has(value)
        ) {
            return;
        }

        visited.add(value);

        for (const field of [
            "shortMessage",
            "message",
            "reason",
            "responseBody",
            "body",
            "error",
            "info",
            "cause",
            "data"
        ]) {
            if (value[field] !== undefined) {
                collect(value[field], depth + 1);
            }
        }

        if (value.code !== undefined) {
            messages.push(String(value.code));
        }
    }

    collect(error);

    return Array.from(new Set(messages)).join(" | ") ||
        "Unknown RPC error.";
}

async function readWithLabel(label, callback) {
    try {
        return await callback();

    } catch (error) {
        const message = getRpcErrorMessage(error);

        console.error(
            `[Contracts] ${label} failed:`,
            error
        );

        throw new Error(
            `${label}: ${message}`,
            { cause: error }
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

        if (
            typeof value === "string" &&
            !/^\d+$/.test(value)
        ) {
            throw new Error("Invalid integer string.");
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

function validateBigIntResult(value, label) {
    let result;

    try {
        result = BigInt(value);
    } catch {
        throw new Error(
            `Invalid ${label} response.`
        );
    }

    if (result < 0n) {
        throw new Error(
            `Invalid ${label} response.`
        );
    }

    return result;
}

function extractRawAmount(result) {
    if (
        !result ||
        typeof result !== "object"
    ) {
        throw new Error(
            "Core Token Manager returned an invalid token response."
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

    if (
        !provider ||
        typeof provider.getNetwork !== "function" ||
        typeof provider.getCode !== "function"
    ) {
        throw new Error(
            "JosJis Core RPC provider is unavailable or invalid."
        );
    }

    return provider;
}

// ============================================================
// 9. NETWORK VALIDATION
// ============================================================

async function assertConfiguredNetwork(provider) {
    if (
        !provider ||
        typeof provider.getNetwork !== "function"
    ) {
        throw new Error(
            "Invalid RPC provider."
        );
    }

    const network = await provider.getNetwork();

    if (
        !network ||
        Number(network.chainId) !== Number(CONFIG.chainId)
    ) {
        throw new Error(
            `RPC provider is not connected to ${CONFIG.networkName}.`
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
    if (typeof callback !== "function") {
        throw new TypeError(
            "A staking read callback is required."
        );
    }

    return readWithProvider(async provider => {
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
                    typeof stakingTokenAddress !== "string" ||
                    stakingTokenAddress.toLowerCase() !==
                    CONFIG.tokenAddress.toLowerCase()
                ) {
                    throw new Error(
                        "Staking contract is connected to an unexpected JJS token."
                    );
                }

                if (typeof paused !== "boolean") {
                    throw new Error(
                        "Invalid staking pause status."
                    );
                }

                const validatedRewards = validateBigIntResult(
                    availableRewards,
                    "available rewards"
                );

                return {
                    chainId: Number(network.chainId),
                    paused,
                    availableRewards: validatedRewards,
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
            const paused = await stakingContract.stakingPaused();
            const availableRewards = await stakingContract.availableRewards();
            const totalStaked = await stakingContract.totalStaked();
            const totalReservedRewards = await stakingContract.totalReservedRewards();
            const nextPositionId = await stakingContract.nextPositionId();

            if (typeof paused !== "boolean") {
                throw new Error(
                    "Invalid staking pause status."
                );
            }

            return {
                paused,
                availableRewards: validateBigIntResult(
                    availableRewards,
                    "available rewards"
                ),
                totalStaked: validateBigIntResult(
                    totalStaked,
                    "total staked"
                ),
                totalReservedRewards: validateBigIntResult(
                    totalReservedRewards,
                    "reserved rewards"
                ),
                nextPositionId: validateBigIntResult(
                    nextPositionId,
                    "next position ID"
                )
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

    if (
        !result ||
        typeof result !== "object" ||
        result.rewardBps === undefined ||
        typeof result.enabled !== "boolean"
    ) {
        throw new Error(
            "Invalid staking duration configuration response."
        );
    }

    return {
        rewardBps: validateBigIntResult(
            result.rewardBps,
            "duration reward BPS"
        ),
        enabled: result.enabled
    };
}


// ============================================================
// 15. READ ENABLED STAKING DURATIONS
// ============================================================

const stakingInterface = new Interface(STAKING_ABI);
const durationUpdatedEvent = stakingInterface.getEvent(
    "DurationUpdated"
);

const DURATION_LOG_CHUNK_SIZE = CONFIG.logChunkSize;

function formatDurationLabel(duration) {
    let remaining = Number(duration);

    if (!Number.isSafeInteger(remaining) || remaining <= 0) {
        throw new Error("Invalid staking duration value.");
    }

    const units = [
        ["year", 31536000],
        ["month", 2592000],
        ["day", 86400],
        ["hour", 3600],
        ["minute", 60],
        ["second", 1]
    ];

    const parts = [];

    for (const [unit, seconds] of units) {
        const count = Math.floor(remaining / seconds);

        if (count > 0) {
            parts.push(
                `${count} ${unit}${count === 1 ? "" : "s"}`
            );
            remaining %= seconds;
        }
    }

    return parts.join(" ");
}

export async function getEnabledDurations() {
    return readWithLabel(
        "Enabled staking durations",
        async () => {
            const [latestBlock, maxDuration] = await Promise.all([
                readWithProvider(provider => provider.getBlockNumber()),
                readStaking(contract => contract.MAX_DURATION())
            ]);

            const maximum = validateBigIntResult(
                maxDuration,
                "maximum staking duration"
            );

            if (CONFIG.deploymentBlock > latestBlock) {
                throw new Error(
                    "Staking deployment block is newer than the latest network block."
                );
            }

            const topic = durationUpdatedEvent.topicHash;
            const allLogs = [];
            const scanChunkSize = Math.max(
                DURATION_LOG_CHUNK_SIZE,
                100000
            );
            const ranges = [];

            for (
                let fromBlock = CONFIG.deploymentBlock;
                fromBlock <= latestBlock;
                fromBlock += scanChunkSize
            ) {
                ranges.push({
                    fromBlock,
                    toBlock: Math.min(
                        fromBlock + scanChunkSize - 1,
                        latestBlock
                    )
                });
            }

            const concurrency = Math.max(
                1,
                Math.min(CONFIG.eventScanConcurrency, ranges.length)
            );

            async function fetchRange(fromBlock, toBlock) {
                try {
                    return await readWithProvider(provider =>
                        provider.getLogs({
                            address: CONFIG.stakingAddress,
                            fromBlock,
                            toBlock,
                            topics: [topic]
                        })
                    );
                } catch (error) {
                    const message = getRpcErrorMessage(error);
                    const isRetryableRangeError =
                        /block range.{0,40}(exceed|limit|large|max)|range.{0,40}(too large|exceed|limit)|too many (results|logs)|maximum.{0,30}(block|range|result)|timed?\s*out|timeout|gateway timeout/i.test(message);

                    if (
                        !isRetryableRangeError ||
                        fromBlock >= toBlock
                    ) {
                        throw error;
                    }

                    const midpoint = Math.floor(
                        (fromBlock + toBlock) / 2
                    );

                    const [left, right] = await Promise.all([
                        fetchRange(fromBlock, midpoint),
                        fetchRange(midpoint + 1, toBlock)
                    ]);

                    return left.concat(right);
                }
            }

            for (
                let index = 0;
                index < ranges.length;
                index += concurrency
            ) {
                const batch = ranges.slice(
                    index,
                    index + concurrency
                );

                const results = await Promise.all(
                    batch.map(range =>
                        fetchRange(
                            range.fromBlock,
                            range.toBlock
                        )
                    )
                );

                for (const logs of results) {
                    allLogs.push(...logs);
                }
            }

            const latestConfigurations = new Map();

            for (const log of allLogs) {
                const parsed = stakingInterface.parseLog({
                    topics: log.topics,
                    data: log.data
                });

                if (parsed?.name !== "DurationUpdated") {
                    continue;
                }

                const duration = BigInt(
                    parsed.args.duration ?? parsed.args[0]
                );

                if (duration <= 0n || duration > maximum) {
                    continue;
                }

                const logIndex = Number(
                    log.index ?? log.logIndex ?? 0
                );

                const key = duration.toString();
                const current = latestConfigurations.get(key);
                const isNewer = !current ||
                    log.blockNumber > current.blockNumber ||
                    (
                        log.blockNumber === current.blockNumber &&
                        logIndex > current.index
                    );

                if (isNewer) {
                    latestConfigurations.set(key, {
                        duration,
                        blockNumber: log.blockNumber,
                        index: logIndex
                    });
                }
            }

            const configurations = await Promise.all(
                Array.from(latestConfigurations.values()).map(
                    async item => ({
                        item,
                        configuration: await getDurationConfig(
                            item.duration
                        )
                    })
                )
            );

            const durations = [];

            for (const { item, configuration } of configurations) {
                if (!configuration.enabled) {
                    continue;
                }

                const numericDuration = Number(item.duration);

                if (!Number.isSafeInteger(numericDuration)) {
                    throw new Error(
                        "Staking duration exceeds the supported safe integer range."
                    );
                }

                durations.push({
                    value: item.duration.toString(),
                    label: formatDurationLabel(numericDuration),
                    rewardBps: configuration.rewardBps
                });
            }

            durations.sort((first, second) =>
                Number(first.value) - Number(second.value)
            );

            return durations;
        }
    );
}

// ============================================================
// 16. READ USER POSITION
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

    if (
        !position ||
        typeof position !== "object" ||
        typeof position.user !== "string"
    ) {
        throw new Error(
            "Invalid staking position response."
        );
    }

    return {
        user: position.user,
        amount: validateBigIntResult(
            position.amount,
            "position amount"
        ),
        reward: validateBigIntResult(
            position.reward,
            "position reward"
        ),
        unlockTime: validateBigIntResult(
            position.unlockTime,
            "position unlock time"
        ),
        principalWithdrawn: Boolean(
            position.principalWithdrawn
        ),
        rewardClaimed: Boolean(
            position.rewardClaimed
        )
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
            return readWithProvider(async provider => {
                await assertConfiguredNetwork(provider);

                const tokenContract = Token.getTokenContract(
                    "JJS",
                    provider
                );

                return validateBigIntResult(
                    await tokenContract.balanceOf(address),
                    "JJS balance"
                );
            });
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
            return readWithProvider(async provider => {
                await assertConfiguredNetwork(provider);

                const tokenContract = Token.getTokenContract(
                    "JJS",
                    provider
                );

                return validateBigIntResult(
                    await tokenContract.allowance(
                        address,
                        CONFIG.stakingAddress
                    ),
                    "JJS allowance"
                );
            });
        }
    );
}
