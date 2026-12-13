
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING MAIN CONTROLLER
 * FILE: member/staking/staking.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Controls the JosJis staking application interface.
 *
 * RESPONSIBILITIES:
 * 1. Synchronize AppKit wallet sessions.
 * 2. Retrieve transaction signers through Core Transaction Manager.
 * 3. Initialize and validate staking contracts.
 * 4. Load dashboard overview independently from position history.
 * 5. Display all staking positions.
 * 6. Handle staking approval and transactions.
 * 7. Handle principal withdrawals and reward claims.
 * 8. Refresh dashboard information automatically.
 * 9. Update staking countdowns.
 *
 * ARCHITECTURE:
 * - AppKit: Wallet connection.
 * - Core Transaction Manager: Transaction signing.
 * - Core RPC Manager: Blockchain read operations.
 * - Staking modules: Contract reads and staking operations.
 *
 * IMPORTANT:
 * This controller does not create its own RPC provider.
 * ============================================================
 */

// ============================================================
// IMPORT APPKIT
// ============================================================

import {
    modal
} from "../../web3/web3-config.js";

// ============================================================
// IMPORT CONFIGURATION
// ============================================================

import {
    CONFIG
} from "./modules/config.js";

// ============================================================
// IMPORT HELPERS
// ============================================================

import {
    formatJJS,
    formatCountdown,
    parseJJS,
    getErrorMessage,
    shortenAddress
} from "./modules/helpers.js";

// ============================================================
// IMPORT CONTRACT READS
// ============================================================

import {
    validateStakingContract,
    getDurationConfig,
    getJJSBalance
} from "./modules/contracts.js";

// ============================================================
// IMPORT CORE TRANSACTION MANAGER
// ============================================================

import {
    clearWalletSession,
    getWalletSigner
} from "../../assets/js/core/transaction-manager.js";

// ============================================================
// IMPORT STAKING ACTIONS
// ============================================================

import {
    approveJJS,
    stakeJJS,
    withdrawPrincipal,
    claimReward
} from "./modules/staking-actions.js";

// ============================================================
// IMPORT DASHBOARD MODULE
// ============================================================

import {
    loadDashboardOverview,
    loadDashboardPositions,
    clearDashboard
} from "./modules/dashboard.js";

// ============================================================
// 1. DOM ELEMENTS
// ============================================================

const $ = (id) => document.getElementById(id);

const elements = {
    walletStatus: $("walletStatus"),
    walletAddress: $("walletAddress"),
    connectBtn: $("connectBtn"),
    copyBtn: $("copyBtn"),
    explorerLink: $("explorerLink"),
    stakingMessage: $("stakingMessage"),
    refreshBtn: $("refreshBtn"),

    totalStaked: $("totalStaked"),
    availableBalance: $("availableBalance"),
    activePositions: $("activePositions"),
    pendingRewards: $("pendingRewards"),

    stakeAmount: $("stakeAmount"),
    maxBtn: $("maxBtn"),
    stakeDuration: $("stakeDuration"),
    selectedRewardRate: $("selectedRewardRate"),
    estimatedReward: $("estimatedReward"),
    stakeBtn: $("stakeBtn"),
    stakeMessage: $("stakeMessage"),

    positionsContainer: $("positionsContainer")
};

// ============================================================
// 2. APPLICATION STATE
// ============================================================

const state = {
    walletAddress: null,
    walletProvider: null,

    connected: false,
    providerReady: false,

    chainId: null,

    contractReady: false,
    stakingPaused: false,

    refreshing: false,
    positionsLoading: false,
    busy: false,

    durationRewardBps: 0n,
    positions: []
};

let refreshInterval = null;
let countdownInterval = null;

// Wallet synchronization controls.
let walletSyncSequence = 0;
let walletSyncTask = null;
let walletSyncPending = false;
let walletConnectTask = null;

// Dashboard request controls.
let dashboardRefreshSequence = 0;

let overviewTask = null;
let overviewTaskWallet = null;

let positionsTask = null;
let positionsTaskWallet = null;

let appKitListenersInitialized = false;

// ============================================================
// 3. UI HELPERS
// ============================================================

/**
 * Updates a message element.
 *
 * @param {HTMLElement} element - Target element.
 * @param {string} message - Message text.
 * @param {string} type - Message type.
 */
function setMessage(element, message, type = "") {
    if (!element) return;

    element.textContent = message;
    element.dataset.type = type;
}

/**
 * Updates a button loading state.
 *
 * @param {HTMLElement} button - Target button.
 * @param {boolean} loading - Loading state.
 * @param {string} originalText - Original button text.
 */
