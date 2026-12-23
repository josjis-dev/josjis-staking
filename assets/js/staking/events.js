
import { elements } from "./dom.js";

export function createEvents({
    walletController,
    dashboardController,
    formController,
    transactionController,
    handleCopyAddress
} = {}) {
    let abortController = null;

    function setupEventListeners() {
        if (abortController) {
            return;
        }

        abortController = new AbortController();

        const { signal } = abortController;

        elements.connectBtn?.addEventListener(
            "click",
            () => {
                void walletController?.connectWallet?.();
            },
            { signal }
        );

        elements.refreshBtn?.addEventListener(
            "click",
            () => {
                void dashboardController?.refreshAll?.();
            },
            { signal }
        );

        elements.stakeBtn?.addEventListener(
            "click",
            () => {
                void transactionController?.handleStake?.();
            },
            { signal }
        );

        elements.maxBtn?.addEventListener(
            "click",
            () => {
                void formController?.handleMaxAmount?.();
            },
            { signal }
        );

        elements.copyBtn?.addEventListener(
            "click",
            () => {
                if (typeof handleCopyAddress === "function") {
                    void handleCopyAddress();
                }
            },
            { signal }
        );

        elements.stakeAmount?.addEventListener(
            "input",
            () => {
                formController?.handleAmountInput?.();
            },
            { signal }
        );

        elements.stakeDuration?.addEventListener(
            "change",
            () => {
                void formController?.updateDurationInfo?.();
            },
            { signal }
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

                await transactionController?.handlePositionAction?.(
                    action,
                    positionId,
                    button
                );
            },
            { signal }
        );
    }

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
