
import {
    Contract
} from "https://esm.sh/ethers@6.17.0";

import {
    CONFIG,
    STAKING_ABI
} from "./config.js";

import {
    RPC
} from "https://josjis.dev/assets/js/core/public/rpc.js";

import {
    formatJJS,
    formatDate,
    formatCountdown,
    isValidAddress
} from "./helpers.js";

const MIN_RPC_LOG_BLOCK_RANGE = 100;
const MAX_CONFIGURED_LOG_BLOCK_RANGE = 10000;
const MAX_SCAN_CONCURRENCY = 4;
const MAX_SCAN_RETRIES = 2;

const CONFIGURED_EVENT_SCAN_CHUNK_SIZE = Number(CONFIG.logChunkSize);

const EVENT_SCAN_CHUNK_SIZE = Math.max(
    MIN_RPC_LOG_BLOCK_RANGE,
    Math.min(
        MAX_CONFIGURED_LOG_BLOCK_RANGE,
        Number.isSafeInteger(CONFIGURED_EVENT_SCAN_CHUNK_SIZE) &&
        CONFIGURED_EVENT_SCAN_CHUNK_SIZE > 0
            ? CONFIGURED_EVENT_SCAN_CHUNK_SIZE
            : MIN_RPC_LOG_BLOCK_RANGE
    )
);

const DEFAULT_FROM_BLOCK = Number(CONFIG.deploymentBlock);

const EVENT_SCAN_OVERLAP = Math.max(
    0,
    Number(CONFIG.eventScanOverlap) || 12
);

const CONFIGURED_SCAN_CONCURRENCY = Number(CONFIG.eventScanConcurrency);

const EVENT_SCAN_CONCURRENCY = Math.min(
    MAX_SCAN_CONCURRENCY,
    Math.max(
        1,
        Number.isSafeInteger(CONFIGURED_SCAN_CONCURRENCY) &&
        CONFIGURED_SCAN_CONCURRENCY > 0
            ? CONFIGURED_SCAN_CONCURRENCY
            : 2
    )
);

const POSITION_BATCH_SIZE = Math.max(
    1,
    Math.min(5, Number(CONFIG.positionBatchSize) || 5)
);

const CACHE_DURATION = Math.max(
    0,
    Number(CONFIG.cacheDuration) || 15000
);

const CHAIN_ID = Number(CONFIG.chainId);
const CACHE_STORAGE_KEY = "josjis_staking_positions";
const CACHE_SCHEMA_VERSION = 5;

if (
    !Number.isSafeInteger(DEFAULT_FROM_BLOCK) ||
    DEFAULT_FROM_BLOCK < 0
) {
    throw new Error("Invalid staking deployment block configuration.");
}

if (!Number.isSafeInteger(CHAIN_ID) || CHAIN_ID <= 0) {
    throw new Error("Invalid staking chain configuration.");
}

if (
    typeof CONFIG.stakingAddress !== "string" ||
    !isValidAddress(CONFIG.stakingAddress)
) {
    throw new Error("Invalid staking contract address.");
}

const positionIdsCache = new Map();
const positionScanPromises = new Map();

function emitScanProgress(walletAddress, details = {}) {
    try {
        if (
            typeof window === "undefined" ||
            typeof window.dispatchEvent !== "function" ||
            typeof CustomEvent !== "function"
        ) {
            return;
        }

        window.dispatchEvent(
            new CustomEvent("josjis:staking-position-scan", {
                detail: {
                    walletAddress,
                    timestamp: Date.now(),
                    ...details
                }
            })
        );
    } catch (error) {
        console.warn(
            "[Staking Positions] Progress event failed:",
            error
        );
    }
}

function createCacheKey(walletAddress, startBlock) {
    return [
        CACHE_SCHEMA_VERSION,
        CHAIN_ID,
        CONFIG.stakingAddress.toLowerCase(),
        walletAddress.toLowerCase(),
        startBlock
    ].join(":");
}

function isValidCacheEntry(cached) {
    return Boolean(
        cached &&
        cached.schemaVersion === CACHE_SCHEMA_VERSION &&
        Array.isArray(cached.ids) &&
        cached.ids.every(id =>
            typeof id === "string" &&
            /^\d+$/.test(id)
        ) &&
        Number.isSafeInteger(cached.latestBlock) &&
        cached.latestBlock >= DEFAULT_FROM_BLOCK &&
        Number.isFinite(cached.timestamp) &&
        cached.timestamp >= 0
    );
}