function setButtonLoading(button, loading, originalText) {
    if (!button) return;

    button.disabled = loading;

    button.textContent = loading
        ? "Please wait..."
        : originalText;
}

// ============================================================
// 4. UPDATE ACTION BUTTONS
// ============================================================

/**
 * Updates transaction and refresh button availability.
 */
function updateActionButtons() {
    const transactionReady =
        state.connected &&
        state.providerReady &&
        state.chainId === CONFIG.chainId &&
        state.contractReady &&
        !state.stakingPaused;

    const controlsEnabled =
        transactionReady &&
        !state.busy &&
        !state.refreshing;

    if (elements.stakeAmount) {
        elements.stakeAmount.disabled =
            !controlsEnabled;
    }

    if (elements.maxBtn) {
        elements.maxBtn.disabled =
            !controlsEnabled;
    }

    if (elements.stakeDuration) {
        elements.stakeDuration.disabled =
            !controlsEnabled;
    }

    if (elements.stakeBtn) {
        elements.stakeBtn.disabled =
            !controlsEnabled;

        if (!state.busy) {
            if (!state.connected) {
                elements.stakeBtn.textContent =
                    "Connect Wallet to Stake";

            } else if (state.chainId !== CONFIG.chainId) {
                elements.stakeBtn.textContent =
                    "Switch to Polygon to Stake";

            } else if (!state.providerReady) {
                elements.stakeBtn.textContent =
                    "Checking Transaction Signer...";

            } else if (!state.contractReady) {
                elements.stakeBtn.textContent =
                    "Staking Contract Unavailable";

            } else if (state.stakingPaused) {
                elements.stakeBtn.textContent =
                    "Staking Paused";

            } else {
                elements.stakeBtn.textContent =
                    "Approve & Stake JJS";
            }
        }
    }

    if (elements.refreshBtn) {
        elements.refreshBtn.disabled =
            !state.connected ||
            state.refreshing ||
            state.positionsLoading ||
            state.busy;
    }

    if (elements.positionsContainer) {
        elements.positionsContainer
            .querySelectorAll("button[data-action]")
            .forEach(button => {
                button.disabled =
                    !state.connected ||
                    !state.providerReady ||
                    state.chainId !== CONFIG.chainId ||
                    state.busy ||
                    state.refreshing;
            });
    }
}

// ============================================================
// 5. WALLET UI
// ============================================================

/**
 * Updates the connected wallet interface.
 *
 * @param {boolean} connected - Wallet connection state.
 * @param {string|null} address - Wallet address.
 */
function setWalletUI(connected, address = null) {
    state.connected = connected;
    state.walletAddress = address;

    if (elements.walletStatus) {
        elements.walletStatus.textContent =
            connected ? "Connected" : "Disconnected";
    }

    if (elements.walletAddress) {
        elements.walletAddress.textContent =
            connected
                ? shortenAddress(address)
                : "Not connected";
    }

    if (elements.connectBtn) {
        elements.connectBtn.textContent =
            connected ? "Connected" : "Connect Wallet";
    }

    if (elements.copyBtn) {
        elements.copyBtn.disabled = !connected;
    }

    if (elements.explorerLink) {
        if (connected && address) {
            elements.explorerLink.href =
                `https://polygonscan.com/address/${address}`;

            elements.explorerLink.hidden = false;
        } else {
            elements.explorerLink.removeAttribute("href");
            elements.explorerLink.hidden = true;
        }
    }

    updateActionButtons();
}

/**
 * Clears wallet-related application state.
 */
function clearWalletUI() {
    walletSyncSequence++;
    dashboardRefreshSequence++;

    state.walletAddress = null;
    state.walletProvider = null;

    state.connected = false;
    state.providerReady = false;

    state.chainId = null;

    state.refreshing = false;
    state.positionsLoading = false;

    state.positions = [];

    overviewTask = null;
    overviewTaskWallet = null;

    positionsTask = null;
    positionsTaskWallet = null;

    clearWalletSession();

    setWalletUI(false);

    clearDashboard({
        totalStaked: elements.totalStaked,
        balance: elements.availableBalance,
        userTotalStaked: elements.totalStaked,
        availableRewards: elements.pendingRewards,
        totalPositions: elements.activePositions
    });

    renderPositions([]);

    setMessage(
        elements.stakingMessage,
        "Connect your wallet to continue."
    );

    setMessage(elements.stakeMessage, "");

    updateStakeEstimate();
    updateActionButtons();
}

