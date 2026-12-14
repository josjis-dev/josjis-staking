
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
 * 2. Retrieve transaction signers through the shared wallet module.
 * 3. Initialize and validate staking contracts.
 * 4. Load dashboard overview independently from position history.
 * 5. Display staking positions and countdowns.
 * 6. Handle token approval and staking transactions.
 * 7. Handle principal withdrawals and reward claims.
 * 8. Refresh dashboard information automatically.
 *
 * ARCHITECTURE:
 * - AppKit: Shared wallet connection interface.
 * - Wallet module: Wallet session and signer management.
 * - Core RPC Manager: Blockchain read operations.
 * - Staking modules: Contract reads and transaction operations.
 *
 * IMPORTANT:
 * - This controller does not initialize another AppKit instance.
 * - This controller does not create its own RPC provider.
 * - Wallet synchronization is serialized.
 * - Dashboard refresh operations are coordinated.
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
// 5. IMPORT SHARED WALLET MODULE
// ============================================================

import {
    initializeWalletListeners,
    clearWalletSession,
    getWalletSigner,
    getWalletProvider
} from "./modules/wallet.js";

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
let walletListenersCleanup = null;

// Contract initialization control.
let contractInitializationTask = null;

// Duration request control.
let durationRequestSequence = 0;

// Dashboard refresh controls.
let dashboardRefreshSequence = 0;
let dashboardRefreshTask = null;
let dashboardRefreshPending = false;

// Application initialization control.
let initializationTask = null;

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

/**
 * Checks whether an address matches the active wallet.
 *
 * @param {string} address - Wallet address.
 * @returns {boolean} Match result.
 */
function isActiveWallet(address) {
    return Boolean(
        address &&
        state.walletAddress &&
        address.toLowerCase() ===
        state.walletAddress.toLowerCase()
    );
}

/**
 * Checks whether a request still belongs to the active session.
 *
 * @param {number} sequence - Request sequence.
 * @param {string} address - Wallet address.
 * @returns {boolean} Request validity.
 */
function isCurrentDashboardRequest(sequence, address) {
    return (
        sequence === dashboardRefreshSequence &&
        isActiveWallet(address) &&
        state.connected
    );
}

// ============================================================
// 11. NETWORK INFORMATION
// ============================================================

/**
 * Updates the displayed network information.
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
    const walletReady =
        state.connected &&
        state.providerReady &&
        state.chainId === CONFIG.chainId &&
        state.contractReady;

    const stakingReady =
        walletReady &&
        !state.stakingPaused;

    const controlsEnabled =
        stakingReady &&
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
                    !walletReady ||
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
    durationRequestSequence++;

    dashboardRefreshPending = false;

    state.walletAddress = null;
    state.walletProvider = null;

    state.connected = false;
    state.providerReady = false;

    state.chainId = null;

    state.refreshing = false;
    state.positionsLoading = false;

    state.positions = [];
    state.durationRewardBps = 0n;

    // Clear the shared local wallet session.
    clearWalletSession();

    setWalletUI(false);

    clearDashboard({
        totalStaked: elements.totalStaked,
        balance: elements.availableBalance,
        availableRewards: elements.pendingRewards,
        totalPositions: elements.activePositions
    });

    renderPositions([]);

    setMessage(
        elements.stakingMessage,
        "Connect your wallet to continue."
    );

    setMessage(elements.stakeMessage, "");

    if (elements.selectedRewardRate) {
        elements.selectedRewardRate.textContent = "0%";
    }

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

        if (
            typeof address !== "string" ||
            !/^0x[a-fA-F0-9]{40}$/.test(address)
        ) {
            throw new Error(
                "AppKit returned an invalid wallet address."
            );
        }

        const normalizedAddress = address;
        const normalizedChainId = Number(chainId);

        if (!Number.isSafeInteger(normalizedChainId)) {
            throw new Error(
                "Unable to determine the wallet network."
            );
        }

        const previousAddress = state.walletAddress;

        const accountChanged =
            previousAddress &&
            previousAddress.toLowerCase() !==
            normalizedAddress.toLowerCase();

        const networkChanged =
            state.chainId !== null &&
            state.chainId !== normalizedChainId;

        if (accountChanged || networkChanged) {
            dashboardRefreshSequence++;
            durationRequestSequence++;

            state.positions = [];
            state.positionsLoading = false;
            state.refreshing = false;

            state.durationRewardBps = 0n;

            renderPositions([]);
        }

        state.connected = true;
        state.walletAddress = normalizedAddress;
        state.chainId = normalizedChainId;

        setWalletUI(true, normalizedAddress);

        if (normalizedChainId !== CONFIG.chainId) {
            state.walletProvider = null;
            state.providerReady = false;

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

        if (
            !accountChanged &&
            !networkChanged &&
            state.providerReady &&
            state.walletProvider
        ) {
            startDashboardRefresh();
            return;
        }

        state.providerReady = false;
        state.walletProvider = null;

        updateActionButtons();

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
            latestAddress.toLowerCase() !==
            normalizedAddress.toLowerCase() ||
            latestChainId !== normalizedChainId
        ) {
            walletSyncPending = true;
            return;
        }

        if (
            signerAddress.toLowerCase() !==
            normalizedAddress.toLowerCase()
        ) {
            throw new Error(
                "Signer address does not match the connected wallet."
            );
        }

        state.walletProvider =
            getWalletProvider() ||
            signer.provider ||
            signer;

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

        if (state.connected && state.walletAddress) {
            startDashboardRefresh();
        }
    }
}

/**
 * Serializes wallet synchronization requests.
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
// 16. SHARED WALLET LISTENERS
// ============================================================

/**
 * Handles shared wallet state changes.
 */