function readPersistentCache(cacheKey) {
    try {
        const raw = localStorage.getItem(CACHE_STORAGE_KEY);

        if (!raw) {
            return null;
        }

        const storage = JSON.parse(raw);

        if (
            !storage ||
            typeof storage !== "object" ||
            Array.isArray(storage)
        ) {
            return null;
        }

        const cached = storage[cacheKey];

        return isValidCacheEntry(cached)
            ? cached
            : null;

    } catch (error) {
        console.warn(
            "[Staking Positions] Cache read failed:",
            error
        );

        return null;
    }
}

function writePersistentCache(cacheKey, data) {
    try {
        const raw = localStorage.getItem(CACHE_STORAGE_KEY);
        const storage = raw ? JSON.parse(raw) : {};

        if (
            !storage ||
            typeof storage !== "object" ||
            Array.isArray(storage)
        ) {
            throw new Error("Invalid cache storage format.");
        }

        storage[cacheKey] = data;

        localStorage.setItem(
            CACHE_STORAGE_KEY,
            JSON.stringify(storage)
        );

    } catch (error) {
        console.warn(
            "[Staking Positions] Cache write failed:",
            error
        );
    }
}

function validateAddress(address) {
    if (
        typeof address !== "string" ||
        !isValidAddress(address)
    ) {
        throw new Error("Invalid wallet address.");
    }
}

function validateStartingBlock(fromBlock) {
    const startBlock = Number(fromBlock);

    if (
        !Number.isSafeInteger(startBlock) ||
        startBlock < DEFAULT_FROM_BLOCK
    ) {
        throw new Error("Invalid starting block.");
    }

    return startBlock;
}

function validatePositionId(positionId) {
    let id;

    try {
        if (
            typeof positionId === "number" &&
            !Number.isSafeInteger(positionId)
        ) {
            throw new Error("Unsafe numeric position ID.");
        }

        id = BigInt(positionId);
    } catch {
        throw new Error("Invalid position ID.");
    }

    if (id <= 0n) {
        throw new Error("Invalid position ID.");
    }

    return id;
}

function normalizePosition(position, id) {
    if (!position) {
        throw new Error("Unable to retrieve staking position.");
    }

    const user = position.user ?? position[0];
    const amount = position.amount ?? position[1];
    const reward = position.reward ?? position[2];
    const unlockTime = position.unlockTime ?? position[3];

    const principalWithdrawn =
        position.principalWithdrawn ?? position[4];

    const rewardClaimed =
        position.rewardClaimed ?? position[5];

    if (
        typeof user !== "string" ||
        !isValidAddress(user) ||
        amount === undefined ||
        reward === undefined ||
        unlockTime === undefined ||
        principalWithdrawn === undefined ||
        rewardClaimed === undefined
    ) {
        throw new Error("Invalid staking position data.");
    }

    return {
        id,
        user,
        amount: BigInt(amount),
        reward: BigInt(reward),
        unlockTime: BigInt(unlockTime),
        principalWithdrawn: Boolean(principalWithdrawn),
        rewardClaimed: Boolean(rewardClaimed)
    };
}

export async function getPositionDetails(positionId) {
    const id = validatePositionId(positionId);

    const position = await RPC.rpcRequest(provider => {
        const contract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        return contract.positions(id);
    });

    return normalizePosition(position, id);
}

export function formatPosition(position) {
    const now = BigInt(
        Math.floor(Date.now() / 1000)
    );

    const unlockTime = BigInt(position.unlockTime);

    if (
        unlockTime < 0n ||
        unlockTime > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        throw new Error("Invalid position unlock timestamp.");
    }

    const unlocked = now >= unlockTime;

    return {
        id: position.id.toString(),
        user: position.user,

        amount: position.amount,
        reward: position.reward,

        amountFormatted: formatJJS(position.amount),
        rewardFormatted: formatJJS(position.reward),

        unlockTime: position.unlockTime,
        unlockDate: formatDate(position.unlockTime),

        principalWithdrawn: position.principalWithdrawn,
        rewardClaimed: position.rewardClaimed,

        unlocked,

        countdown: unlocked
            ? "Unlocked"
            : formatCountdown(position.unlockTime),

        canWithdraw:
            unlocked &&
            !position.principalWithdrawn,

        canClaim:
            !position.rewardClaimed &&
            position.reward > 0n
    };
}

async function scanStakedEvents(
    walletAddress,
    fromBlock,
    toBlock
) {
    if (
        toBlock < fromBlock ||
        toBlock - fromBlock + 1 > EVENT_SCAN_CHUNK_SIZE
    ) {
        throw new Error(
            `Invalid RPC log range: ${fromBlock}-${toBlock}.`
        );
    }

    return RPC.rpcRequest(provider => {
        const contract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        const filter = contract.filters.Staked(
            null,
            walletAddress
        );

        return contract.queryFilter(
            filter,
            fromBlock,
            toBlock
        );
    });
}