// ============================================================
// 6. APPKIT WALLET SYNCHRONIZATION
// ============================================================

/**
 * Performs one wallet synchronization operation.
 *
 * @returns {Promise<void>}
 */
async function performWalletSync() {
    const sequence = ++walletSyncSequence;

    try {
        if (
            !modal ||
            typeof modal.getAddress !== "function" ||
            typeof modal.getChainId !== "function"
        ) {
            throw new Error(
                "AppKit account information is unavailable."
            );
        }

        const address = modal.getAddress();
        const chainId = modal.getChainId();

        if (!address) {
            clearWalletUI();
            return;
        }

        const normalizedChainId = Number(chainId);

        const previousAddress = state.walletAddress;

        const accountChanged =
            previousAddress &&
            previousAddress.toLowerCase() !==
            address.toLowerCase();

        if (accountChanged) {
            dashboardRefreshSequence++;

            overviewTask = null;
            overviewTaskWallet = null;

            positionsTask = null;
            positionsTaskWallet = null;

            state.positions = [];
            state.positionsLoading = false;

            renderPositions([]);
        }

        const sameWallet =
            previousAddress &&
            previousAddress.toLowerCase() ===
            address.toLowerCase();

        // Avoid requesting the signer again when the
        // current wallet session is already ready.
        if (
            sameWallet &&
            state.providerReady &&
            state.walletProvider &&
            state.chainId === normalizedChainId
        ) {
            startDashboardRefresh();
            return;
        }

        state.connected = true;
        state.walletAddress = address;
        state.chainId = normalizedChainId;

        state.providerReady = false;
        state.walletProvider = null;

        setWalletUI(true, address);

        if (normalizedChainId !== CONFIG.chainId) {
            clearWalletSession();

            setMessage(
                elements.stakingMessage,
                "Please switch your wallet to Polygon Mainnet.",
                "warning"
            );

            updateActionButtons();

            startDashboardRefresh();

            return;
        }

        setMessage(
            elements.stakingMessage,
            "Checking transaction signer..."
        );

        const signer = await getWalletSigner();

        const signerAddress = await signer.getAddress();

        // Check whether AppKit still reports the same
        // account and network after signer initialization.
        const latestAddress = modal.getAddress();
        const latestChainId = Number(modal.getChainId());

        if (
            sequence !== walletSyncSequence
        ) {
            return;
        }

        if (
            !latestAddress ||
            latestAddress.toLowerCase() !== address.toLowerCase() ||
            latestChainId !== normalizedChainId
        ) {
            walletSyncPending = true;
            return;
        }

        if (
            signerAddress.toLowerCase() !==
            address.toLowerCase()
        ) {
            throw new Error(
                "Signer address does not match the connected wallet."
            );
        }

        state.walletProvider =
            signer.provider || signer;

        state.providerReady = true;

        setMessage(
            elements.stakingMessage,
            "Wallet connected. Transaction signer ready.",
            "success"
        );

        updateActionButtons();

        startDashboardRefresh();

    } catch (error) {
        console.error(
            "AppKit wallet synchronization error:",
            error
        );

        if (sequence !== walletSyncSequence) {
            return;
        }

        state.walletProvider = null;
        state.providerReady = false;

        clearWalletSession();

        updateActionButtons();

        setMessage(
            elements.stakingMessage,
            getErrorMessage(error),
            "error"
        );

        startDashboardRefresh();
    }
}

/**
 * Serializes wallet synchronization requests.
 *
 * Multiple AppKit events are combined into one
 * synchronization queue instead of running concurrently.
 *
 * @returns {Promise<void>}
 */
function syncAppKitWallet() {
    walletSyncPending = true;

    if (walletSyncTask) {
        return walletSyncTask;
    }

    walletSyncTask = (async () => {
        while (walletSyncPending) {
            walletSyncPending = false;

            await performWalletSync();
        }
    })().finally(() => {
        walletSyncTask = null;

        // Process an event that arrived while the
        // previous synchronization task was finishing.
        if (walletSyncPending) {
            void syncAppKitWallet();
        }
    });

    return walletSyncTask;
}

// ============================================================
// 7. APPKIT LISTENERS
// ============================================================

/**
 * Registers AppKit wallet listeners.
 *
 * Account and network events use the same serialized
 * synchronization queue.
 *
 * State subscription is used only as a fallback.
 */
