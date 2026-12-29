/**
 * ============================================================
 * Project: josjis-staking
 * File: modules/positions.js
 * Description: Retrieves, caches, and summarizes staking positions.
 *
 * Responsibilities:
 * - Discover user staking positions through the contract position index.
 * - Load and validate position details.
 * - Cache position data and report scan progress.
 *
 * Dependencies:
 * - Central configuration loader.
 * - modules/config.js
 * - modules/helpers.js
 * - josjis-code Core RPC public module.
 * - Configured ethers dependency.
 *
 * Public API:
 * - Position discovery and summary functions exported by this module.
 *
 * Architecture:
 * - ES Module
 * - Staking application data module
 * ============================================================
 */


import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();
const ETHERS_SOURCE = APP_CONFIG?.dependencies?.ethers?.source;

if (
    typeof ETHERS_SOURCE !== "string" ||
    !ETHERS_SOURCE.startsWith("https://")
) {
    throw new Error(
        "Central ethers dependency configuration is unavailable."
    );
}

const { Contract } = await import(ETHERS_SOURCE);

if (typeof Contract !== "function") {
    throw new Error(
        "Ethers Contract constructor is unavailable."
    );
}

import {
    CONFIG,
    STAKING_ABI
} from "./config.js";

import {
    RPC
} from "https://code.josjis.dev/core/public/rpc.js";

import {
    formatJJS,
    formatDate,
    formatCountdown,
    isValidAddress
} from "./helpers.js";

// ============================================================
// SCAN CONFIGURATION
// ============================================================

const MAX_POSITION_BATCH_SIZE = 5;

const POSITION_BATCH_SIZE = Math.max(
    1,
    Math.min(
        MAX_POSITION_BATCH_SIZE,
        Number(CONFIG.positionBatchSize) || 3
    )
);

const DEFAULT_FROM_BLOCK = Number(
    CONFIG.deploymentBlock
);

const CHAIN_ID = Number(CONFIG.chainId);

const CACHE_STORAGE_KEY =
    "josjis_staking_positions";

const CACHE_SCHEMA_VERSION = 9;

if (
    !Number.isSafeInteger(DEFAULT_FROM_BLOCK) ||
    DEFAULT_FROM_BLOCK < 0
) {
    throw new Error(
        "Invalid staking deployment block configuration."
    );
}

if (
    !Number.isSafeInteger(CHAIN_ID) ||
    CHAIN_ID <= 0
) {
    throw new Error(
        "Invalid staking chain configuration."
    );
}

if (
    typeof CONFIG.stakingAddress !== "string" ||
    !isValidAddress(CONFIG.stakingAddress)
) {
    throw new Error(
        "Invalid staking contract address."
    );
}

const positionIdsCache = new Map();
const positionScanPromises = new Map();

// ============================================================
// PROGRESS EVENTS
// ============================================================

function emitScanProgress(
    walletAddress,
    details = {}
) {
    try {
        if (
            typeof window === "undefined" ||
            typeof window.dispatchEvent !== "function" ||
            typeof CustomEvent !== "function"
        ) {
            return;
        }

        window.dispatchEvent(
            new CustomEvent(
                "josjis:staking-position-scan",
                {
                    detail: {
                        walletAddress,
                        timestamp: Date.now(),
                        ...details
                    }
                }
            )
        );
    } catch (error) {
        console.warn(
            "[Staking Positions] Progress event failed:",
            error
        );
    }
}

// ============================================================
// ERROR UTILITIES
// ============================================================

function getErrorMessage(error) {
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

    return Array.from(
        new Set(messages)
    ).join(" | ") || "Unknown error.";
}

// ============================================================
// CACHE
// ============================================================

function createCacheKey(walletAddress) {
    return [
        CACHE_SCHEMA_VERSION,
        CHAIN_ID,
        CONFIG.stakingAddress.toLowerCase(),
        walletAddress.toLowerCase()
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
        Number.isSafeInteger(
            cached.scannedThroughPositionId
        ) &&
        cached.scannedThroughPositionId >= 0 &&
        Number.isFinite(cached.timestamp) &&
        cached.timestamp >= 0
    );
}

