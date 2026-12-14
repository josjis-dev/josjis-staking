
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING DASHBOARD
 * FILE: modules/dashboard.js
 * ============================================================
 *
 * PURPOSE:
 * Retrieves, processes, and formats staking dashboard data.
 *
 * RESPONSIBILITIES:
 * 1. Retrieve the user's JJS token balance.
 * 2. Retrieve global staking contract statistics.
 * 3. Retrieve the user's staking positions.
 * 4. Calculate user staking summaries.
 * 5. Handle read failures independently.
 * 6. Provide formatted dashboard data.
 * 7. Clear dashboard values when the wallet disconnects.
 *
 * ARCHITECTURE:
 * - Contracts module handles blockchain reads.
 * - Positions module handles position discovery and summaries.
 * - Helpers module handles display formatting.
 * - Config module provides centralized staking settings.
 * - JosJis Core manages shared blockchain RPC operations.
 *
 * IMPORTANT:
 * This module performs read-only blockchain operations.
 * It does not create providers or sign transactions.
 * ============================================================
 */

// ============================================================
// 1. IMPORT MODULES
// ============================================================

import {
    getJJSBalance,
    getStakingStatus
} from "./contracts.js";

import {
    getPositionSummary
} from "./positions.js";

import {
    formatJJS,
    getErrorMessage
} from "./helpers.js";

import {
    CONFIG
} from "./config.js";

// ============================================================
// 2. VALIDATE INPUT
// ============================================================

/**
 * Validates an EVM wallet address.
 *
 * @param {string} walletAddress - Wallet address.
 * @returns {boolean} True if valid.
 */
function validateWalletAddress(walletAddress) {
    if (
        typeof walletAddress !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)
    ) {
        throw new Error(
            "A valid wallet address is required."
        );
    }

    return true;
}

/**
 * Validates a non-negative BigInt value.
 *
 * @param {*} value - Value to validate.
 * @param {string} field - Field name.
 * @returns {bigint} Validated value.
 */
function validateBigInt(value, field) {
    if (
        typeof value !== "bigint" ||
        value < 0n
    ) {
        throw new Error(
            `Invalid ${field} response.`
        );
    }

    return value;
}

/**
 * Validates a non-negative integer.
 *
 * @param {*} value - Value to validate.
 * @param {string} field - Field name.
 * @returns {number} Validated value.
 */
function validateCount(value, field) {
    if (
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new Error(
            `Invalid ${field} response.`
        );
    }

    return value;
}

// ============================================================
// 3. CREATE EMPTY DASHBOARD DATA
// ============================================================

/**
 * Creates the default dashboard data structure.
 *
 * @param {string} walletAddress - Wallet address.
 * @returns {object} Empty dashboard data.
 */
function createEmptyDashboardData(walletAddress) {
    return {
        walletAddress,

        balance: 0n,
        balanceFormatted: formatJJS(0n),
        balanceError: null,
        balanceLoaded: false,

        stakingPaused: false,

        availableRewards: 0n,
        availableRewardsFormatted: formatJJS(0n),

        totalStaked: 0n,
        totalStakedFormatted: formatJJS(0n),

        totalReservedRewards: 0n,
        totalReservedRewardsFormatted: formatJJS(0n),

        nextPositionId: 0n,

        stakingStatusError: null,
        stakingStatusLoaded: false,

        userTotalStaked: 0n,
        userTotalStakedFormatted: formatJJS(0n),

        userTotalRewards: 0n,
        userTotalRewardsFormatted: formatJJS(0n),

        totalPositions: 0,
        totalWithdrawn: 0,
        totalClaimed: 0,

        positions: [],

        positionError: null,
        positionsLoaded: false,

        hasErrors: false
    };
}

// ============================================================
// 4. LOAD TOKEN BALANCE
// ============================================================

/**
 * Loads and validates the user's JJS token balance.
 *
 * @param {object} data - Dashboard data object.
 * @param {string} walletAddress - Wallet address.
 */