function setupAppKitListeners() {
    if (appKitListenersInitialized) return;

    appKitListenersInitialized = true;

    let hasDedicatedListeners = false;

    if (typeof modal.subscribeAccount === "function") {
        modal.subscribeAccount(() => {
            void syncAppKitWallet();
        });

        hasDedicatedListeners = true;
    }

    if (typeof modal.subscribeNetwork === "function") {
        modal.subscribeNetwork(() => {
            void syncAppKitWallet();
        });

        hasDedicatedListeners = true;
    }

    // Use the general state listener only when
    // dedicated account and network listeners are absent.
    if (
        !hasDedicatedListeners &&
        typeof modal.subscribeState === "function"
    ) {
        modal.subscribeState(() => {
            void syncAppKitWallet();
        });
    }
}

// ============================================================
// 8. WALLET CONNECTION
// ============================================================

/**
 * Opens the AppKit wallet connection modal.
 *
 * Prevents repeated connection requests while one
 * connection operation is still running.
 *
 * @returns {Promise<void>}
 */
function connectWallet() {
    if (walletConnectTask) {
        return walletConnectTask;
    }

    walletConnectTask = (async () => {
        try {
            if (!modal || typeof modal.open !== "function") {
                throw new Error(
                    "Wallet connection modal is unavailable."
                );
            }

            setMessage(
                elements.stakingMessage,
                "Opening wallet connection..."
            );

            await modal.open();

            await syncAppKitWallet();

        } catch (error) {
            console.error(
                "Wallet connection error:",
                error
            );

            setMessage(
                elements.stakingMessage,
                getErrorMessage(error),
                "error"
            );

        } finally {
            walletConnectTask = null;
        }
    })();

    return walletConnectTask;
}

// ============================================================
// 9. CONTRACT INITIALIZATION
// ============================================================

/**
 * Validates the deployed staking contract.
 *
 * @returns {Promise<boolean>} Validation result.
 */
async function initializeContracts() {
    if (state.contractReady) {
        return true;
    }

    try {
        const result = await validateStakingContract();

        if (!result.valid) {
            throw new Error(result.error);
        }

        state.contractReady = true;
        state.stakingPaused = result.paused;

        if (result.paused) {
            setMessage(
                elements.stakingMessage,
                "Staking is currently paused.",
                "warning"
            );
        } else {
            setMessage(
                elements.stakingMessage,
                "Staking contract connected.",
                "success"
            );
        }

        updateActionButtons();

        return true;

    } catch (error) {
        console.error(
            "Contract initialization error:",
            error
        );

        state.contractReady = false;

        updateActionButtons();

        setMessage(
            elements.stakingMessage,
            getErrorMessage(error),
            "error"
        );

        return false;
    }
}

// ============================================================
// 10. DURATION CONFIGURATION
// ============================================================

/**
 * Updates the selected staking duration reward information.
 */
async function updateDurationInfo() {
    if (!elements.stakeDuration) return;

    const duration = elements.stakeDuration.value;

    if (!duration || !state.contractReady) {
        state.durationRewardBps = 0n;
        updateStakeEstimate();
        return;
    }

    try {
        const config = await getDurationConfig(duration);

        if (!config.enabled) {
            state.durationRewardBps = 0n;

            if (elements.selectedRewardRate) {
                elements.selectedRewardRate.textContent = "0%";
            }

            setMessage(
                elements.stakeMessage,
                "This staking duration is unavailable.",
                "warning"
            );

            updateStakeEstimate();
            return;
        }

        state.durationRewardBps =
            BigInt(config.rewardBps);

        if (elements.selectedRewardRate) {
            const rate =
                Number(config.rewardBps) / 100;

            elements.selectedRewardRate.textContent =
                `${rate.toFixed(2)}%`;
        }

        setMessage(elements.stakeMessage, "");

        updateStakeEstimate();

    } catch (error) {
        console.error(
            "Duration configuration error:",
            error
        );

        state.durationRewardBps = 0n;

        setMessage(
            elements.stakeMessage,
            getErrorMessage(error),
            "error"
        );

        updateStakeEstimate();
    }
}

// ============================================================
// 11. STAKE REWARD ESTIMATE
// ============================================================

/**
 * Calculates the estimated staking reward.
 */
function updateStakeEstimate() {
    if (!elements.estimatedReward) return;

    try {
        const amount =
            elements.stakeAmount?.value || "0";

        const parsedAmount = parseJJS(amount);

        const reward =
            parsedAmount *
            state.durationRewardBps /
            10000n;

        elements.estimatedReward.textContent =
            formatJJS(reward);

    } catch {
        elements.estimatedReward.textContent = "0";
    }
}

// ============================================================
// 12. DASHBOARD OVERVIEW UPDATE
// ============================================================

