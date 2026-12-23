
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
    createWalletController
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

const walletController =
    createWalletController({
        startDashboardRefresh:
            dashboardController.startDashboardRefresh,

        clearDashboard: () => {
            dashboardController.clearDashboardUI();
        },

        renderPositions:
            positionsUI.renderPositions,

        updateStakeEstimate:
            formController.updateStakeEstimate
    });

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

const events = createEvents({
    walletController,
    dashboardController,
    formController,
    transactionController,
    handleCopyAddress
});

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
        typeof control.walletListenersCleanup === "function"
    ) {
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
}

function cleanupApplication() {
    stopTimers();

    events.removeEventListeners();

    cleanupWalletListeners();
}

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

function destroy() {
    cleanupApplication();

    control.initializationTask = null;

    console.log(
        "josjis staking application stopped."
    );
}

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