function getErrorMessage(error) {
    return [
        error?.shortMessage,
        error?.message,
        error?.info?.error?.message,
        error?.info?.responseBody,
        error?.cause?.message
    ]
        .filter(Boolean)
        .join(" ");
}

function isLogRangeLimitError(error) {
    const message = getErrorMessage(error);

    return /block range|range.{0,50}(limit|large|exceed)|too many (results|logs)|query returned more|response size|limit exceeded|eth_getlogs|server response 400|invalid params|more than .* results/i.test(message);
}

function isRetryableScanError(error) {
    const message = getErrorMessage(error);

    return /timeout|timed out|network|socket|connection|429|rate limit|502|503|504|temporarily unavailable|server error/i.test(message);
}

function createBlockRanges(
    fromBlock,
    latestBlock,
    chunkSize
) {
    const ranges = [];

    for (
        let start = fromBlock;
        start <= latestBlock;
        start += chunkSize
    ) {
        ranges.push({
            fromBlock: start,
            toBlock: Math.min(
                start + chunkSize - 1,
                latestBlock
            )
        });
    }

    return ranges;
}

function persistPositionCache(
    cacheKey,
    positionIds,
    scannedThroughBlock
) {
    const sortedIds = Array.from(positionIds)
        .map(id => BigInt(id))
        .sort((a, b) =>
            a < b ? -1 : a > b ? 1 : 0
        );

    const cacheEntry = {
        schemaVersion: CACHE_SCHEMA_VERSION,
        ids: sortedIds.map(id => id.toString()),
        latestBlock: scannedThroughBlock,
        timestamp: Date.now()
    };

    positionIdsCache.set(cacheKey, cacheEntry);
    writePersistentCache(cacheKey, cacheEntry);

    return sortedIds;
}

async function scanRangeWithRetry(
    walletAddress,
    fromBlock,
    toBlock
) {
    let attempt = 0;

    while (true) {
        try {
            return await scanStakedEvents(
                walletAddress,
                fromBlock,
                toBlock
            );
        } catch (error) {
            if (
                attempt >= MAX_SCAN_RETRIES ||
                !isRetryableScanError(error) ||
                isLogRangeLimitError(error)
            ) {
                throw error;
            }

            attempt++;

            const delay = attempt * 1000;

            console.warn(
                `[Staking Positions] Retrying block range ${fromBlock}-${toBlock}. Attempt ${attempt}.`
            );

            await new Promise(resolve =>
                setTimeout(resolve, delay)
            );
        }
    }
}