/**
 * Updates primary dashboard values independently from positions.
 *
 * @param {object} data - Dashboard overview data.
 */
function updateDashboardOverview(data) {
    if (data.balanceLoaded && elements.availableBalance) {
        elements.availableBalance.textContent =
            data.balanceFormatted;
    }

    if (data.stakingStatusLoaded) {
        state.stakingPaused = data.stakingPaused;
    }

    if (
        elements.totalStaked &&
        data.userTotalStakedFormatted !== undefined
    ) {
        elements.totalStaked.textContent =
            data.userTotalStakedFormatted;
    }

    updateActionButtons();
}

// ============================================================
// 13. DASHBOARD POSITION UPDATE
// ============================================================

/**
 * Updates position-related dashboard values.
 *
 * @param {object} summary - Position summary.
 */
function updateDashboardPositions(summary) {
    state.positions = summary.positions || [];

    if (elements.totalStaked) {
        elements.totalStaked.textContent =
            summary.totalStakedFormatted;
    }

    if (elements.activePositions) {
        elements.activePositions.textContent =
            String(summary.totalPositions);
    }

    if (elements.pendingRewards) {
        elements.pendingRewards.textContent =
            summary.totalRewardsFormatted;
    }

    renderPositions(state.positions);
}

// ============================================================
// 14. DASHBOARD OVERVIEW REFRESH
// ============================================================

/**
 * Loads dashboard overview without waiting for position history.
 *
 * @param {string} walletAddress - Active wallet address.
 * @param {number} requestSequence - Dashboard request sequence.
 */
async function refreshDashboardOverview(
    walletAddress,
    requestSequence
) {
    if (
        overviewTask &&
        overviewTaskWallet === walletAddress
    ) {
        return overviewTask;
    }

    overviewTaskWallet = walletAddress;

    const task = (async () => {
        state.refreshing = true;

        updateActionButtons();

        try {
            const overview = await loadDashboardOverview(
                walletAddress
            );

            if (
                requestSequence !== dashboardRefreshSequence ||
                walletAddress !== state.walletAddress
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
                "Dashboard overview error:",
                error
            );

            if (
                requestSequence === dashboardRefreshSequence &&
                walletAddress === state.walletAddress
            ) {
                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            if (
                requestSequence === dashboardRefreshSequence &&
                walletAddress === state.walletAddress
            ) {
                state.refreshing = false;
                updateActionButtons();
            }

            if (overviewTask === task) {
                overviewTask = null;
                overviewTaskWallet = null;
            }
        }
    })();

    overviewTask = task;

    return task;
}

// ============================================================
// 15. DASHBOARD POSITION REFRESH
// ============================================================

/**
 * Loads position history independently in the background.
 *
 * @param {string} walletAddress - Active wallet address.
 * @param {number} requestSequence - Dashboard request sequence.
 */
async function refreshDashboardPositions(
    walletAddress,
    requestSequence
) {
    if (
        positionsTask &&
        positionsTaskWallet === walletAddress
    ) {
        return positionsTask;
    }

    positionsTaskWallet = walletAddress;

    const task = (async () => {
        state.positionsLoading = true;

        renderPositions(state.positions);

        updateActionButtons();

        try {
            const summary = await loadDashboardPositions(
                walletAddress
            );

            if (
                requestSequence !== dashboardRefreshSequence ||
                walletAddress !== state.walletAddress
            ) {
                return;
            }

            updateDashboardPositions(summary);

        } catch (error) {
            console.error(
                "Dashboard positions error:",
                error
            );

            if (
                requestSequence === dashboardRefreshSequence &&
                walletAddress === state.walletAddress
            ) {
                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );
            }

        } finally {
            if (
                requestSequence === dashboardRefreshSequence &&
                walletAddress === state.walletAddress
            ) {
                state.positionsLoading = false;

                updateActionButtons();

                if (state.positions.length === 0) {
                    renderPositions([]);
                }
            }

            if (positionsTask === task) {
                positionsTask = null;
                positionsTaskWallet = null;
            }
        }
    })();

    positionsTask = task;

    return task;
}

// ============================================================
// 16. DASHBOARD REFRESH
// ============================================================

/**
 * Starts dashboard overview and position history independently.
 *
 * @returns {Promise<void>} Overview refresh operation.
 */
