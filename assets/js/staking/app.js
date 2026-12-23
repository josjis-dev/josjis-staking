import { CONFIG } from "../../../modules/config.js";

import {
    getErrorMessage
} from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setMessage,
    updateNetworkInformation,
    updateActionButtons
} from "./ui.js";

import {
    connectWallet,
    syncWalletSession,
    disconnectWallet,
    setupWalletController
} from "./wallet-controller.js";

import {
    createContractController
} from "./contract-controller.js";

import {
    createDashboardController
} from "./dashboard-controller.js";

import {
    createPositionsUI
} from "./positions-ui.js";

import {
    createFormController
} from "./form-controller.js";

import {
    createTransactionController
} from "./transaction-controller.js";

import {
    createEvents
} from "./events.js";

// ============================================================
// CONTROLLER INITIALIZATION
// ============================================================

const positionsUI = createPositionsUI();

const contractController =
    createContractController();

const dashboardController =
    createDashboardController({
        initializeContracts:
            contractController.initializeContracts,

        updateDurationInfo: () =>
            formController.updateDurationInfo(),

        renderPositions:
            positionsUI.renderPositions
    });

const formController =
    createFormController({
        isActiveWallet:
            dashboardController.isActiveWallet
    });

const transactionController =
    createTransactionController({
        refreshAll:
            dashboardController.refreshAll,

        updateStakeEstimate:
            formController.updateStakeEstimate,

        isActiveWallet:
            dashboardController.isActiveWallet
    });

// ============================================================
// WALLET CONTROLLER ADAPTER
// ============================================================

const walletController = {
    connectWallet,

    disconnectWallet,

    syncAppKitWallet: syncWalletSession,

    setupWalletListeners() {
        const cleanup = setupWalletController();

        if (typeof cleanup === "function") {
            control.walletListenersCleanup = cleanup;
        }
    }
};

// ============================================================
// COPY WALLET ADDRESS
// ============================================================

async function handleCopyAddress() {
    if (!state.walletAddress) {
        return;
    }

    if (!navigator.clipboard?.writeText) {
        setMessage(
            elements.stakingMessage,
            "Clipboard access is unavailable.",
            "error"
        );

        return;
    }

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
// EVENT HANDLERS
// ============================================================

const events = createEvents({
    walletController,
    dashboardController,
    formController,
    transactionController,
    handleCopyAddress
});

// ============================================================
// REFRESH TIMER
// ============================================================

function startRefreshTimer() {
    if (control.refreshInterval) {
        return;
    }

    const interval = Number(CONFIG.autoRefresh);

    if (
        !Number.isSafeInteger(interval) ||
        interval < 1000
    ) {
        console.error(
            "Invalid dashboard refresh interval."
        );

        return;
    }

    control.refreshInterval = setInterval(() => {
        if (
            state.connected &&
            !state.refreshing &&
            !state.positionsLoading &&
            !state.busy
        ) {
            void dashboardController.refreshAll();
        }
    }, interval);
}

// ============================================================
// COUNTDOWN TIMER
// ============================================================

function startCountdownTimer() {
    if (control.countdownInterval) {
        return;
    }

    positionsUI.updateCountdowns();

    control.countdownInterval = setInterval(
        positionsUI.updateCountdowns,
        1000
    );
}

// ============================================================
// APPLICATION CLEANUP
// ============================================================

function stopTimers() {
    if (control.refreshInterval) {
        clearInterval(control.refreshInterval);
        control.refreshInterval = null;
    }

    if (control.countdownInterval) {
        clearInterval(control.countdownInterval);
        control.countdownInterval = null;
    }
}

function cleanupWalletListeners() {
    if (
        typeof control.walletListenersCleanup !== "function"
    ) {
        return;
    }

    try {
        control.walletListenersCleanup();

    } catch (error) {
        console.error(
            "Wallet listener cleanup failed:",
            error
        );

    } finally {
        control.walletListenersCleanup = null;
    }
}

function cleanupApplication() {
    stopTimers();

    events.removeEventListeners();

    cleanupWalletListeners();
}

// ============================================================
// APPLICATION INITIALIZATION
// ============================================================

async function initialize() {
    if (control.initializationTask) {
        return control.initializationTask;
    }

    control.initializationTask = (async () => {
        console.log(
            "josjis staking initializing..."
        );

        updateNetworkInformation();
        updateActionButtons();

        events.setupEventListeners();

        walletController.setupWalletListeners();

        startRefreshTimer();
        startCountdownTimer();

        const contractReady =
            await contractController.initializeContracts();

        if (contractReady) {
            await formController.updateDurationInfo();
        }

        await walletController.syncAppKitWallet();

        console.log(
            "josjis staking initialized."
        );

    })().catch(error => {
        console.error(
            "Staking application initialization failed:",
            error
        );

        cleanupApplication();

        setMessage(
            elements.stakingMessage,
            getErrorMessage(error),
            "error"
        );

        control.initializationTask = null;
    });

    return control.initializationTask;
}

// ============================================================
// APPLICATION DESTRUCTION
// ============================================================

function destroy() {
    cleanupApplication();

    control.initializationTask = null;

    console.log(
        "josjis staking application stopped."
    );
}

// ============================================================
// PUBLIC API
// ============================================================

export {
    initialize,
    destroy,
    walletController,
    contractController,
    dashboardController,
    positionsUI,
    formController,
    transactionController
};

// ============================================================
// AUTOMATIC INITIALIZATION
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