function readPersistentCache(cacheKey) {
    try {
        if (typeof localStorage === "undefined") {
            return null;
        }

        const raw = localStorage.getItem(
            CACHE_STORAGE_KEY
        );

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

function writePersistentCache(
    cacheKey,
    data
) {
    try {
        if (typeof localStorage === "undefined") {
            return;
        }

        const raw = localStorage.getItem(
            CACHE_STORAGE_KEY
        );

        const storage = raw
            ? JSON.parse(raw)
            : {};

        if (
            !storage ||
            typeof storage !== "object" ||
            Array.isArray(storage)
        ) {
            throw new Error(
                "Invalid cache storage format."
            );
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

function persistPositionCache(
    cacheKey,
    positionIds,
    scannedThroughPositionId
) {
    const sortedIds = Array.from(positionIds)
        .map(id => BigInt(id))
        .sort((a, b) =>
            a < b ? -1 : a > b ? 1 : 0
        );

    const cacheEntry = {
        schemaVersion: CACHE_SCHEMA_VERSION,
        ids: sortedIds.map(id =>
            id.toString()
        ),
        scannedThroughPositionId,
        timestamp: Date.now()
    };

    positionIdsCache.set(
        cacheKey,
        cacheEntry
    );

    writePersistentCache(
        cacheKey,
        cacheEntry
    );

    return sortedIds;
}

// ============================================================
// VALIDATION
// ============================================================

function validateAddress(address) {
    if (
        typeof address !== "string" ||
        !isValidAddress(address)
    ) {
        throw new Error(
            "Invalid wallet address."
        );
    }
}

function validateStartingBlock(fromBlock) {
    const startBlock = Number(fromBlock);

    if (
        !Number.isSafeInteger(startBlock) ||
        startBlock < DEFAULT_FROM_BLOCK
    ) {
        throw new Error(
            "Invalid starting block."
        );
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
            throw new Error();
        }

        id = BigInt(positionId);

    } catch {
        throw new Error(
            "Invalid position ID."
        );
    }

    if (id <= 0n) {
        throw new Error(
            "Invalid position ID."
        );
    }

    return id;
}

// ============================================================
// CONTRACT READS
// ============================================================

async function readNextPositionId() {
    const result = await RPC.rpcRequest(
        async provider => {
            const contract = new Contract(
                CONFIG.stakingAddress,
                STAKING_ABI,
                provider
            );

            return contract.nextPositionId();
        }
    );

    let nextId;

    try {
        nextId = BigInt(result);
    } catch {
        throw new Error(
            "Invalid nextPositionId response."
        );
    }

    if (
        nextId < 1n ||
        nextId > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        throw new Error(
            "Invalid staking position ID range."
        );
    }

    return Number(nextId);
}

// ============================================================
// POSITION NORMALIZATION
// ============================================================

function normalizePosition(position, id) {
    if (!position) {
        throw new Error(
            "Unable to retrieve staking position."
        );
    }

    const user =
        position.user ?? position[0];

    const amount =
        position.amount ?? position[1];

    const reward =
        position.reward ?? position[2];

    const unlockTime =
        position.unlockTime ?? position[3];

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
        throw new Error(
            "Invalid staking position data."
        );
    }

    return {
        id,
        user,
        amount: BigInt(amount),
        reward: BigInt(reward),
        unlockTime: BigInt(unlockTime),
        principalWithdrawn: Boolean(
            principalWithdrawn
        ),
        rewardClaimed: Boolean(
            rewardClaimed
        )
    };
}

// ============================================================
// POSITION DETAILS
// ============================================================

export async function getPositionDetails(
    positionId
) {
    const id = validatePositionId(
        positionId
    );

    const position = await RPC.rpcRequest(
        provider => {
            const contract = new Contract(
                CONFIG.stakingAddress,
                STAKING_ABI,
                provider
            );

            return contract.positions(id);
        }
    );

    return normalizePosition(
        position,
        id
    );
}

// ============================================================
// POSITION FORMATTING
// ============================================================

export function formatPosition(position) {
    const now = BigInt(
        Math.floor(Date.now() / 1000)
    );

    const unlockTime = BigInt(
        position.unlockTime
    );

    if (
        unlockTime < 0n ||
        unlockTime > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
        throw new Error(
            "Invalid position unlock timestamp."
        );
    }

    const unlocked = now >= unlockTime;

    return {
        id: position.id.toString(),
        user: position.user,
        amount: position.amount,
        reward: position.reward,

        amountFormatted: formatJJS(
            position.amount
        ),

        rewardFormatted: formatJJS(
            position.reward
        ),

        unlockTime: position.unlockTime,

        unlockDate: formatDate(
            position.unlockTime
        ),

        principalWithdrawn:
            position.principalWithdrawn,

        rewardClaimed:
            position.rewardClaimed,

        unlocked,

        countdown: unlocked
            ? "Unlocked"
            : formatCountdown(
                position.unlockTime
            ),

        canWithdraw:
            unlocked &&
            !position.principalWithdrawn,

        canClaim:
            !position.rewardClaimed &&
            position.reward > 0n
    };
}

// ============================================================
// BATCH PROCESSING
// ============================================================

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

        const batchResults =
            await Promise.allSettled(
                batch.map(item =>
                    callback(item)
                )
            );

        for (
            let i = 0;
            i < batchResults.length;
            i++
        ) {
            const result = batchResults[i];

            if (result.status === "fulfilled") {
                results.push(result.value);
            } else {
                errors.push({
                    item: String(batch[i]),
                    error: result.reason
                });
            }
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
                getErrorMessage(item.error);

            return `Position ${item.item}: ${message}`;
        });

        throw new Error(
            `Unable to retrieve ${errors.length} staking position(s). ${details.join(" | ")}`
        );
    }

    return results;
}