function refreshAll() {
    if (!state.connected || !state.walletAddress) {
        return Promise.resolve();
    }

    const walletAddress = state.walletAddress;

    if (
        overviewTask &&
        overviewTaskWallet === walletAddress
    ) {
        return overviewTask;
    }

    const requestSequence =
        ++dashboardRefreshSequence;

    const task = (async () => {
        try {
            if (!state.contractReady) {
                const valid = await initializeContracts();

                if (
                    requestSequence !== dashboardRefreshSequence ||
                    walletAddress !== state.walletAddress
                ) {
                    return;
                }

                if (!valid) {
                    return;
                }
            }

            if (
                requestSequence !== dashboardRefreshSequence ||
                walletAddress !== state.walletAddress
            ) {
                return;
            }

            await updateDurationInfo();

            if (
                requestSequence !== dashboardRefreshSequence ||
                walletAddress !== state.walletAddress
            ) {
                return;
            }

            await refreshDashboardOverview(
                walletAddress,
                requestSequence
            );

            if (
                requestSequence !== dashboardRefreshSequence ||
                walletAddress !== state.walletAddress
            ) {
                return;
            }

            void refreshDashboardPositions(
                walletAddress,
                requestSequence
            );

        } catch (error) {
            console.error(
                "Dashboard refresh error:",
                error
            );

            if (
                requestSequence === dashboardRefreshSequence &&
                walletAddress === state.walletAddress
            ) {
                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );
            }
        }
    })();

    return task;
}

/**
 * Starts dashboard refresh without blocking wallet synchronization.
 */
function startDashboardRefresh() {
    void refreshAll();
}

// ============================================================
// 17. RENDER POSITIONS
// ============================================================

/**
 * Creates a position card.
 *
 * @param {object} position - Formatted staking position.
 * @returns {HTMLElement} Position card.
 */
function createPositionElement(position) {
    const card = document.createElement("div");

    card.className = "position-card";

    const title = document.createElement("h3");
    title.textContent = `Position #${position.id}`;

    const amount = document.createElement("p");
    amount.textContent =
        `Staked: ${position.amountFormatted} JJS`;

    const reward = document.createElement("p");
    reward.textContent =
        `Reward: ${position.rewardFormatted} JJS`;

    const unlock = document.createElement("p");
    unlock.textContent =
        `Unlock: ${position.unlockDate}`;

    const countdown = document.createElement("p");
    countdown.className = "position-countdown";
    countdown.dataset.unlockTime =
        position.unlockTime.toString();

    countdown.textContent = position.countdown;

    const status = document.createElement("p");

    status.textContent =
        position.principalWithdrawn
            ? "Principal withdrawn"
            : position.unlocked
                ? "Ready to withdraw"
                : "Locked";

    const rewardStatus = document.createElement("p");

    rewardStatus.textContent =
        position.rewardClaimed
            ? "Reward claimed"
            : position.reward > 0n
                ? "Reward available"
                : "No reward";

    const actions = document.createElement("div");
    actions.className = "position-actions";

    if (position.canWithdraw) {
        const withdrawButton =
            document.createElement("button");

        withdrawButton.type = "button";
        withdrawButton.textContent = "Withdraw Principal";
        withdrawButton.dataset.action = "withdraw";
        withdrawButton.dataset.positionId = position.id;

        withdrawButton.disabled =
            !state.providerReady ||
            state.chainId !== CONFIG.chainId ||
            state.refreshing ||
            state.busy;

        actions.appendChild(withdrawButton);
    }

    if (position.canClaim) {
        const claimButton =
            document.createElement("button");

        claimButton.type = "button";
        claimButton.textContent = "Claim Reward";
        claimButton.dataset.action = "claim";
        claimButton.dataset.positionId = position.id;

        claimButton.disabled =
            !state.providerReady ||
            state.chainId !== CONFIG.chainId ||
            state.refreshing ||
            state.busy;

        actions.appendChild(claimButton);
    }

    card.append(
        title,
        amount,
        reward,
        unlock,
        countdown,
        status,
        rewardStatus,
        actions
    );

    return card;
}

/**
 * Renders all staking positions.
 *
 * @param {object[]} positions - Position list.
 */
function renderPositions(positions) {
    if (!elements.positionsContainer) return;

    elements.positionsContainer.replaceChildren();

    if (!positions || positions.length === 0) {
        const empty = document.createElement("p");

        empty.textContent = state.connected
            ? state.positionsLoading
                ? "Loading staking positions..."
                : "No staking positions found."
            : "Connect your wallet to view positions.";

        elements.positionsContainer.appendChild(empty);

        return;
    }

    for (const position of positions) {
        elements.positionsContainer.appendChild(
            createPositionElement(position)
        );
    }

    updateActionButtons();
}

