
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING MAIN CONTROLLER
 * FILE: staking.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Controls the JosJis staking application interface.
 *
 * RESPONSIBILITIES:
 * 1. Synchronize wallet sessions through the shared AppKit instance.
 * 2. Retrieve transaction signers through Core Transaction Manager.
 * 3. Initialize and validate staking contracts.
 * 4. Load dashboard overview independently from position history.
 * 5. Display staking positions and countdowns.
 * 6. Handle token approval and staking transactions.
 * 7. Handle principal withdrawals and reward claims.
 * 8. Refresh dashboard information automatically.
 *
 * ARCHITECTURE:
 * - AppKit: Shared wallet connection interface.
 * - Core Transaction Manager: Wallet provider and signer management.
 * - Core RPC Manager: Blockchain read operations.
 * - Staking modules: Staking contract reads and transactions.
 *
 * IMPORTANT:
 * - This controller does not initialize another AppKit instance.
 * - This controller does not create its own RPC provider.
 * - Wallet synchronization is serialized to prevent overlapping tasks.
 * - Transaction actions are protected against repeated submissions.
 * ============================================================
 */

// ============================================================
// 1. IMPORT SHARED APPKIT INSTANCE
// ============================================================

import {
    modal
} from "https://josjis.dev/web3/web3-config.js";

// ============================================================
// 2. IMPORT CENTRAL CONFIGURATION
// ============================================================

import {
    CONFIG
} from "./modules/config.js";

// ============================================================
// 3. IMPORT SHARED HELPERS
// ============================================================

import {
    formatJJS,
    formatCountdown,
    parseJJS,
    getErrorMessage,
    shortenAddress
} from "./modules/helpers.js";

// ============================================================
// 4. IMPORT STAKING CONTRACT READS
// ============================================================

import {
    validateStakingContract,
    getDurationConfig,
    getJJSBalance
} from "./modules/contracts.js";

// ============================================================
// 5. IMPORT OFFICIAL CORE TRANSACTION MANAGER
// ============================================================

import {
    clearWalletSession,
    getWalletSigner
} from "https://josjis.dev/assets/js/core/transaction-manager.js";

// ============================================================
// 6. IMPORT STAKING ACTIONS
// ============================================================

import {
    approveJJS,
    stakeJJS,
    withdrawPrincipal,
    claimReward
} from "./modules/staking-actions.js";

// ============================================================
// 7. IMPORT DASHBOARD MODULE
// ============================================================

import {
    loadDashboardOverview,
    loadDashboardPositions,
    clearDashboard
} from "./modules/dashboard.js";

// ============================================================
// 8. DOM ELEMENTS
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

    networkName: $("networkName"),
    networkChainId: $("networkChainId"),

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
// 9. APPLICATION STATE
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

// Prevent duplicate AppKit listener registration.
let appKitListenersInitialized = false;

// ============================================================
// 10. UI HELPERS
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
// 11. NETWORK INFORMATION
// ============================================================

/**
 * Updates the displayed network information.
 *
 * Uses the centralized network configuration.
 */
function updateNetworkInformation() {
    if (elements.networkName) {
        elements.networkName.textContent =
            CONFIG.networkName || "Polygon Mainnet";
    }

    if (elements.networkChainId) {
        elements.networkChainId.textContent =
            `Chain ID: ${CONFIG.chainId}`;
    }
}

// ============================================================
// 12. EXPLORER URL
// ============================================================

/**
 * Creates an address URL using centralized configuration.
 *
 * @param {string} address - Wallet address.
 * @returns {string} Explorer address URL.
 */
function getExplorerAddressUrl(address) {
    const explorer = CONFIG.explorer;

    if (!explorer || !address) {
        return "";
    }

    const baseUrl =
        explorer.addressUrl ||
        `${explorer.baseUrl}/address/`;

    return `${baseUrl}${address}`;
}

// ============================================================
// 13. UPDATE ACTION BUTTONS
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
// 14. WALLET UI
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
        elements.copyBtn.hidden = !connected;
    }

    if (elements.explorerLink) {
        const explorerUrl = connected
            ? getExplorerAddressUrl(address)
            : "";

        if (explorerUrl) {
            elements.explorerLink.href = explorerUrl;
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

    // Clears local Core references only.
    // It does not disconnect the wallet from AppKit.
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
// 15. APPKIT WALLET SYNCHRONIZATION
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

        const latestAddress = modal.getAddress();
        const latestChainId = Number(modal.getChainId());

        if (sequence !== walletSyncSequence) {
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
 * Multiple AppKit events are combined into one queue.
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

        if (walletSyncPending) {
            void syncAppKitWallet();
        }
    });

    return walletSyncTask;
}

// ============================================================
// 16. APPKIT LISTENERS
// ============================================================

/**
 * Handles provider changes.
 *
 * A provider change invalidates the existing local signer session.
 */
function handleProviderChange() {
    clearWalletSession();

    state.walletProvider = null;
    state.providerReady = false;

    updateActionButtons();

    void syncAppKitWallet();
}

/**
 * Registers AppKit wallet listeners.
 *
 * Dedicated account, network, and provider listeners
 * are preferred over general state notifications.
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

    if (typeof modal.subscribeProviders === "function") {
        modal.subscribeProviders(() => {
            handleProviderChange();
        });

        hasDedicatedListeners = true;
    }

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
// 17. WALLET CONNECTION
// ============================================================

/**
 * Opens the AppKit wallet connection modal.
 *
 * Prevents overlapping connection operations.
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
// 18. CONTRACT INITIALIZATION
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
// 19. DURATION CONFIGURATION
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
// 20. STAKE REWARD ESTIMATE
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
// 21. DASHBOARD OVERVIEW UPDATE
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
// 22. DASHBOARD POSITION UPDATE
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
// 23. DASHBOARD OVERVIEW REFRESH
// ============================================================

/**
 * Loads dashboard overview independently from position history.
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
// 24. DASHBOARD POSITION REFRESH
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
// 25. DASHBOARD REFRESH
// ============================================================

/**
 * Starts dashboard overview and position history independently.
 *
 * @returns {Promise<void>}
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
// 26. RENDER POSITIONS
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
// 27. COUNTDOWN REFRESH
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
// 28. TRANSACTION READINESS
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
// 29. APPROVE AND STAKE
// ============================================================

/**
 * Handles JJS approval and staking transactions.
 *
 * Activates the transaction lock before asynchronous checks.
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
// 30. POSITION ACTIONS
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
// 31. MAX BUTTON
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
// 32. COPY WALLET ADDRESS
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
// 33. EVENT LISTENERS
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
// 34. INITIALIZE APPLICATION
// ============================================================

/**
 * Initializes contracts, wallet listeners, and refresh timers.
 */
async function initialize() {
    console.log(
        "JosJis Staking initializing..."
    );

    updateNetworkInformation();

    updateActionButtons();

    setupEventListeners();

    // Register AppKit listeners before asynchronous initialization.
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

    // Restore the initial wallet session.
    await syncAppKitWallet();

    console.log(
        "JosJis Staking initialized."
    );
}

// ============================================================
// 35. START APPLICATION
// ============================================================

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initialize,
        { once: true }
    );
} else {
    void initialize();
}