async function loadBalance(data, walletAddress) {
    try {
        const balance = await getJJSBalance(
            walletAddress
        );

        data.balance = validateBigInt(
            balance,
            "token balance"
        );

        data.balanceFormatted = formatJJS(
            data.balance
        );

        data.balanceLoaded = true;

    } catch (error) {
        data.balanceError = getErrorMessage(error);

        console.error(
            "[Dashboard] JJS balance loading failed:",
            error
        );
    }
}

// ============================================================
// 5. LOAD GLOBAL STAKING STATUS
// ============================================================

/**
 * Loads and validates global staking statistics.
 *
 * @param {object} data - Dashboard data object.
 */
async function loadStakingStatus(data) {
    try {
        const status = await getStakingStatus();

        if (
            !status ||
            typeof status !== "object"
        ) {
            throw new Error(
                "Invalid staking status response."
            );
        }

        data.availableRewards = validateBigInt(
            status.availableRewards,
            "available rewards"
        );

        data.totalStaked = validateBigInt(
            status.totalStaked,
            "total staked"
        );

        data.totalReservedRewards = validateBigInt(
            status.totalReservedRewards,
            "total reserved rewards"
        );

        data.nextPositionId = validateBigInt(
            status.nextPositionId,
            "next position ID"
        );

        if (typeof status.paused !== "boolean") {
            throw new Error(
                "Invalid staking pause status."
            );
        }

        data.stakingPaused = status.paused;

        data.availableRewardsFormatted = formatJJS(
            data.availableRewards
        );

        data.totalStakedFormatted = formatJJS(
            data.totalStaked
        );

        data.totalReservedRewardsFormatted = formatJJS(
            data.totalReservedRewards
        );

        data.stakingStatusLoaded = true;

    } catch (error) {
        data.stakingStatusError = getErrorMessage(error);

        console.error(
            "[Dashboard] Staking status loading failed:",
            error
        );
    }
}

// ============================================================
// 6. LOAD DASHBOARD OVERVIEW
// ============================================================

/**
 * Loads wallet balance and global staking statistics.
 *
 * @param {string} walletAddress - Wallet address.
 * @returns {Promise<object>} Dashboard overview.
 */
export async function loadDashboardOverview(walletAddress) {
    validateWalletAddress(walletAddress);

    const data = createEmptyDashboardData(
        walletAddress
    );

    await Promise.all([
        loadBalance(data, walletAddress),
        loadStakingStatus(data)
    ]);

    data.hasErrors = (
        !data.balanceLoaded ||
        !data.stakingStatusLoaded
    );

    return data;
}

// ============================================================
// 7. LOAD USER POSITIONS
// ============================================================

/**
 * Loads the user's staking position summary.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number} fromBlock - Starting block.
 * @returns {Promise<object>} Position summary.
 */
export async function loadDashboardPositions(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    validateWalletAddress(walletAddress);

    if (
        !Number.isSafeInteger(fromBlock) ||
        fromBlock < 0
    ) {
        throw new Error(
            "Invalid position scan starting block."
        );
    }

    return getPositionSummary(
        walletAddress,
        fromBlock
    );
}

// ============================================================
// 8. PROCESS USER POSITION SUMMARY
// ============================================================

/**
 * Validates and applies the position summary.
 *
 * @param {object} data - Dashboard data object.
 * @param {object} summary - Position summary.
 */
function applyPositionSummary(data, summary) {
    if (
        !summary ||
        typeof summary !== "object"
    ) {
        throw new Error(
            "Invalid position summary response."
        );
    }

    const totalStaked = validateBigInt(
        summary.totalStaked,
        "user total staked"
    );

    const totalRewards = validateBigInt(
        summary.totalRewards,
        "user total rewards"
    );

    const totalPositions = validateCount(
        summary.totalPositions,
        "total positions"
    );

    const totalWithdrawn = validateCount(
        summary.totalWithdrawn,
        "total withdrawn"
    );

    const totalClaimed = validateCount(
        summary.totalClaimed,
        "total claimed"
    );

    if (!Array.isArray(summary.positions)) {
        throw new Error(
            "Invalid positions array."
        );
    }

    data.userTotalStaked = totalStaked;

    data.userTotalStakedFormatted =
        typeof summary.totalStakedFormatted === "string"
            ? summary.totalStakedFormatted
            : formatJJS(totalStaked);

    data.userTotalRewards = totalRewards;

    data.userTotalRewardsFormatted =
        typeof summary.totalRewardsFormatted === "string"
            ? summary.totalRewardsFormatted
            : formatJJS(totalRewards);

    data.totalPositions = totalPositions;
    data.totalWithdrawn = totalWithdrawn;
    data.totalClaimed = totalClaimed;

    data.positions = summary.positions;

    data.positionsLoaded = true;
}