// ============================================================
// 18. COUNTDOWN REFRESH
// ============================================================

/**
 * Updates all visible staking countdowns.
 */
function updateCountdowns() {
    if (!elements.positionsContainer) return;

    const countdownElements =
        elements.positionsContainer.querySelectorAll(
            "[data-unlock-time]"
        );

    for (const element of countdownElements) {
        element.textContent = formatCountdown(
            element.dataset.unlockTime
        );
    }
}

// ============================================================
// 19. TRANSACTION READINESS
// ============================================================

/**
 * Validates wallet and contract readiness before transactions.
 *
 * @returns {Promise<void>}
 * @throws {Error} If transaction requirements are not satisfied.
 */
async function requireTransactionReady() {
    if (!state.connected || !state.walletAddress) {
        throw new Error(
            "Connect your wallet first."
        );
    }

    if (
        !state.providerReady ||
        !state.walletProvider
    ) {
        throw new Error(
            "Transaction signer is unavailable. Reconnect your wallet."
        );
    }

    if (state.chainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
        );
    }

    if (!state.contractReady) {
        throw new Error(
            "Staking contract is not ready."
        );
    }

    if (state.stakingPaused) {
        throw new Error(
            "Staking is currently paused."
        );
    }

    const signer = await getWalletSigner();

    const signerAddress = await signer.getAddress();

    if (
        signerAddress.toLowerCase() !==
        state.walletAddress.toLowerCase()
    ) {
        throw new Error(
            "Wallet signer does not match the connected account."
        );
    }
}

// ============================================================
// 20. APPROVE AND STAKE
// ============================================================

/**
 * Handles JJS approval and staking transactions.
 *
 * The transaction lock is activated before any asynchronous
 * readiness checks to prevent repeated user submissions.
 */
async function handleStake() {
    if (state.busy) return;

    state.busy = true;

    const originalText =
        elements.stakeBtn?.textContent ||
        "Approve & Stake JJS";

    setButtonLoading(
        elements.stakeBtn,
        true,
        originalText
    );

    updateActionButtons();

    try {
        await requireTransactionReady();

        const amount =
            elements.stakeAmount?.value?.trim();

        const duration =
            elements.stakeDuration?.value;

        if (!amount || !duration) {
            throw new Error(
                "Enter an amount and select a duration."
            );
        }

        const parsedAmount = parseJJS(amount);

        if (parsedAmount <= 0n) {
            throw new Error(
                "Amount must be greater than zero."
            );
        }

        setMessage(
            elements.stakeMessage,
            "Checking JJS allowance..."
        );

        const approval = await approveJJS(amount);

        if (!approval.approved) {
            throw new Error(
                "JJS approval was not completed."
            );
        }

        if (!approval.alreadyApproved) {
            setMessage(
                elements.stakeMessage,
                "Approval confirmed. Preparing staking transaction...",
                "success"
            );
        }

        setMessage(
            elements.stakeMessage,
            "Please confirm the staking transaction in your wallet."
        );

        const result = await stakeJJS(
            amount,
            duration
        );

        setMessage(
            elements.stakeMessage,
            result.positionId !== null
                ? `Staking successful. Position #${result.positionId.toString()}`
                : "Staking successful.",
            "success"
        );

        if (elements.stakeAmount) {
            elements.stakeAmount.value = "";
        }

        updateStakeEstimate();

        await refreshAll();

    } catch (error) {
        console.error(
            "Approve and stake error:",
            error
        );

        setMessage(
            elements.stakeMessage,
            getErrorMessage(error),
            "error"
        );

    } finally {
        state.busy = false;

        if (elements.stakeBtn) {
            elements.stakeBtn.textContent =
                "Approve & Stake JJS";
        }

        updateActionButtons();
    }
}

// ============================================================
// 21. POSITION ACTIONS
// ============================================================

/**
 * Handles principal withdrawal and reward claim transactions.
 *
 * @param {string} action - Position action.
 * @param {string} positionId - Position ID.
 * @param {HTMLElement} button - Triggering button.
 */
