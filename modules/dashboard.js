
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING DASHBOARD
 * FILE: member/staking/modules/dashboard.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Retrieves and prepares staking dashboard information.
 *
 * RESPONSIBILITIES:
 * 1. Retrieve the user's JJS token balance.
 * 2. Retrieve global staking contract statistics.
 * 3. Retrieve the user's complete staking positions.
 * 4. Calculate user staking summaries.
 * 5. Handle read failures independently.
 * 6. Provide formatted dashboard data.
 * 7. Clear dashboard values when the wallet disconnects.
 *
 * ARCHITECTURE:
 * - Contracts module handles token and staking reads.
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
// 1. IMPORT STAKING CONTRACT READS
// ============================================================

import {
    getJJSBalance,
    getStakingStatus
} from "./contracts.js";

// ============================================================
// 2. IMPORT POSITION MANAGEMENT
// ============================================================

import {
    getPositionSummary
} from "./positions.js";

// ============================================================
// 3. IMPORT HELPERS
// ============================================================

import {
    formatJJS,
    getErrorMessage
} from "./helpers.js";

// ============================================================
// 4. IMPORT CENTRALIZED STAKING CONFIGURATION
// ============================================================

import {
    CONFIG
} from "./config.js";

// ============================================================
// 5. CREATE EMPTY DASHBOARD DATA
// ============================================================

/**
 * Creates an empty dashboard data structure.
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
// 6. LOAD DASHBOARD OVERVIEW
// ============================================================

/**
 * Loads the user's token balance and global staking statistics.
 *
 * Position history is intentionally excluded from this operation.
 * This allows the main dashboard to display its primary data
 * without waiting for historical event scanning.
 *
 * @param {string} walletAddress - Wallet address.
 * @returns {Promise<object>} Dashboard overview data.
 */
export async function loadDashboardOverview(walletAddress) {
    if (!walletAddress) {
        throw new Error(
            "Wallet address is required."
        );
    }

    const data = createEmptyDashboardData(walletAddress);

    const [
        balanceResult,
        stakingResult
    ] = await Promise.allSettled([
        getJJSBalance(walletAddress),
        getStakingStatus()
    ]);

    // --------------------------------------------------------
    // PROCESS TOKEN BALANCE
    // --------------------------------------------------------

    if (balanceResult.status === "fulfilled") {
        data.balance = balanceResult.value;

        data.balanceFormatted = formatJJS(
            balanceResult.value
        );

        data.balanceLoaded = true;

    } else {
        data.balanceError = getErrorMessage(
            balanceResult.reason
        );

        console.error(
            "[Dashboard] JJS balance loading failed:",
            balanceResult.reason
        );
    }

    // --------------------------------------------------------
    // PROCESS GLOBAL STAKING STATUS
    // --------------------------------------------------------

    if (stakingResult.status === "fulfilled") {
        const status = stakingResult.value;

        data.stakingPaused = status.paused;

        data.availableRewards =
            status.availableRewards;

        data.availableRewardsFormatted = formatJJS(
            status.availableRewards
        );

        data.totalStaked =
            status.totalStaked;

        data.totalStakedFormatted = formatJJS(
            status.totalStaked
        );

        data.totalReservedRewards =
            status.totalReservedRewards;

        data.totalReservedRewardsFormatted = formatJJS(
            status.totalReservedRewards
        );

        data.nextPositionId =
            status.nextPositionId;

        data.stakingStatusLoaded = true;

    } else {
        data.stakingStatusError = getErrorMessage(
            stakingResult.reason
        );

        console.error(
            "[Dashboard] Staking status loading failed:",
            stakingResult.reason
        );
    }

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
 * Loads the user's complete staking position history.
 *
 * This operation runs independently from dashboard overview.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object>} User position summary.
 */
export async function loadDashboardPositions(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    if (!walletAddress) {
        throw new Error(
            "Wallet address is required."
        );
    }

    return getPositionSummary(
        walletAddress,
        fromBlock
    );
}

// ============================================================
// 8. LOAD COMPLETE DASHBOARD
// ============================================================

/**
 * Loads all dashboard information for legacy integrations.
 *
 * The main controller should prefer loadDashboardOverview()
 * and loadDashboardPositions() separately.
 *
 * @param {string} walletAddress - Wallet address.
 * @param {number|string} fromBlock - Starting block.
 * @returns {Promise<object>} Complete dashboard data.
 */
export async function loadDashboardData(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    const data = await loadDashboardOverview(
        walletAddress
    );

    try {
        const summary = await loadDashboardPositions(
            walletAddress,
            fromBlock
        );

        data.userTotalStaked =
            summary.totalStaked;

        data.userTotalStakedFormatted =
            summary.totalStakedFormatted;

        data.userTotalRewards =
            summary.totalRewards;

        data.userTotalRewardsFormatted =
            summary.totalRewardsFormatted;

        data.totalPositions =
            summary.totalPositions;

        data.totalWithdrawn =
            summary.totalWithdrawn;

        data.totalClaimed =
            summary.totalClaimed;

        data.positions =
            summary.positions;

        data.positionsLoaded = true;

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
// 9. RENDER DASHBOARD
// ============================================================

/**
 * Updates dashboard elements using retrieved data.
 *
 * Optional DOM elements are supported.
 *
 * @param {object} elements - Dashboard DOM elements.
 * @param {object} data - Dashboard data.
 * @returns {void}
 */
export function renderDashboard(elements, data) {
    if (!elements || !data) {
        return;
    }

    const values = {
        balance: data.balanceFormatted,
        totalStaked: data.totalStakedFormatted,
        availableRewards: data.availableRewardsFormatted,
        totalReservedRewards:
            data.totalReservedRewardsFormatted,

        userTotalStaked:
            data.userTotalStakedFormatted,

        userTotalRewards:
            data.userTotalRewardsFormatted,

        totalPositions: String(data.totalPositions),
        totalWithdrawn: String(data.totalWithdrawn),
        totalClaimed: String(data.totalClaimed)
    };

    for (const [key, value] of Object.entries(values)) {
        const element = elements[key];

        if (element) {
            element.textContent = value;
        }
    }

    if (elements.stakingStatus) {
        elements.stakingStatus.textContent =
            data.stakingStatusLoaded
                ? (data.stakingPaused ? "Paused" : "Active")
                : "Unavailable";
    }
}

// ============================================================
// 10. CLEAR DASHBOARD
// ============================================================

/**
 * Clears dashboard values when the wallet disconnects.
 *
 * @param {object} elements - Dashboard DOM elements.
 * @returns {void}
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

        stakingStatus: "Disconnected"
    };

    for (const [key, value] of Object.entries(resetValues)) {
        const element = elements[key];

        if (element) {
            element.textContent = value;
        }
    }
}
