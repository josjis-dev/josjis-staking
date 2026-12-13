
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
// 1. VALIDATE INPUT
// ============================================================

function validateWalletAddress(walletAddress) {
    if (
        typeof walletAddress !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)
    ) {
        throw new Error("A valid wallet address is required.");
    }
}

// ============================================================
// 2. CREATE EMPTY DASHBOARD DATA
// ============================================================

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
// 3. LOAD DASHBOARD OVERVIEW
// ============================================================

export async function loadDashboardOverview(walletAddress) {
    validateWalletAddress(walletAddress);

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
        try {
            if (typeof balanceResult.value !== "bigint") {
                throw new Error("Invalid token balance response.");
            }

            data.balance = balanceResult.value;

            data.balanceFormatted = formatJJS(
                balanceResult.value
            );

            data.balanceLoaded = true;

        } catch (error) {
            data.balanceError = getErrorMessage(error);

            console.error(
                "[Dashboard] Invalid JJS balance:",
                error
            );
        }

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
        try {
            const status = stakingResult.value;

            if (!status || typeof status !== "object") {
                throw new Error("Invalid staking status response.");
            }

            const requiredValues = [
                status.availableRewards,
                status.totalStaked,
                status.totalReservedRewards,
                status.nextPositionId
            ];

            if (
                requiredValues.some(
                    value => typeof value !== "bigint"
                )
            ) {
                throw new Error("Invalid staking statistics.");
            }

            data.stakingPaused = Boolean(status.paused);

            data.availableRewards = status.availableRewards;
            data.availableRewardsFormatted = formatJJS(
                status.availableRewards
            );

            data.totalStaked = status.totalStaked;
            data.totalStakedFormatted = formatJJS(
                status.totalStaked
            );

            data.totalReservedRewards = status.totalReservedRewards;
            data.totalReservedRewardsFormatted = formatJJS(
                status.totalReservedRewards
            );

            data.nextPositionId = status.nextPositionId;

            data.stakingStatusLoaded = true;

        } catch (error) {
            data.stakingStatusError = getErrorMessage(error);

            console.error(
                "[Dashboard] Invalid staking status:",
                error
            );
        }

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
// 4. LOAD USER POSITIONS
// ============================================================

export async function loadDashboardPositions(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    validateWalletAddress(walletAddress);

    return getPositionSummary(
        walletAddress,
        fromBlock
    );
}

// ============================================================
// 5. LOAD COMPLETE DASHBOARD
// ============================================================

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

        data.userTotalStaked = summary.totalStaked;
        data.userTotalStakedFormatted = summary.totalStakedFormatted;

        data.userTotalRewards = summary.totalRewards;
        data.userTotalRewardsFormatted = summary.totalRewardsFormatted;

        data.totalPositions = summary.totalPositions;
        data.totalWithdrawn = summary.totalWithdrawn;
        data.totalClaimed = summary.totalClaimed;

        data.positions = summary.positions;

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
// 6. RENDER DASHBOARD
// ============================================================

export function renderDashboard(elements, data) {
    if (!elements || !data) {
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
// 7. CLEAR DASHBOARD
// ============================================================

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
