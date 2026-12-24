
/**
 * ============================================================
 * PROJECT: josjis
 * MODULE: STAKING DASHBOARD
 * FILE: modules/dashboard.js
 * ============================================================
 *
 * PURPOSE:
 * Retrieves, validates, and formats staking dashboard data.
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

function validateWalletAddress(walletAddress) {
    if (
        typeof walletAddress !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)
    ) {
        throw new Error(
            "A valid wallet address is required."
        );
    }

    return walletAddress;
}

function validateStartingBlock(fromBlock) {
    const startBlock = Number(fromBlock);
    const deploymentBlock = Number(CONFIG.deploymentBlock);

    if (
        !Number.isSafeInteger(deploymentBlock) ||
        deploymentBlock < 0
    ) {
        throw new Error(
            "Invalid staking deployment block configuration."
        );
    }

    if (
        !Number.isSafeInteger(startBlock) ||
        startBlock < deploymentBlock
    ) {
        throw new Error(
            "Invalid position scan starting block."
        );
    }

    return startBlock;
}

function validateBigInt(value, field) {
    let result;

    try {
        result = BigInt(value);
    } catch {
        throw new Error(
            `Invalid ${field} response.`
        );
    }

    if (result < 0n) {
        throw new Error(
            `Invalid ${field} response.`
        );
    }

    return result;
}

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
        data.balanceError =
            getErrorMessage(error) ||
            "Unable to load JJS balance.";

        console.error(
            "[Dashboard] JJS balance loading failed:",
            error
        );
    }
}

// ============================================================
// 5. LOAD GLOBAL STAKING STATUS
// ============================================================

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

        const availableRewards = validateBigInt(
            status.availableRewards,
            "available rewards"
        );

        const totalStaked = validateBigInt(
            status.totalStaked,
            "total staked"
        );

        const totalReservedRewards = validateBigInt(
            status.totalReservedRewards,
            "total reserved rewards"
        );

        const nextPositionId = validateBigInt(
            status.nextPositionId,
            "next position ID"
        );

        if (typeof status.paused !== "boolean") {
            throw new Error(
                "Invalid staking pause status."
            );
        }

        data.availableRewards = availableRewards;
        data.totalStaked = totalStaked;
        data.totalReservedRewards = totalReservedRewards;
        data.nextPositionId = nextPositionId;
        data.stakingPaused = status.paused;

        data.availableRewardsFormatted =
            formatJJS(availableRewards);

        data.totalStakedFormatted =
            formatJJS(totalStaked);

        data.totalReservedRewardsFormatted =
            formatJJS(totalReservedRewards);

        data.stakingStatusLoaded = true;

    } catch (error) {
        data.stakingStatusError =
            getErrorMessage(error) ||
            "Unable to load staking status.";

        console.error(
            "[Dashboard] Staking status loading failed:",
            error
        );
    }
}

// ============================================================
// 6. LOAD DASHBOARD OVERVIEW
// ============================================================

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

export async function loadDashboardPositions(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    validateWalletAddress(walletAddress);

    const startBlock = validateStartingBlock(
        fromBlock
    );

    return getPositionSummary(
        walletAddress,
        startBlock
    );
}

// ============================================================
// 8. PROCESS USER POSITION SUMMARY
// ============================================================

function applyPositionSummary(data, summary) {
    if (
        !summary ||
        typeof summary !== "object" ||
        Array.isArray(summary)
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

    if (summary.positions.length !== totalPositions) {
        throw new Error(
            "Position count does not match the returned positions."
        );
    }

    for (const position of summary.positions) {
        if (
            !position ||
            typeof position !== "object" ||
            typeof position.id !== "string" ||
            typeof position.user !== "string"
        ) {
            throw new Error(
                "Invalid staking position entry."
            );
        }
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

export async function loadDashboardData(
    walletAddress,
    fromBlock = CONFIG.deploymentBlock
) {
    validateWalletAddress(walletAddress);

    const startBlock = validateStartingBlock(
        fromBlock
    );

    const data = createEmptyDashboardData(
        walletAddress
    );

    const overviewPromise = Promise.all([
        loadBalance(data, walletAddress),
        loadStakingStatus(data)
    ]);

    const positionsPromise = (async () => {
        try {
            const summary = await loadDashboardPositions(
                walletAddress,
                startBlock
            );

            applyPositionSummary(data, summary);

        } catch (error) {
            data.positionError =
                getErrorMessage(error) ||
                "Unable to load staking positions.";

            console.error(
                "[Dashboard] Position loading failed:",
                error
            );
        }
    })();

    await Promise.all([
        overviewPromise,
        positionsPromise
    ]);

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

        if (
            element &&
            value !== undefined &&
            value !== null
        ) {
            element.textContent = value;
        }
    }

    if (elements.stakingStatus) {
        elements.stakingStatus.textContent =
            data.stakingStatusLoaded
                ? (
                    data.stakingPaused
                        ? "Paused"
                        : "Active"
                )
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

export function clearDashboard(elements) {
    if (!elements || typeof elements !== "object") {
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