function setupWalletListeners() {
    if (walletListenersCleanup) {
        return;
    }

    walletListenersCleanup = initializeWalletListeners({
        onState: () => {
            void syncAppKitWallet();
        },

        onAccount: () => {
            void syncAppKitWallet();
        },

        onNetwork: () => {
            void syncAppKitWallet();
        },

        onProvider: ({ provider, error } = {}) => {
            if (error) {
                console.error(
                    "Wallet provider update error:",
                    error
                );
            }

            // Do not clear the session for the initial provider callback.
            // The shared wallet module manages provider replacement.
            if (provider) {
                state.walletProvider = provider;
            }

            state.providerReady = false;

            updateActionButtons();

            void syncAppKitWallet();
        }
    });
}

// ============================================================
// 17. WALLET CONNECTION
// ============================================================

/**
 * Opens the AppKit wallet connection modal.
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
 * Concurrent initialization requests share one task.
 *
 * @returns {Promise<boolean>} Validation result.
 */
function initializeContracts() {
    if (state.contractReady) {
        return Promise.resolve(true);
    }

    if (contractInitializationTask) {
        return contractInitializationTask;
    }

    contractInitializationTask = (async () => {
        try {
            const result = await validateStakingContract();

            if (!result || !result.valid) {
                throw new Error(
                    result?.error ||
                    "Staking contract validation failed."
                );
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

        } finally {
            contractInitializationTask = null;
        }
    })();

    return contractInitializationTask;
}

// ============================================================
// 19. DURATION CONFIGURATION
// ============================================================

/**
 * Updates the selected staking duration reward information.
 */
async function updateDurationInfo() {
    if (!elements.stakeDuration) return;

    const requestSequence = ++durationRequestSequence;

    const duration = elements.stakeDuration.value;

    if (!duration || !state.contractReady) {
        state.durationRewardBps = 0n;

        if (elements.selectedRewardRate) {
            elements.selectedRewardRate.textContent = "0%";
        }

        updateStakeEstimate();
        return;
    }

    try {
        const config = await getDurationConfig(duration);

        if (requestSequence !== durationRequestSequence) {
            return;
        }

        if (!config || !config.enabled) {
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
        if (requestSequence !== durationRequestSequence) {
            return;
        }

        console.error(
            "Duration configuration error:",
            error
        );

        state.durationRewardBps = 0n;

        if (elements.selectedRewardRate) {
            elements.selectedRewardRate.textContent = "0%";
        }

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
            summary.totalStakedFormatted ||
            formatJJS(summary.totalStaked || 0n);
    }

    if (elements.activePositions) {
        elements.activePositions.textContent =
            String(summary.totalPositions ?? 0);
    }

    if (elements.pendingRewards) {
        elements.pendingRewards.textContent =
            summary.totalRewardsFormatted ||
            formatJJS(summary.totalRewards || 0n);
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
 * @returns {Promise<void>}
 */
async function refreshDashboardOverview(
    walletAddress,
    requestSequence
) {
    state.refreshing = true;
    updateActionButtons();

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
            "Dashboard overview error:",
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
        if (
            isCurrentDashboardRequest(
                requestSequence,
                walletAddress
            )
        ) {
            state.refreshing = false;
            updateActionButtons();
        }
    }
}

// ============================================================
// 24. DASHBOARD POSITION REFRESH
// ============================================================

/**
 * Loads position history independently.
 *
 * @param {string} walletAddress - Active wallet address.
 * @param {number} requestSequence - Dashboard request sequence.
 * @returns {Promise<void>}
 */
async function refreshDashboardPositions(
    walletAddress,
    requestSequence
) {
    state.positionsLoading = true;

    renderPositions(state.positions);
    updateActionButtons();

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

    } catch (error) {
        console.error(
            "Dashboard positions error:",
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
        if (
            isCurrentDashboardRequest(
                requestSequence,
                walletAddress
            )
        ) {
            state.positionsLoading = false;

            updateActionButtons();

            if (state.positions.length === 0) {
                renderPositions([]);
            }
        }
    }
}

// ============================================================
// 25. DASHBOARD REFRESH
// ============================================================

/**
 * Executes one complete dashboard refresh cycle.
 *
 * Overview and positions are loaded independently and concurrently.
 *
 * @param {string} walletAddress - Active wallet address.
 * @param {number} requestSequence - Dashboard request sequence.
 * @returns {Promise<void>}
 */
async function executeDashboardRefresh(
    walletAddress,
    requestSequence
) {
    if (!state.contractReady) {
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

    await updateDurationInfo();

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

/**
 * Starts or queues a dashboard refresh.
 *
 * Multiple refresh requests are coalesced into a subsequent cycle.
 *
 * @returns {Promise<void>}
 */
function refreshAll() {
    if (!state.connected || !state.walletAddress) {
        return Promise.resolve();
    }

    dashboardRefreshPending = true;

    if (dashboardRefreshTask) {
        return dashboardRefreshTask;
    }

    dashboardRefreshTask = (async () => {
        while (
            dashboardRefreshPending &&
            state.connected &&
            state.walletAddress
        ) {
            dashboardRefreshPending = false;

            const walletAddress = state.walletAddress;
            const requestSequence =
                ++dashboardRefreshSequence;

            try {
                await executeDashboardRefresh(
                    walletAddress,
                    requestSequence
                );

            } catch (error) {
                console.error(
                    "Dashboard refresh error:",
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
                if (
                    isCurrentDashboardRequest(
                        requestSequence,
                        walletAddress
                    )
                ) {
                    state.refreshing = false;
                    state.positionsLoading = false;

                    updateActionButtons();
                }
            }
        }
    })().finally(() => {
        dashboardRefreshTask = null;

        if (
            dashboardRefreshPending &&
            state.connected &&
            state.walletAddress
        ) {
            void refreshAll();
        }
    });

    return dashboardRefreshTask;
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
        withdrawButton.dataset.positionId = String(position.id);

        withdrawButton.disabled =
            !state.connected ||
            !state.providerReady ||
            state.chainId !== CONFIG.chainId ||
            state.busy ||
            state.refreshing;

        actions.appendChild(withdrawButton);
    }

    if (position.canClaim) {
        const claimButton =
            document.createElement("button");

        claimButton.type = "button";
        claimButton.textContent = "Claim Reward";
        claimButton.dataset.action = "claim";
        claimButton.dataset.positionId = String(position.id);

        claimButton.disabled =
            !state.connected ||
            !state.providerReady ||
            state.chainId !== CONFIG.chainId ||
            state.busy ||
            state.refreshing;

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
 * @param {object} options - Transaction validation options.
 * @param {boolean} options.requireActiveStaking - Require staking to be active.
 * @returns {Promise<void>}
 */
async function requireTransactionReady({
    requireActiveStaking = false
} = {}) {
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

    if (requireActiveStaking && state.stakingPaused) {
        throw new Error(
            "Staking is currently paused."
        );
    }

    const signer = await getWalletSigner();

    const signerAddress = await signer.getAddress();

    if (!isActiveWallet(signerAddress)) {
        throw new Error(
            "Wallet signer does not match the connected account."
        );
    }

    const latestAddress = modal.getAddress();
    const latestChainId = Number(modal.getChainId());

    if (
        !latestAddress ||
        latestAddress.toLowerCase() !==
        state.walletAddress.toLowerCase() ||
        latestChainId !== CONFIG.chainId
    ) {
        throw new Error(
            "Wallet session changed. Please reconnect your wallet."
        );
    }
}

// ============================================================
// 29. APPROVE AND STAKE
// ============================================================

/**
 * Handles JJS approval and staking transactions.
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
        await requireTransactionReady({
            requireActiveStaking: true
        });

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

        if (state.durationRewardBps <= 0n) {
            throw new Error(
                "The selected staking duration is unavailable."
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

        await requireTransactionReady({
            requireActiveStaking: true
        });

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
        // Paused staking does not block withdrawals or reward claims.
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
    if (state.busy || state.refreshing) {
        return;
    }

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
        !state.contractReady ||
        state.chainId !== CONFIG.chainId
    ) {
        setMessage(
            elements.stakeMessage,
            "Wallet or staking contract is not ready.",
            "error"
        );
        return;
    }

    if (state.stakingPaused) {
        setMessage(
            elements.stakeMessage,
            "Staking is currently paused.",
            "warning"
        );
        return;
    }

    const walletAddress = state.walletAddress;

    try {
        const balance = await getJJSBalance(
            walletAddress
        );

        if (!isActiveWallet(walletAddress)) {
            return;
        }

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
        () => {
            void refreshAll();
        }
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
            const target = event.target;

            if (!(target instanceof Element)) {
                return;
            }

            const button = target.closest(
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
 *
 * @returns {Promise<void>}
 */
async function initialize() {
    if (initializationTask) {
        return initializationTask;
    }

    initializationTask = (async () => {
        console.log(
            "JosJis Staking initializing..."
        );

        updateNetworkInformation();

        updateActionButtons();

        setupEventListeners();

        // Register shared wallet listeners.
        setupWalletListeners();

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
    })().catch(error => {
        console.error(
            "Staking application initialization failed:",
            error
        );

        setMessage(
            elements.stakingMessage,
            getErrorMessage(error),
            "error"
        );

        initializationTask = null;
    });

    return initializationTask;
}

// ============================================================
// 35. START APPLICATION
// ============================================================

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        () => {
            void initialize();
        },
        { once: true }
    );
} else {
    void initialize();
}
