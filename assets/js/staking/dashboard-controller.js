/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/dashboard-controller.js
 * Description: Coordinates staking dashboard data and position refresh operations.
 *
 * Responsibilities:
 * - Load dashboard overview and staking positions.
 * - Manage position-scan progress notifications.
 * - Prevent stale dashboard requests from updating the interface.
 *
 * Dependencies:
 * - ../../../modules/helpers.js
 * - ../../../modules/dashboard.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - createDashboardController
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import {
    formatJJS,
    getErrorMessage
} from "../../../modules/helpers.js";

import {
    loadDashboardOverview,
    loadDashboardPositions,
    clearDashboard
} from "../../../modules/dashboard.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setMessage,
    updateActionButtons
} from "./ui.js";

export function createDashboardController({
    initializeContracts,
    updateDurationInfo,
    renderPositions
} = {}) {
    let activeScanListener = null;

    function isActiveWallet(address) {
        return Boolean(
            address &&
            state.walletAddress &&
            typeof address === "string" &&
            address.toLowerCase() ===
                state.walletAddress.toLowerCase()
        );
    }

    function isCurrentDashboardRequest(
        sequence,
        address
    ) {
        return (
            sequence === control.dashboardRefreshSequence &&
            isActiveWallet(address) &&
            state.connected
        );
    }

    function updateDashboardOverview(data = {}) {
        if (
            data.balanceLoaded &&
            elements.availableBalance
        ) {
            elements.availableBalance.textContent =
                data.balanceFormatted || "0";
        }

        if (data.stakingStatusLoaded) {
            state.stakingPaused =
                Boolean(data.stakingPaused);
        }

        updateActionButtons();
    }

    function getActivePositionCount(positions) {
        if (!Array.isArray(positions)) {
            return 0;
        }

        return positions.filter(position =>
            position &&
            (
                !position.principalWithdrawn ||
                !position.rewardClaimed
            )
        ).length;
    }

    function updateDashboardPositions(summary = {}) {
        if (
            !summary ||
            typeof summary !== "object" ||
            !Array.isArray(summary.positions)
        ) {
            throw new Error(
                "Invalid dashboard positions response."
            );
        }

        const positions = summary.positions;

        state.positions = positions;

        if (elements.totalStaked) {
            elements.totalStaked.textContent =
                typeof summary.totalStakedFormatted === "string"
                    ? summary.totalStakedFormatted
                    : formatJJS(summary.totalStaked ?? 0n);
        }

        if (elements.activePositions) {
            elements.activePositions.textContent =
                String(getActivePositionCount(positions));
        }

        if (elements.pendingRewards) {
            elements.pendingRewards.textContent =
                typeof summary.totalRewardsFormatted === "string"
                    ? summary.totalRewardsFormatted
                    : formatJJS(summary.totalRewards ?? 0n);
        }

        if (typeof renderPositions === "function") {
            renderPositions(positions);
        }
    }

    function removeScanListener() {
        if (
            activeScanListener &&
            typeof window !== "undefined"
        ) {
            window.removeEventListener(
                "josjis:staking-position-scan",
                activeScanListener
            );
        }

        activeScanListener = null;
    }

    function formatScanProgress(detail = {}) {
        const stage = detail.stage || "position-ids";

        if (detail.status === "failed") {
            return detail.message ||
                "Unable to load staking positions.";
        }

        if (detail.status === "completed") {
            if (stage === "cache") {
                return "Staking positions loaded from cache.";
            }

            return `Staking positions loaded: ${detail.positionCount ?? 0} position(s).`;
        }

        if (stage === "initialization") {
            return "Checking configured network...";
        }

        if (stage === "event-scan") {
            const percentage = Number.isFinite(detail.percentage)
                ? Math.max(0, Math.min(100, detail.percentage))
                : 0;

            const currentBlock = Number(detail.currentBlock);
            const latestBlock = Number(detail.latestBlock);

            if (
                Number.isSafeInteger(currentBlock) &&
                Number.isSafeInteger(latestBlock)
            ) {
                return (
                    `Scanning staking history: ${percentage}% ` +
                    `(${currentBlock.toLocaleString()} / ${latestBlock.toLocaleString()})`
                );
            }

            return "Scanning staking transaction history...";
        }

        if (stage === "position-ids") {
            return "Finding your staking positions...";
        }

        if (stage === "position-details") {
            const completed = Number(detail.completed) || 0;
            const total = Number(detail.total) || 0;
            const percentage = Number.isFinite(detail.percentage)
                ? detail.percentage
                : 0;

            return (
                `Loading position details: ${percentage}% ` +
                `(${completed}/${total})`
            );
        }

        return detail.message ||
            "Loading staking positions...";
    }

    function handleScanProgress(
        event,
        requestSequence,
        walletAddress
    ) {
        if (
            !isCurrentDashboardRequest(
                requestSequence,
                walletAddress
            )
        ) {
            return;
        }

        const detail = event?.detail || {};

        if (
            detail.walletAddress &&
            detail.walletAddress.toLowerCase() !==
                walletAddress.toLowerCase()
        ) {
            return;
        }

        const message = formatScanProgress(detail);

        if (detail.status === "failed") {
            console.error(
                "[Staking] Position scan failed:",
                detail.message
            );

            setMessage(
                elements.stakingMessage,
                message,
                "error"
            );

            return;
        }

        if (detail.status === "completed") {
            setMessage(
                elements.stakingMessage,
                message,
                "success"
            );

            return;
        }

        setMessage(
            elements.stakingMessage,
            message,
            "info"
        );
    }

    function attachScanListener(
        requestSequence,
        walletAddress
    ) {
        removeScanListener();

        if (
            typeof window === "undefined" ||
            typeof window.addEventListener !== "function"
        ) {
            return;
        }

        activeScanListener = event => {
            handleScanProgress(
                event,
                requestSequence,
                walletAddress
            );
        };

        window.addEventListener(
            "josjis:staking-position-scan",
            activeScanListener
        );
    }

    async function refreshDashboardOverview(
        walletAddress,
        requestSequence
    ) {
        try {
            const overview = await loadDashboardOverview(
                walletAddress
            );

            if (
                !isCurrentDashboardRequest(
                    requestSequence,
                    walletAddress
                )
            ) {
                return;
            }

            updateDashboardOverview(overview);

            if (overview.balanceError) {
                console.error(
                    "[Staking] Balance unavailable:",
                    overview.balanceError
                );
            }

            if (overview.stakingStatusError) {
                console.error(
                    "[Staking] Global staking status unavailable:",
                    overview.stakingStatusError
                );
            }

        } catch (error) {
            console.error(
                "[Staking] Dashboard overview error:",
                error
            );

            if (
                isCurrentDashboardRequest(
                    requestSequence,
                    walletAddress
                )
            ) {
                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );
            }
        }
    }

    async function refreshDashboardPositions(
        walletAddress,
        requestSequence
    ) {
        attachScanListener(
            requestSequence,
            walletAddress
        );

        try {
            const summary = await loadDashboardPositions(
                walletAddress
            );

            if (
                !isCurrentDashboardRequest(
                    requestSequence,
                    walletAddress
                )
            ) {
                return;
            }

            updateDashboardPositions(summary);

            setMessage(
                elements.stakingMessage,
                `Staking positions loaded: ${summary.totalPositions} position(s).`,
                "success"
            );

        } catch (error) {
            console.error(
                "[Staking] Dashboard positions error:",
                error
            );

            if (
                isCurrentDashboardRequest(
                    requestSequence,
                    walletAddress
                )
            ) {
                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            removeScanListener();
        }
    }

    async function executeDashboardRefresh(
        walletAddress,
        requestSequence
    ) {
        if (!state.contractReady) {
            if (typeof initializeContracts !== "function") {
                throw new Error(
                    "Contract controller is unavailable."
                );
            }

            const valid = await initializeContracts();

            if (
                !isCurrentDashboardRequest(
                    requestSequence,
                    walletAddress
                )
            ) {
                return;
            }

            if (!valid) {
                return;
            }
        }

        if (
            !isCurrentDashboardRequest(
                requestSequence,
                walletAddress
            )
        ) {
            return;
        }

        if (typeof updateDurationInfo === "function") {
            try {
                await updateDurationInfo();
            } catch (error) {
                console.error(
                    "[Staking] Duration information update failed:",
                    error
                );
            }
        }

        if (
            !isCurrentDashboardRequest(
                requestSequence,
                walletAddress
            )
        ) {
            return;
        }

        await Promise.all([
            refreshDashboardOverview(
                walletAddress,
                requestSequence
            ),

            refreshDashboardPositions(
                walletAddress,
                requestSequence
            )
        ]);
    }

    function refreshAll() {
        if (!state.connected || !state.walletAddress) {
            return Promise.resolve();
        }

        control.dashboardRefreshPending = true;

        if (control.dashboardRefreshTask) {
            return control.dashboardRefreshTask;
        }

        control.dashboardRefreshTask = (async () => {
            while (
                control.dashboardRefreshPending &&
                state.connected &&
                state.walletAddress
            ) {
                control.dashboardRefreshPending = false;

                const walletAddress = state.walletAddress;

                const requestSequence =
                    ++control.dashboardRefreshSequence;

                state.refreshing = true;
                state.positionsLoading = true;

                updateActionButtons();

                if (typeof renderPositions === "function") {
                    renderPositions(state.positions);
                }

                try {
                    await executeDashboardRefresh(
                        walletAddress,
                        requestSequence
                    );

                } catch (error) {
                    console.error(
                        "[Staking] Dashboard refresh error:",
                        error
                    );

                    if (
                        isCurrentDashboardRequest(
                            requestSequence,
                            walletAddress
                        )
                    ) {
                        setMessage(
                            elements.stakingMessage,
                            getErrorMessage(error),
                            "error"
                        );
                    }

                } finally {
                    removeScanListener();

                    if (
                        isCurrentDashboardRequest(
                            requestSequence,
                            walletAddress
                        )
                    ) {
                        state.refreshing = false;
                        state.positionsLoading = false;

                        updateActionButtons();

                        if (
                            state.positions.length === 0 &&
                            typeof renderPositions === "function"
                        ) {
                            renderPositions([]);
                        }
                    }
                }
            }
        })().finally(() => {
            control.dashboardRefreshTask = null;

            if (
                control.dashboardRefreshPending &&
                state.connected &&
                state.walletAddress
            ) {
                void refreshAll();
            }
        });

        return control.dashboardRefreshTask;
    }

    function startDashboardRefresh() {
        void refreshAll();
    }

    function clearDashboardUI() {
        control.dashboardRefreshSequence++;
        control.dashboardRefreshPending = false;

        removeScanListener();

        state.positions = [];
        state.refreshing = false;
        state.positionsLoading = false;

        clearDashboard({
            totalStaked: elements.totalStaked,
            balance: elements.availableBalance,
            availableRewards: elements.pendingRewards,
            totalPositions: elements.activePositions
        });

        if (typeof renderPositions === "function") {
            renderPositions([]);
        }

        updateActionButtons();
    }

    return {
        isActiveWallet,
        isCurrentDashboardRequest,
        updateDashboardOverview,
        updateDashboardPositions,
        refreshDashboardOverview,
        refreshDashboardPositions,
        executeDashboardRefresh,
        refreshAll,
        startDashboardRefresh,
        clearDashboardUI
    };
}