async function handlePositionAction(
    action,
    positionId,
    button
) {
    if (state.busy) return;

    state.busy = true;

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent = "Please wait...";

    updateActionButtons();

    try {
        await requireTransactionReady();

        if (action === "withdraw") {
            setMessage(
                elements.stakingMessage,
                `Withdrawing principal from position #${positionId}...`
            );

            await withdrawPrincipal(positionId);

            setMessage(
                elements.stakingMessage,
                "Principal withdrawal successful.",
                "success"
            );

        } else if (action === "claim") {
            setMessage(
                elements.stakingMessage,
                `Claiming reward from position #${positionId}...`
            );

            await claimReward(positionId);

            setMessage(
                elements.stakingMessage,
                "Reward claim successful.",
                "success"
            );

        } else {
            throw new Error(
                "Unknown position action."
            );
        }

        await refreshAll();

    } catch (error) {
        console.error(
            "Position action error:",
            error
        );

        setMessage(
            elements.stakingMessage,
            getErrorMessage(error),
            "error"
        );

    } finally {
        state.busy = false;

        button.textContent = originalText;

        updateActionButtons();
    }
}

// ============================================================
// 22. MAX BUTTON
// ============================================================

/**
 * Sets the staking amount to the available JJS balance.
 */
async function handleMaxAmount() {
    if (!state.connected || !state.walletAddress) {
        setMessage(
            elements.stakeMessage,
            "Connect your wallet first.",
            "error"
        );
        return;
    }

    if (
        !state.providerReady ||
        !state.contractReady
    ) {
        setMessage(
            elements.stakeMessage,
            "Wallet or staking contract is not ready.",
            "error"
        );
        return;
    }

    try {
        const balance = await getJJSBalance(
            state.walletAddress
        );

        if (elements.stakeAmount) {
            elements.stakeAmount.value =
                formatJJS(balance, CONFIG.decimals);
        }

        updateStakeEstimate();

    } catch (error) {
        console.error(
            "Max balance error:",
            error
        );

        setMessage(
            elements.stakeMessage,
            getErrorMessage(error),
            "error"
        );
    }
}

// ============================================================
// 23. COPY WALLET ADDRESS
// ============================================================

/**
 * Copies the connected wallet address.
 */
async function handleCopyAddress() {
    if (!state.walletAddress) return;

    try {
        await navigator.clipboard.writeText(
            state.walletAddress
        );

        setMessage(
            elements.stakingMessage,
            "Wallet address copied.",
            "success"
        );

    } catch (error) {
        console.error(
            "Copy address error:",
            error
        );

        setMessage(
            elements.stakingMessage,
            "Unable to copy wallet address.",
            "error"
        );
    }
}

// ============================================================
// 24. EVENT LISTENERS
// ============================================================

/**
 * Registers staking interface event listeners.
 */
function setupEventListeners() {
    elements.connectBtn?.addEventListener(
        "click",
        connectWallet
    );

    elements.refreshBtn?.addEventListener(
        "click",
        refreshAll
    );

    elements.stakeBtn?.addEventListener(
        "click",
        handleStake
    );

    elements.maxBtn?.addEventListener(
        "click",
        handleMaxAmount
    );

    elements.copyBtn?.addEventListener(
        "click",
        handleCopyAddress
    );

    elements.stakeAmount?.addEventListener(
        "input",
        updateStakeEstimate
    );

    elements.stakeDuration?.addEventListener(
        "change",
        updateDurationInfo
    );

    elements.positionsContainer?.addEventListener(
        "click",
        async event => {
            const button = event.target.closest(
                "button[data-action][data-position-id]"
            );

            if (!button || button.disabled) return;

            await handlePositionAction(
                button.dataset.action,
                button.dataset.positionId,
                button
            );
        }
    );
}

// ============================================================
// 25. INITIALIZE APPLICATION
// ============================================================

/**
 * Initializes contracts, wallet listeners, and refresh timers.
 */
async function initialize() {
    console.log(
        "JosJis Staking initializing..."
    );

    updateActionButtons();

    setupEventListeners();

    // Register wallet listeners before asynchronous initialization.
    setupAppKitListeners();

    // Start automatic dashboard refresh.
    if (!refreshInterval) {
        refreshInterval = setInterval(
            () => {
                if (
                    state.connected &&
                    !state.refreshing &&
                    !state.positionsLoading &&
                    !state.busy
                ) {
                    void refreshAll();
                }
            },
            CONFIG.autoRefresh
        );
    }

    // Start position countdown updates.
    if (!countdownInterval) {
        countdownInterval = setInterval(
            updateCountdowns,
            1000
        );
    }

    // Validate the staking contract.
    await initializeContracts();

    if (state.contractReady) {
        void updateDurationInfo();
    }

    // Synchronize the initial wallet session.
    await syncAppKitWallet();

    console.log(
        "JosJis Staking initialized."
    );
}

// ============================================================
// 26. START APPLICATION
// ============================================================

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initialize,
        { once: true }
    );
} else {
    initialize();
}
