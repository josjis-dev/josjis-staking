/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/ui.js
 * Description: Provides shared staking interface update functions.
 *
 * Responsibilities:
 * - Update wallet and network information.
 * - Manage status messages and loading states.
 * - Synchronize action availability with application state.
 *
 * Dependencies:
 * - ../../../modules/config.js
 * - ../../../modules/helpers.js
 * - ./dom.js
 * - ./state.js
 *
 * Public API:
 * - setMessage
 * - setButtonLoading
 * - getExplorerAddressUrl
 * - updateNetworkInformation
 * - updateActionButtons
 * - setWalletUI
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import { CONFIG } from "../../../modules/config.js";

import {
    shortenAddress
} from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state } from "./state.js";

const EXPECTED_CHAIN_ID = Number(CONFIG.chainId);

export function setMessage(element, message, type = "") {
    if (!element) return;

    element.textContent = message || "";

    if (type) {
        element.dataset.type = type;
    } else {
        delete element.dataset.type;
    }

    element.hidden = !message;
}

export function setButtonLoading(button, loading, originalText) {
    if (!button) return;

    button.disabled = Boolean(loading);

    button.textContent = loading
        ? "Please wait..."
        : originalText;
}

export function getExplorerAddressUrl(address) {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        return "";
    }

    const explorer = CONFIG.explorer;

    if (!explorer) {
        return "";
    }

    const baseUrl =
        explorer.addressUrl ||
        (
            explorer.baseUrl
                ? `${explorer.baseUrl.replace(/\/+$/, "")}/address/`
                : ""
        );

    if (!baseUrl) {
        return "";
    }

    try {
        const url = new URL(baseUrl);

        if (url.protocol !== "https:") {
            return "";
        }

        return `${url.href.replace(/\/+$/, "")}/${address}`;

    } catch {
        return "";
    }
}

export function updateNetworkInformation() {
    if (elements.networkName) {
        elements.networkName.textContent =
            CONFIG.networkName;
    }

    if (elements.networkChainId) {
        elements.networkChainId.textContent =
            `Chain ID: ${EXPECTED_CHAIN_ID}`;
    }
}

export function updateActionButtons() {
    const correctNetwork =
        Number(state.chainId) === EXPECTED_CHAIN_ID;

    const walletReady =
        state.connected &&
        state.providerReady &&
        correctNetwork &&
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

            } else if (!correctNetwork) {
                elements.stakeBtn.textContent =
                    "Switch Network to Stake";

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
        const positionButtons =
            elements.positionsContainer.querySelectorAll(
                "button[data-action]"
            );

        positionButtons.forEach(button => {
            button.disabled =
                !walletReady ||
                state.busy ||
                state.refreshing;
        });
    }
}

export function setWalletUI(connected, address = null) {
    const validAddress =
        typeof address === "string" &&
        /^0x[a-fA-F0-9]{40}$/.test(address);

    const walletConnected =
        Boolean(connected && validAddress);

    state.connected = walletConnected;
    state.walletAddress = walletConnected
        ? address
        : null;

    if (elements.walletStatus) {
        elements.walletStatus.textContent =
            walletConnected
                ? "Connected"
                : "Disconnected";
    }

    if (elements.walletAddress) {
        elements.walletAddress.textContent =
            walletConnected
                ? shortenAddress(address)
                : "Not connected";
    }

    if (elements.connectBtn) {
        elements.connectBtn.textContent =
            walletConnected
                ? "Wallet Connected"
                : "Connect Wallet";

        elements.connectBtn.disabled =
            walletConnected;
    }

    if (elements.disconnectBtn) {
        elements.disconnectBtn.hidden =
            !walletConnected;

        elements.disconnectBtn.disabled =
            !walletConnected ||
            state.busy;
    }

    if (elements.copyBtn) {
        elements.copyBtn.disabled =
            !walletConnected;

        elements.copyBtn.hidden =
            !walletConnected;
    }

    if (elements.explorerLink) {
        const explorerUrl = walletConnected
            ? getExplorerAddressUrl(address)
            : "";

        if (explorerUrl) {
            elements.explorerLink.href = explorerUrl;
            elements.explorerLink.hidden = false;
            elements.explorerLink.target = "_blank";
            elements.explorerLink.rel = "noopener noreferrer";
        } else {
            elements.explorerLink.removeAttribute("href");
            elements.explorerLink.hidden = true;
        }
    }

    updateActionButtons();
}
