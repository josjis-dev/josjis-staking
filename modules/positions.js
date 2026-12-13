
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING POSITIONS
 * FILE: modules/positions.js
 * ============================================================
 *
 * PURPOSE:
 * Retrieves, processes, caches, and summarizes staking positions.
 *
 * ARCHITECTURE:
 * - Ethers.js source comes from central configuration.
 * - JosJis Core RPC Manager handles blockchain reads.
 * - Staking configuration provides contract settings and ABI.
 * - Helpers provide formatting and address validation.
 *
 * IMPORTANT:
 * This module performs read-only blockchain operations.
 * It does not create wallet providers or sign transactions.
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
    !APP_CONFIG ||
    !APP_CONFIG.dependencies?.ethers?.source
) {
    throw new Error("JosJis ethers configuration is unavailable.");
}

const {
    Contract
} = await import(
    APP_CONFIG.dependencies.ethers.source
);

// ============================================================
// 2. STAKING CONFIGURATION
// ============================================================

import {
    CONFIG,
    STAKING_ABI
} from "./config.js";

// ============================================================
// 3. JOSJIS CORE
// ============================================================

import {
    RPC
} from "https://josjis.dev/assets/js/core/index.js";

// ============================================================
// 4. STAKING HELPERS
// ============================================================

import {
    formatJJS,
    formatDate,
    formatCountdown,
    isValidAddress
} from "./helpers.js";

// ============================================================
// 5. SCAN CONFIGURATION
// ============================================================

const EVENT_SCAN_CHUNK_SIZE = Math.max(
    1,
    Number(CONFIG.logChunkSize) || 10000
);

const DEFAULT_FROM_BLOCK = Number(
    CONFIG.deploymentBlock
);

const EVENT_SCAN_OVERLAP = Math.max(
    0,
    Number(CONFIG.eventScanOverlap) || 12
);

const EVENT_SCAN_CONCURRENCY = Math.max(
    1,
    Number(CONFIG.eventScanConcurrency) || 4
);

const POSITION_BATCH_SIZE = Math.max(
    1,
    Number(CONFIG.positionBatchSize) || 5
);

const CACHE_DURATION = Math.max(
    0,
    Number(CONFIG.cacheDuration) || 15000
);

if (
    !Number.isSafeInteger(DEFAULT_FROM_BLOCK) ||
    DEFAULT_FROM_BLOCK < 0
) {
    throw new Error("Invalid staking deployment block configuration.");
}

const CACHE_STORAGE_KEY = "josjis_staking_positions";

const positionIdsCache = new Map();
const positionScanPromises = new Map();

// ============================================================
// 6. CACHE STORAGE
// ============================================================

/**
 * Creates a unique cache key for a wallet and contract.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number} startBlock - Starting block.
 * @returns {string} Cache key.
 */
function createCacheKey(walletAddress, startBlock) {
    return [
        CONFIG.stakingAddress.toLowerCase(),
        walletAddress.toLowerCase(),
        startBlock
    ].join(":");
}

/**
 * Validates cached position identifiers.
 *
 * @param {object} cached - Cached data.
 * @returns {boolean} Whether the cache is valid.
 */