// ============================================================
// 9. LOAD COMPLETE DASHBOARD
// ============================================================

/**
 * Loads overview and user position data independently.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number} fromBlock - Starting block.
 * @returns {Promise<object>} Complete dashboard data.
 */
export async function loadDashboardData(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    validateWalletAddress(walletAddress);

    const data = await loadDashboardOverview(
        walletAddress
    );

    try {
        const summary = await loadDashboardPositions(
            walletAddress,
            fromBlock
        );

        applyPositionSummary(data, summary);

    } catch (error) {
        data.positionError = getErrorMessage(error);

        console.error(
            "[Dashboard] Position loading failed:",
            error
        );
    }

    data.hasErrors = (
        !data.balanceLoaded ||
        !data.stakingStatusLoaded ||
        !data.positionsLoaded
    );

    return data;
}

// ============================================================
// 10. RENDER DASHBOARD
// ============================================================

/**
 * Renders formatted dashboard values.
 *
 * @param {object} elements - Dashboard DOM elements.
 * @param {object} data - Dashboard data.
 */
export function renderDashboard(elements, data) {
    if (
        !elements ||
        !data ||
        typeof data !== "object"
    ) {
        return;
    }

    const values = {
        balance: data.balanceFormatted,
        totalStaked: data.totalStakedFormatted,
        availableRewards: data.availableRewardsFormatted,
        totalReservedRewards: data.totalReservedRewardsFormatted,

        userTotalStaked: data.userTotalStakedFormatted,
        userTotalRewards: data.userTotalRewardsFormatted,

        totalPositions: String(data.totalPositions),
        totalWithdrawn: String(data.totalWithdrawn),
        totalClaimed: String(data.totalClaimed)
    };

    for (const [key, value] of Object.entries(values)) {
        const element = elements[key];

        if (element && value !== undefined) {
            element.textContent = value;
        }
    }

    if (elements.stakingStatus) {
        elements.stakingStatus.textContent =
            data.stakingStatusLoaded
                ? (data.stakingPaused ? "Paused" : "Active")
                : "Unavailable";
    }

    if (elements.balanceError) {
        elements.balanceError.textContent =
            data.balanceError || "";
    }

    if (elements.stakingStatusError) {
        elements.stakingStatusError.textContent =
            data.stakingStatusError || "";
    }

    if (elements.positionError) {
        elements.positionError.textContent =
            data.positionError || "";
    }
}

// ============================================================
// 11. CLEAR DASHBOARD
// ============================================================

/**
 * Resets dashboard elements after wallet disconnection.
 *
 * @param {object} elements - Dashboard DOM elements.
 */
export function clearDashboard(elements) {
    if (!elements) {
        return;
    }

    const resetValues = {
        balance: formatJJS(0n),
        totalStaked: formatJJS(0n),
        availableRewards: formatJJS(0n),
        totalReservedRewards: formatJJS(0n),

        userTotalStaked: formatJJS(0n),
        userTotalRewards: formatJJS(0n),

        totalPositions: "0",
        totalWithdrawn: "0",
        totalClaimed: "0",

        stakingStatus: "Disconnected",

        balanceError: "",
        stakingStatusError: "",
        positionError: ""
    };

    for (const [key, value] of Object.entries(resetValues)) {
        const element = elements[key];

        if (element) {
            element.textContent = value;
        }
    }
}