async function scanPositionRange(
    walletAddress,
    fromBlock,
    latestBlock,
    positionIds,
    cacheKey
) {
    if (fromBlock > latestBlock) {
        return;
    }

    let effectiveChunkSize = EVENT_SCAN_CHUNK_SIZE;
    let nextBlock = fromBlock;

    const totalBlocks = latestBlock - fromBlock + 1;
    const scanStartedAt = Date.now();

    emitScanProgress(walletAddress, {
        status: "scanning",
        stage: "event-scan",
        fromBlock,
        latestBlock,
        currentBlock: fromBlock,
        totalBlocks,
        scannedBlocks: 0,
        percentage: 0,
        chunkSize: effectiveChunkSize,
        positionCount: positionIds.size
    });

    while (nextBlock <= latestBlock) {
        const ranges = createBlockRanges(
            nextBlock,
            latestBlock,
            effectiveChunkSize
        );

        const batch = ranges.slice(
            0,
            EVENT_SCAN_CONCURRENCY
        );

        const results = await Promise.allSettled(
            batch.map(range =>
                scanRangeWithRetry(
                    walletAddress,
                    range.fromBlock,
                    range.toBlock
                )
            )
        );

        const failedRanges = [];

        for (let i = 0; i < results.length; i++) {
            if (results[i].status === "rejected") {
                failedRanges.push({
                    range: batch[i],
                    error: results[i].reason
                });
            }
        }

        if (failedRanges.length > 0) {
            const canReduceRange = (
                effectiveChunkSize > MIN_RPC_LOG_BLOCK_RANGE &&
                failedRanges.every(item =>
                    isLogRangeLimitError(item.error)
                )
            );

            if (canReduceRange) {
                const previousChunkSize = effectiveChunkSize;

                effectiveChunkSize = Math.max(
                    MIN_RPC_LOG_BLOCK_RANGE,
                    Math.floor(effectiveChunkSize / 2)
                );

                console.warn(
                    `[Staking Positions] RPC log range reduced from ${previousChunkSize} to ${effectiveChunkSize} blocks.`
                );

                emitScanProgress(walletAddress, {
                    status: "scanning",
                    stage: "event-scan",
                    currentBlock: nextBlock,
                    latestBlock,
                    chunkSize: effectiveChunkSize,
                    positionCount: positionIds.size,
                    message: "Adjusting RPC block range."
                });

                continue;
            }

            const details = failedRanges.map(item => {
                const message =
                    getErrorMessage(item.error) ||
                    String(item.error);

                return (
                    `${item.range.fromBlock}-${item.range.toBlock}: ${message}`
                );
            });

            throw new Error(
                `Failed to scan ${failedRanges.length} RPC block range(s). ${details.join(" | ")}`
            );
        }

        for (const result of results) {
            for (const event of result.value) {
                const positionId =
                    event.args?.id ??
                    event.args?.[0];

                if (positionId !== undefined) {
                    positionIds.add(
                        BigInt(positionId).toString()
                    );
                }
            }
        }

        nextBlock = batch[batch.length - 1].toBlock + 1;

        const scannedBlocks = Math.min(
            totalBlocks,
            nextBlock - fromBlock
        );

        persistPositionCache(
            cacheKey,
            positionIds,
            nextBlock - 1
        );

        const percentage = Math.min(
            100,
            Math.floor(
                scannedBlocks / totalBlocks * 100
            )
        );

        emitScanProgress(walletAddress, {
            status: "scanning",
            stage: "event-scan",
            fromBlock,
            latestBlock,
            currentBlock: nextBlock,
            totalBlocks,
            scannedBlocks,
            percentage,
            chunkSize: effectiveChunkSize,
            positionCount: positionIds.size,
            elapsedMs: Date.now() - scanStartedAt
        });
    }
}

export async function getUserPositionIds(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    validateAddress(walletAddress);

    const startBlock = validateStartingBlock(fromBlock);

    const cacheKey = createCacheKey(
        walletAddress,
        startBlock
    );

    if (positionScanPromises.has(cacheKey)) {
        return positionScanPromises.get(cacheKey);
    }

    const scanPromise = (async () => {
        emitScanProgress(walletAddress, {
            status: "loading",
            stage: "initialization",
            message: "Checking Polygon block height."
        });

        const latestBlock = await RPC.rpcRequest(
            provider => provider.getBlockNumber()
        );

        if (
            !Number.isSafeInteger(latestBlock) ||
            latestBlock < 0
        ) {
            throw new Error("Unable to determine the latest block.");
        }

        if (startBlock > latestBlock) {
            emitScanProgress(walletAddress, {
                status: "completed",
                stage: "event-scan",
                positionCount: 0,
                percentage: 100
            });

            return [];
        }

        let cached = positionIdsCache.get(cacheKey);

        if (!isValidCacheEntry(cached)) {
            cached = readPersistentCache(cacheKey);

            if (cached) {
                positionIdsCache.set(cacheKey, cached);
            }
        }

        if (
            cached &&
            cached.latestBlock === latestBlock &&
            Date.now() - cached.timestamp < CACHE_DURATION
        ) {
            emitScanProgress(walletAddress, {
                status: "completed",
                stage: "cache",
                currentBlock: latestBlock,
                latestBlock,
                positionCount: cached.ids.length,
                percentage: 100,
                message: "Loaded staking position IDs from cache."
            });

            return cached.ids.map(id => BigInt(id));
        }

        const positionIds = new Set(
            cached?.ids || []
        );

        let scanFromBlock = startBlock;

        if (cached) {
            if (latestBlock < cached.latestBlock) {
                positionIds.clear();
                scanFromBlock = startBlock;
            } else {
                scanFromBlock = Math.max(
                    startBlock,
                    cached.latestBlock - EVENT_SCAN_OVERLAP + 1
                );
            }
        }

        await scanPositionRange(
            walletAddress,
            scanFromBlock,
            latestBlock,
            positionIds,
            cacheKey
        );

        const result = persistPositionCache(
            cacheKey,
            positionIds,
            latestBlock
        );

        emitScanProgress(walletAddress, {
            status: "completed",
            stage: "event-scan",
            currentBlock: latestBlock,
            latestBlock,
            positionCount: result.length,
            percentage: 100
        });

        return result;
    })();

    positionScanPromises.set(
        cacheKey,
        scanPromise
    );

    try {
        return await scanPromise;
    } catch (error) {
        emitScanProgress(walletAddress, {
            status: "failed",
            stage: "event-scan",
            message: getErrorMessage(error) || "Position event scan failed."
        });

        throw error;
    } finally {
        if (
            positionScanPromises.get(cacheKey) === scanPromise
        ) {
            positionScanPromises.delete(cacheKey);
        }
    }
}

