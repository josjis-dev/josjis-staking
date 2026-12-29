/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/app.js
 * Description: Coordinates the staking application lifecycle.
 *
 * Responsibilities:
 * - Initialize application controllers.
 * - Coordinate wallet, contract, dashboard, and form operations.
 * - Register application events and refresh behavior.
 *
 * Dependencies:
 * - modules/config.js
 * - modules/contracts.js
 * - modules/helpers.js
 * - assets/js/staking controller and UI modules.
 *
 * Public API:
 * - Application entry point; no public exports.
 *
 * Architecture:
 * - ES Module
 * - Application orchestration layer
 * ============================================================
 */

import { CONFIG } from "../../../modules/config.js";

import {
    getEnabledDurations
} from "../../../modules/contracts.js";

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
// APPLICATION LIFECYCLE
// ============================================================

let lifecycleSequence = 0;
let applicationActive = false;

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
        if (
            typeof control.walletListenersCleanup ===
            "function"
        ) {
            return;
        }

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
            !applicationActive ||
            !state.connected ||
            state.refreshing ||
            state.positionsLoading ||
            state.busy
        ) {
            return;
        }

        void dashboardController.refreshAll();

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

    control.countdownInterval = setInterval(() => {
        if (!applicationActive) {
            return;
        }

        positionsUI.updateCountdowns();

    }, 1000);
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
        typeof control.walletListenersCleanup !==
        "function"
    ) {
        return;
    }

    const cleanup = control.walletListenersCleanup;

    control.walletListenersCleanup = null;

    try {
        cleanup();

    } catch (error) {
        console.error(
            "Wallet listener cleanup failed:",
            error
        );
    }
}

function cleanupApplication() {
    applicationActive = false;

    stopTimers();

    events.removeEventListeners();

    cleanupWalletListeners();
}

// ============================================================
// APPLICATION INITIALIZATION
// ============================================================

// ============================================================
// STAKING DURATION OPTIONS
// ============================================================

async function initializeDurationOptions() {
    const durationSelect = elements.stakeDuration;

    if (!durationSelect) {
        return;
    }

    durationSelect.disabled = true;

    try {
        const durations = await getEnabledDurations();

        if (durations.length === 0) {
            throw new Error(
                "No staking durations are currently enabled."
            );
        }

        const preferredDuration = String(CONFIG.defaultDuration);

        const defaultDuration = durations.some(
            item => item.value === preferredDuration
        )
            ? preferredDuration
            : durations[0].value;

        const fragment = document.createDocumentFragment();

        const placeholder = document.createElement("option");

        placeholder.value = "";
        placeholder.textContent = "Select staking duration";
        placeholder.disabled = true;
        placeholder.selected = true;

        fragment.appendChild(placeholder);

        for (const duration of durations) {
            const option = document.createElement("option");

            option.value = duration.value;
            option.textContent = duration.label;
            option.selected = duration.value === defaultDuration;

            fragment.appendChild(option);
        }

        durationSelect.replaceChildren(fragment);
        durationSelect.disabled = false;

        durationSelect.dispatchEvent(
            new Event("change", { bubbles: true })
        );

    } catch (error) {
        console.error(
            "Unable to load on-chain staking durations:",
            error
        );

        durationSelect.replaceChildren();

        const option = document.createElement("option");

        option.value = "";
        option.textContent = "Unable to load durations";

        durationSelect.appendChild(option);
        durationSelect.disabled = true;
    }
}

async function runInitialization(sequence) {
    console.log(
        "josjis staking initializing..."
    );

    updateNetworkInformation();
    updateActionButtons();

    events.setupEventListeners();

    walletController.setupWalletListeners();

    applicationActive = true;

    startRefreshTimer();
    startCountdownTimer();

    const contractReady =
        await contractController.initializeContracts();

    if (
        sequence !== lifecycleSequence ||
        !applicationActive
    ) {
        return false;
    }

    if (contractReady) {
        await initializeDurationOptions();
        await formController.updateDurationInfo();
    }

    if (
        sequence !== lifecycleSequence ||
        !applicationActive
    ) {
        return false;
    }

    await walletController.syncAppKitWallet();

    if (
        sequence !== lifecycleSequence ||
        !applicationActive
    ) {
        return false;
    }

    console.log(
        "josjis staking initialized."
    );

    return true;
}

async function initialize() {
    if (control.initializationTask) {
        return control.initializationTask;
    }

    const sequence = ++lifecycleSequence;

    const task = runInitialization(sequence)
        .catch(error => {
            if (sequence !== lifecycleSequence) {
                return false;
            }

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

            return false;
        })
        .finally(() => {
            if (
                sequence === lifecycleSequence &&
                !applicationActive
            ) {
                control.initializationTask = null;
            }
        });

    control.initializationTask = task;

    return task;
}

// ============================================================
// APPLICATION DESTRUCTION
// ============================================================

function destroy() {
    ++lifecycleSequence;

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
