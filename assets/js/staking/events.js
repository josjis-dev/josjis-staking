/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/events.js
 * Description: Registers and manages staking application event listeners.
 *
 * Responsibilities:
 * - Connect interface events to application controllers.
 * - Prevent duplicate event listener registration.
 * - Clean up registered event listeners.
 *
 * Dependencies:
 * - ./dom.js
 *
 * Public API:
 * - createEvents
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import { elements } from "./dom.js";

export function createEvents({
    walletController,
    dashboardController,
    formController,
    transactionController,
    handleCopyAddress
} = {}) {
    let abortController = null;

    // ========================================================
    // EVENT SETUP
    // ========================================================

    function setupEventListeners() {
        if (abortController) {
            return;
        }

        abortController = new AbortController();

        const { signal } = abortController;

        // Connect wallet
        elements.connectBtn?.addEventListener(
            "click",
            () => {
                void walletController?.connectWallet?.();
            },
            { signal }
        );

        // Disconnect wallet
        elements.disconnectBtn?.addEventListener(
            "click",
            async () => {
                const button = elements.disconnectBtn;

                if (button.disabled) {
                    return;
                }

                button.disabled = true;

                try {
                    await walletController?.disconnectWallet?.();

                } catch (error) {
                    console.error(
                        "Wallet disconnect event failed:",
                        error
                    );

                } finally {
                    button.disabled = false;
                }
            },
            { signal }
        );

        // Refresh dashboard
        elements.refreshBtn?.addEventListener(
            "click",
            () => {
                void dashboardController?.refreshAll?.();
            },
            { signal }
        );

        // Stake tokens
        elements.stakeBtn?.addEventListener(
            "click",
            () => {
                void transactionController?.handleStake?.();
            },
            { signal }
        );

        // Set maximum amount
        elements.maxBtn?.addEventListener(
            "click",
            () => {
                void formController?.handleMaxAmount?.();
            },
            { signal }
        );

        // Copy wallet address
        elements.copyBtn?.addEventListener(
            "click",
            () => {
                if (
                    typeof handleCopyAddress === "function"
                ) {
                    void handleCopyAddress();
                }
            },
            { signal }
        );

        // Stake amount input
        elements.stakeAmount?.addEventListener(
            "input",
            () => {
                formController?.handleAmountInput?.();
            },
            { signal }
        );

        // Stake duration selection
        elements.stakeDuration?.addEventListener(
            "change",
            () => {
                void formController?.updateDurationInfo?.();
            },
            { signal }
        );

        // Position actions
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

                if (!button || button.disabled) {
                    return;
                }

                const action = button.dataset.action;
                const positionId =
                    button.dataset.positionId;

                if (
                    !["withdraw", "claim"].includes(action) ||
                    !positionId
                ) {
                    return;
                }

                button.disabled = true;

                try {
                    await transactionController
                        ?.handlePositionAction?.(
                            action,
                            positionId,
                            button
                        );

                } catch (error) {
                    console.error(
                        "Position action failed:",
                        error
                    );

                } finally {
                    if (button.isConnected) {
                        button.disabled = false;
                    }
                }
            },
            { signal }
        );
    }

    // ========================================================
    // EVENT CLEANUP
    // ========================================================

    function removeEventListeners() {
        if (!abortController) {
            return;
        }

        abortController.abort();
        abortController = null;
    }

    return {
        setupEventListeners,
        removeEventListeners
    };
}