// ============================================================
// USER POSITION IDS
// ============================================================

export async function getUserPositionIds(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    validateAddress(walletAddress);

    validateStartingBlock(fromBlock);

    const normalizedWallet =
        walletAddress.toLowerCase();

    const cacheKey = createCacheKey(
        normalizedWallet
    );

    if (positionScanPromises.has(cacheKey)) {
        return positionScanPromises.get(
            cacheKey
        );
    }

    const scanPromise = (async () => {
        emitScanProgress(
            walletAddress,
            {
                status: "loading",
                stage: "initialization",
                message:
                    "Reading staking contract position index."
            }
        );

        const nextPositionId =
            await readNextPositionId();

        const lastPositionId =
            nextPositionId - 1;

        let cached =
            positionIdsCache.get(cacheKey);

        if (!isValidCacheEntry(cached)) {
            cached = readPersistentCache(
                cacheKey
            );

            if (cached) {
                positionIdsCache.set(
                    cacheKey,
                    cached
                );
            }
        }

        const positionIds = new Set(
            cached?.ids || []
        );

        let scannedThrough =
            cached?.scannedThroughPositionId || 0;

        if (scannedThrough > lastPositionId) {
            scannedThrough = 0;
            positionIds.clear();
        }

        if (scannedThrough >= lastPositionId) {
            emitScanProgress(
                walletAddress,
                {
                    status: "completed",
                    stage: "cache",
                    currentPositionId:
                        lastPositionId,
                    latestPositionId:
                        lastPositionId,
                    positionCount:
                        positionIds.size,
                    percentage: 100,
                    message:
                        "Loaded position IDs from cache."
                }
            );

            return Array.from(positionIds)
                .map(id => BigInt(id))
                .sort((a, b) =>
                    a < b ? -1 : a > b ? 1 : 0
                );
        }

        const firstPositionId =
            scannedThrough + 1;

        const totalPositions =
            lastPositionId - scannedThrough;

        emitScanProgress(
            walletAddress,
            {
                status: "scanning",
                stage: "position-index",
                currentPositionId:
                    firstPositionId,
                latestPositionId:
                    lastPositionId,
                scannedPositions: 0,
                totalPositions,
                percentage: 0,
                concurrency: POSITION_BATCH_SIZE,
                positionCount:
                    positionIds.size,
                message:
                    "Scanning staking position IDs."
            }
        );

        const scanStartedAt = Date.now();

        const idsToScan = [];

        for (
            let id = firstPositionId;
            id <= lastPositionId;
            id++
        ) {
            idsToScan.push(id);
        }

        await processInBatches(
            idsToScan,
            POSITION_BATCH_SIZE,
            async id => {
                const position =
                    await getPositionDetails(id);

                if (
                    position.user.toLowerCase() ===
                    normalizedWallet
                ) {
                    positionIds.add(
                        id.toString()
                    );
                }

                return id;
            },
            progress => {
                const currentPositionId =
                    firstPositionId +
                    progress.completed - 1;

                emitScanProgress(
                    walletAddress,
                    {
                        status: "scanning",
                        stage: "position-index",
                        currentPositionId:
                            currentPositionId,
                        latestPositionId:
                            lastPositionId,
                        scannedPositions:
                            progress.completed,
                        totalPositions,
                        percentage: Math.floor(
                            progress.completed /
                            totalPositions * 100
                        ),
                        concurrency:
                            POSITION_BATCH_SIZE,
                        positionCount:
                            positionIds.size,
                        elapsedMs:
                            Date.now() - scanStartedAt
                    }
                );
            }
        );

        persistPositionCache(
            cacheKey,
            positionIds,
            lastPositionId
        );

        const result = Array.from(positionIds)
            .map(id => BigInt(id))
            .sort((a, b) =>
                a < b ? -1 : a > b ? 1 : 0
            );

        emitScanProgress(
            walletAddress,
            {
                status: "completed",
                stage: "position-index",
                currentPositionId:
                    lastPositionId,
                latestPositionId:
                    lastPositionId,
                scannedPositions:
                    totalPositions,
                totalPositions,
                positionCount:
                    result.length,
                percentage: 100,
                elapsedMs:
                    Date.now() - scanStartedAt,
                message:
                    "Staking position index scan completed."
            }
        );

        return result;
    })();

    positionScanPromises.set(
        cacheKey,
        scanPromise
    );

    try {
        return await scanPromise;

    } catch (error) {
        emitScanProgress(
            walletAddress,
            {
                status: "failed",
                stage: "position-index",
                message:
                    getErrorMessage(error)
            }
        );

        throw error;

    } finally {
        if (
            positionScanPromises.get(cacheKey) ===
            scanPromise
        ) {
            positionScanPromises.delete(
                cacheKey
            );
        }
    }
}