function isValidCacheEntry(cached) {
    return Boolean(
        cached &&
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

/**
 * Reads persistent cache from browser storage.
 *
 * @param {string} cacheKey - Cache identifier.
 * @returns {object|null} Cached data.
 */
function readPersistentCache(cacheKey) {
    try {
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

        if (!isValidCacheEntry(cached)) {
            return null;
        }

        return cached;

    } catch (error) {
        console.warn(
            "[Staking Positions] Cache read failed:",
            error
        );

        return null;
    }
}

/**
 * Saves discovered position IDs to browser storage.
 *
 * @param {string} cacheKey - Cache identifier.
 * @param {object} data - Cache data.
 */
function writePersistentCache(cacheKey, data) {
    try {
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

// ============================================================
// 7. ADDRESS VALIDATION
// ============================================================

/**
 * Validates an EVM wallet address.
 *
 * @param {string} address - Wallet address.
 */
function validateAddress(address) {
    if (
        typeof address !== "string" ||
        !isValidAddress(address)
    ) {
        throw new Error("Invalid wallet address.");
    }
}

// ============================================================
// 8. STARTING BLOCK VALIDATION
// ============================================================

/**
 * Validates the starting block.
 *
 * @param {number|string} fromBlock - Starting block.
 * @returns {number} Validated block.
 */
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

// ============================================================
// 9. POSITION ID VALIDATION
// ============================================================

/**
 * Converts a position ID into a validated BigInt.
 *
 * @param {string|number|bigint} positionId - Position ID.
 * @returns {bigint} Validated position ID.
 */
function validatePositionId(positionId) {
    let id;

    try {
        id = BigInt(positionId);
    } catch {
        throw new Error("Invalid position ID.");
    }

    if (id < 0n) {
        throw new Error("Invalid position ID.");
    }

    return id;
}

// ============================================================
// 10. READ POSITION DETAILS
// ============================================================

/**
 * Retrieves the details of a staking position.
 *
 * @param {string|number|bigint} positionId - Position ID.
 * @returns {Promise<object>} Position details.
 */
export async function getPositionDetails(positionId) {
    const id = validatePositionId(positionId);

    const position = await RPC.rpcRequest(provider => {
        const stakingContract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        return stakingContract.positions(id);
    });

    if (!position || !position.user) {
        throw new Error("Unable to retrieve staking position.");
    }

    return {
        id,
        user: position.user,
        amount: position.amount,
        reward: position.reward,
        unlockTime: position.unlockTime,
        principalWithdrawn: position.principalWithdrawn,
        rewardClaimed: position.rewardClaimed
    };
}

// ============================================================
// 11. FORMAT POSITION
// ============================================================

/**
 * Converts raw position data into display-ready values.
 *
 * @param {object} position - Raw position.
 * @returns {object} Formatted position.
 */
export function formatPosition(position) {
    const now = Math.floor(Date.now() / 1000);
    const unlockTime = Number(position.unlockTime);

    if (
        !Number.isSafeInteger(unlockTime) ||
        unlockTime < 0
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

// ============================================================
// 12. EVENT SCANNING
// ============================================================

/**
 * Retrieves Staked events for a wallet within a block range.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number} fromBlock - Starting block.
 * @param {number} toBlock - Ending block.
 * @returns {Promise<object[]>} Matching events.
 */
async function scanStakedEvents(
    walletAddress,
    fromBlock,
    toBlock
) {
    return RPC.rpcRequest(provider => {
        const stakingContract = new Contract(
            CONFIG.stakingAddress,
            STAKING_ABI,
            provider
        );

        const filter = stakingContract.filters.Staked(
            null,
            walletAddress
        );

        return stakingContract.queryFilter(
            filter,
            fromBlock,
            toBlock
        );
    });
}

/**
 * Creates block ranges for event scanning.
 *
 * @param {number} fromBlock - Starting block.
 * @param {number} latestBlock - Latest block.
 * @returns {Array<object>} Block ranges.
 */
function createBlockRanges(fromBlock, latestBlock) {
    const ranges = [];

    for (
        let start = fromBlock;
        start <= latestBlock;
        start += EVENT_SCAN_CHUNK_SIZE
    ) {
        ranges.push({
            fromBlock: start,
            toBlock: Math.min(
                start + EVENT_SCAN_CHUNK_SIZE - 1,
                latestBlock
            )
        });
    }

    return ranges;
}

/**
 * Executes event scans in limited concurrent batches.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number} fromBlock - Starting block.
 * @param {number} latestBlock - Latest block.
 * @param {Set<string>} positionIds - Existing position IDs.
 */
async function scanPositionRange(
    walletAddress,
    fromBlock,
    latestBlock,
    positionIds
) {
    if (fromBlock > latestBlock) {
        return;
    }

    const ranges = createBlockRanges(
        fromBlock,
        latestBlock
    );

    for (
        let index = 0;
        index < ranges.length;
        index += EVENT_SCAN_CONCURRENCY
    ) {
        const batch = ranges.slice(
            index,
            index + EVENT_SCAN_CONCURRENCY
        );

        const results = await Promise.all(
            batch.map(range =>
                scanStakedEvents(
                    walletAddress,
                    range.fromBlock,
                    range.toBlock
                )
            )
        );

        for (const events of results) {
            for (const event of events) {
                const positionId = event.args?.id;

                if (positionId !== undefined) {
                    positionIds.add(
                        positionId.toString()
                    );
                }
            }
        }
    }
}

// ============================================================
// 13. GET USER POSITION IDS
// ============================================================

/**
 * Discovers position IDs using persistent incremental scanning.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<bigint[]>} Sorted position IDs.
 */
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
            return [];
        }

        let cached = positionIdsCache.get(cacheKey);

        if (!isValidCacheEntry(cached)) {
            cached = readPersistentCache(cacheKey);

            if (cached) {
                positionIdsCache.set(
                    cacheKey,
                    cached
                );
            }
        }

        if (
            cached &&
            cached.latestBlock === latestBlock &&
            Date.now() - cached.timestamp < CACHE_DURATION
        ) {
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
            positionIds
        );

        const sortedIds = Array.from(positionIds)
            .map(id => BigInt(id))
            .sort((a, b) =>
                a < b ? -1 : a > b ? 1 : 0
            );

        const updatedCache = {
            ids: sortedIds.map(id => id.toString()),
            latestBlock,
            timestamp: Date.now()
        };

        positionIdsCache.set(
            cacheKey,
            updatedCache
        );

        writePersistentCache(
            cacheKey,
            updatedCache
        );

        return sortedIds;
    })();

    positionScanPromises.set(
        cacheKey,
        scanPromise
    );

    try {
        return await scanPromise;

    } finally {
        if (
            positionScanPromises.get(cacheKey) ===
            scanPromise
        ) {
            positionScanPromises.delete(cacheKey);
        }
    }
}

// ============================================================
// 14. LIMITED CONCURRENT EXECUTION
// ============================================================

/**
 * Executes asynchronous tasks in limited batches.
 *
 * @param {Array<*>} items - Input items.
 * @param {number} batchSize - Maximum concurrent tasks.
 * @param {Function} callback - Async callback.
 * @returns {Promise<Array<*>>} Task results.
 */
async function processInBatches(
    items,
    batchSize,
    callback
) {
    const results = [];

    for (
        let index = 0;
        index < items.length;
        index += batchSize
    ) {
        const batch = items.slice(
            index,
            index + batchSize
        );

        const batchResults = await Promise.all(
            batch.map(item => callback(item))
        );

        results.push(...batchResults);
    }

    return results;
}

// ============================================================
// 15. GET USER POSITIONS
// ============================================================

/**
 * Retrieves all staking positions belonging to a wallet.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object[]>} Formatted positions.
 */
export async function getUserPositions(
    walletAddress,
    fromBlock = DEFAULT_FROM_BLOCK
) {
    validateAddress(walletAddress);

    const ids = await getUserPositionIds(
        walletAddress,
        fromBlock
    );

    const positions = await processInBatches(
        ids,
        POSITION_BATCH_SIZE,
        id => getPositionDetails(id)
    );

    return positions
        .filter(position =>
            position.user.toLowerCase() ===
            walletAddress.toLowerCase()
        )
        .map(formatPosition);
}

// ============================================================
// 16. GET ACTIVE POSITIONS
// ============================================================

/**
 * Retrieves positions that have not completed both actions.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object[]>} Active positions.
 */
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

// ============================================================
// 17. GET WITHDRAWABLE POSITIONS
// ============================================================

/**
 * Retrieves positions whose principal can be withdrawn.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object[]>} Withdrawable positions.
 */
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

// ============================================================
// 18. GET CLAIMABLE POSITIONS
// ============================================================

/**
 * Retrieves positions with unclaimed staking rewards.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object[]>} Claimable positions.
 */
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

// ============================================================
// 19. GET COMPLETED POSITIONS
// ============================================================

/**
 * Retrieves positions whose principal and reward are completed.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object[]>} Completed positions.
 */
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
// 20. GET POSITION SUMMARY
// ============================================================

/**
 * Calculates staking totals for a wallet.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object>} Position summary.
 */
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
