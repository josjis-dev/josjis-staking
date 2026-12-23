
import { CONFIG } from "../../../modules/config.js";
import { shortenAddress } from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state } from "./state.js";

export function setMessage(element, message, type = "") {
    if (!element) return;

    element.textContent = message;
    element.dataset.type = type;
}

export function setButtonLoading(button, loading, originalText) {
    if (!button) return;

    button.disabled = loading;
    button.textContent = loading
        ? "Please wait..."
        : originalText;
}

export function getExplorerAddressUrl(address) {
    const explorer = CONFIG.explorer;

    if (!explorer || !address) {
        return "";
    }

    const baseUrl =
        explorer.addressUrl ||
        `${explorer.baseUrl}/address/`;

    return `${baseUrl}${address}`;
}

export function updateNetworkInformation() {
    if (elements.networkName) {
        elements.networkName.textContent =
            CONFIG.networkName || "Polygon Mainnet";
    }

    if (elements.networkChainId) {
        elements.networkChainId.textContent =
            `Chain ID: ${CONFIG.chainId}`;
    }
}

export function updateActionButtons() {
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
        elements.stakeAmount.disabled = !controlsEnabled;
    }

    if (elements.maxBtn) {
        elements.maxBtn.disabled = !controlsEnabled;
    }

    if (elements.stakeDuration) {
        elements.stakeDuration.disabled = !controlsEnabled;
    }

    if (elements.stakeBtn) {
        elements.stakeBtn.disabled = !controlsEnabled;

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

export function setWalletUI(connected, address = null) {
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