// ============================================================
// USER POSITIONS
// ============================================================

export async function getUserPositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    validateAddress(walletAddress);

    emitScanProgress(
        walletAddress,
        {
            status: "loading",
            stage: "position-ids",
            message:
                "Loading staking position IDs."
        }
    );

    const ids = await getUserPositionIds(
        walletAddress,
        fromBlock
    );

    emitScanProgress(
        walletAddress,
        {
            status: "loading",
            stage: "position-details",
            completed: 0,
            total: ids.length,
            positionCount: ids.length,
            message:
                "Loading staking position details."
        }
    );

    if (ids.length === 0) {
        emitScanProgress(
            walletAddress,
            {
                status: "completed",
                stage: "position-details",
                completed: 0,
                total: 0,
                positionCount: 0,
                percentage: 100
            }
        );

        return [];
    }

    const positions = await processInBatches(
        ids,
        POSITION_BATCH_SIZE,
        id => getPositionDetails(id),
        progress => {
            emitScanProgress(
                walletAddress,
                {
                    status: "loading",
                    stage: "position-details",
                    completed:
                        progress.completed,
                    total: progress.total,
                    errors: progress.errors,
                    percentage: Math.floor(
                        progress.completed /
                        progress.total * 100
                    )
                }
            );
        }
    );

    const formattedPositions = positions
        .filter(position =>
            position.user.toLowerCase() ===
            walletAddress.toLowerCase()
        )
        .map(formatPosition);

    emitScanProgress(
        walletAddress,
        {
            status: "completed",
            stage: "position-details",
            completed: ids.length,
            total: ids.length,
            positionCount:
                formattedPositions.length,
            percentage: 100
        }
    );

    return formattedPositions;
}

// ============================================================
// POSITION FILTERS
// ============================================================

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

// ============================================================
// POSITION SUMMARY
// ============================================================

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

        totalStakedFormatted: formatJJS(
            totalStaked
        ),

        totalRewardsFormatted: formatJJS(
            totalRewards
        ),

        positions
    };
}