async function processInBatches(
    items,
    batchSize,
    callback,
    onProgress
) {
    const results = [];
    const errors = [];

    for (
        let index = 0;
        index < items.length;
        index += batchSize
    ) {
        const batch = items.slice(
            index,
            index + batchSize
        );

        const batchResults = await Promise.allSettled(
            batch.map(item => callback(item))
        );

        for (let i = 0; i < batchResults.length; i++) {
            const result = batchResults[i];

            if (result.status === "fulfilled") {
                results.push(result.value);
                continue;
            }

            errors.push({
                item: String(batch[i]),
                error: result.reason
            });
        }

        if (typeof onProgress === "function") {
            onProgress({
                completed: Math.min(
                    index + batch.length,
                    items.length
                ),
                total: items.length,
                errors: errors.length
            });
        }
    }

    if (errors.length > 0) {
        const details = errors.map(item => {
            const message =
                getErrorMessage(item.error) ||
                String(item.error);

            return `Position ${item.item}: ${message}`;
        });

        throw new Error(
            `Unable to retrieve ${errors.length} staking position(s). ${details.join(" | ")}`
        );
    }

    return results;
}

export async function getUserPositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    validateAddress(walletAddress);

    emitScanProgress(walletAddress, {
        status: "loading",
        stage: "position-ids",
        message: "Loading staking position IDs."
    });

    const ids = await getUserPositionIds(
        walletAddress,
        fromBlock
    );

    emitScanProgress(walletAddress, {
        status: "loading",
        stage: "position-details",
        completed: 0,
        total: ids.length,
        positionCount: ids.length,
        message: "Loading staking position details."
    });

    if (ids.length === 0) {
        emitScanProgress(walletAddress, {
            status: "completed",
            stage: "position-details",
            completed: 0,
            total: 0,
            positionCount: 0
        });

        return [];
    }

    const positions = await processInBatches(
        ids,
        POSITION_BATCH_SIZE,
        id => getPositionDetails(id),
        progress => {
            emitScanProgress(walletAddress, {
                status: "loading",
                stage: "position-details",
                completed: progress.completed,
                total: progress.total,
                errors: progress.errors,
                percentage: Math.floor(
                    progress.completed / progress.total * 100
                )
            });
        }
    );

    const formattedPositions = positions
        .filter(position =>
            position.user.toLowerCase() ===
            walletAddress.toLowerCase()
        )
        .map(formatPosition);

    emitScanProgress(walletAddress, {
        status: "completed",
        stage: "position-details",
        completed: ids.length,
        total: ids.length,
        positionCount: formattedPositions.length,
        percentage: 100
    });

    return formattedPositions;
}

export async function getActivePositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    const positions = await getUserPositions(
        walletAddress,
        fromBlock
    );

    return positions.filter(position =>
        !position.principalWithdrawn ||
        !position.rewardClaimed
    );
}

export async function getWithdrawablePositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    const positions = await getUserPositions(
        walletAddress,
        fromBlock
    );

    return positions.filter(position =>
        position.canWithdraw
    );
}

export async function getClaimablePositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    const positions = await getUserPositions(
        walletAddress,
        fromBlock
    );

    return positions.filter(position =>
        position.canClaim
    );
}

export async function getCompletedPositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    const positions = await getUserPositions(
        walletAddress,
        fromBlock
    );

    return positions.filter(position =>
        position.principalWithdrawn &&
        position.rewardClaimed
    );
}

export async function getPositionSummary(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    const positions = await getUserPositions(
        walletAddress,
        fromBlock
    );

    let totalStaked = 0n;
    let totalRewards = 0n;

    let totalWithdrawn = 0;
    let totalClaimed = 0;

    for (const position of positions) {
        if (!position.principalWithdrawn) {
            totalStaked += position.amount;
        } else {
            totalWithdrawn++;
        }

        if (!position.rewardClaimed) {
            totalRewards += position.reward;
        } else {
            totalClaimed++;
        }
    }

    return {
        totalPositions: positions.length,

        totalStaked,
        totalRewards,

        totalWithdrawn,
        totalClaimed,

        totalStakedFormatted: formatJJS(totalStaked),
        totalRewardsFormatted: formatJJS(totalRewards),

        positions
    };
}
