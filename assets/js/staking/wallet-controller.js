/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/wallet-controller.js
 * Description: Manages wallet connection, synchronization, and lifecycle events.
 *
 * Responsibilities:
 * - Connect and disconnect the wallet through shared AppKit.
 * - Synchronize wallet account, provider, and network state.
 * - Register and clean up wallet listeners.
 *
 * Dependencies:
 * - ../../../modules/config.js
 * - ../../../modules/helpers.js
 * - ../../../modules/wallet.js
 * - https://code.josjis.dev/core/public/appkit.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - connectWallet
 * - syncWalletSession
 * - disconnectWallet
 * - setupWalletController
 * - destroyWalletController
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import { CONFIG } from "../../../modules/config.js";
import { getErrorMessage } from "../../../modules/helpers.js";

import {
    getWalletSigner,
    getWalletProvider,
    getWalletSession,
    createBrowserProvider,
    initializeWalletListeners,
    clearWalletSession
} from "../../../modules/wallet.js";

import {
    AppKit
} from "https://code.josjis.dev/core/public/appkit.js";

import { requestWalletBroker } from "../wallet-bridge.js";
import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setWalletUI,
    updateActionButtons
} from "./ui.js";

// ============================================================
// WALLET STATE
// ============================================================

function setWalletState({
    connected = false,
    address = null,
    provider = null,
    providerReady = false,
    chainId = null
} = {}) {
    const validAddress =
        typeof address === "string" &&
        /^0x[a-fA-F0-9]{40}$/.test(address);

    const walletConnected =
        Boolean(connected && validAddress);

    state.connected = walletConnected;
    state.walletAddress = walletConnected
        ? address
        : null;

    state.walletProvider = walletConnected
        ? provider || null
        : null;

    state.providerReady = Boolean(
        walletConnected &&
        providerReady &&
        provider
    );

    state.chainId = walletConnected &&
        chainId !== null &&
        Number.isSafeInteger(Number(chainId))
            ? Number(chainId)
            : null;

    setWalletUI(
        state.connected,
        state.walletAddress
    );

    updateActionButtons();
}

// ============================================================
// MESSAGE HANDLING
// ============================================================

function showWalletMessage(message, type = "error") {
    if (!elements.stakingMessage) {
        return;
    }

    elements.stakingMessage.textContent =
        message || "";

    if (message) {
        elements.stakingMessage.dataset.type = type;
        elements.stakingMessage.hidden = false;
    } else {
        delete elements.stakingMessage.dataset.type;
        elements.stakingMessage.hidden = true;
    }
}

function showWalletError(error) {
    showWalletMessage(getErrorMessage(error), "error");
}

function isCurrentSync(sequence) {
    return sequence === control.walletSyncSequence;
}

// ============================================================
// CONNECT WALLET
// ============================================================

export async function connectWallet() {
    if (control.walletConnectTask) return control.walletConnectTask;
    control.walletConnectTask = (async () => {
        try {
            showWalletMessage("Waiting for central wallet connection...", "info");
            await requestWalletBroker("connect");
            await syncWalletSession();
        } catch (error) {
            console.error("Wallet connection failed:", error);
            showWalletError(error);
        } finally {
            control.walletConnectTask = null;
        }
    })();
    return control.walletConnectTask;
}

// ============================================================
// SYNCHRONIZE WALLET SESSION
// ============================================================

export async function syncWalletSession(account = null) {
    const sequence = ++control.walletSyncSequence;
    control.walletSyncTask = sequence;
    try {
        const session = await requestWalletBroker("getSession");
        if (!isCurrentSync(sequence)) return false;
        if (!session?.connected || !session.address) {
            setWalletState();
            showWalletMessage("");
            return false;
        }
        const address = account || session.address;
        if (
            typeof address !== "string" ||
            !/^0x[a-fA-F0-9]{40}$/.test(address) ||
            address.toLowerCase() !== session.address.toLowerCase()
        ) throw new Error("Wallet account changed. Please reconnect your wallet.");
        const chainId = Number(session.chainId);
        setWalletState({
            connected: true,
            address,
            provider: null,
            providerReady: true,
            chainId: Number.isSafeInteger(chainId) && chainId > 0 ? chainId : null
        });
        if (chainId !== Number(CONFIG.chainId) || session.correctNetwork !== true) {
            showWalletMessage("Please switch your wallet to the configured network.", "error");
            return false;
        }
        showWalletMessage("");
        return true;
    } catch (error) {
        if (!isCurrentSync(sequence)) return false;
        console.error("Wallet session synchronization failed:", error);
        setWalletState();
        showWalletError(error);
        return false;
    } finally {
        if (isCurrentSync(sequence)) control.walletSyncTask = null;
    }
}

// ============================================================
// DISCONNECT WALLET
// ============================================================

export async function disconnectWallet() {
    ++control.walletSyncSequence;
    control.walletSyncTask = null;
    try {
        await requestWalletBroker("disconnect");
        setWalletState();
        showWalletMessage("Wallet disconnected.", "success");
        return true;
    } catch (error) {
        console.error("Wallet disconnection failed:", error);
        showWalletError(error);
        return false;
    }
}

// ============================================================
// WALLET LISTENERS
// ============================================================

export function setupWalletController() {
    if (typeof control.walletListenersCleanup === "function") {
        control.walletListenersCleanup();
    }
    const handleSession = event => {
        const session = event?.detail?.snapshot;
        if (!session?.connected || !session.address) {
            setWalletState();
            showWalletMessage("");
            return;
        }
        setWalletState({
            connected: true,
            address: session.address,
            provider: null,
            providerReady: true,
            chainId: session.chainId
        });
        if (Number(session.chainId) !== Number(CONFIG.chainId) || session.correctNetwork !== true) {
            showWalletMessage("Please switch your wallet to the configured network.", "error");
        } else {
            showWalletMessage("");
        }
    };
    window.addEventListener("josjis:remote-wallet-session", handleSession);
    control.walletListenersCleanup = () => window.removeEventListener("josjis:remote-wallet-session", handleSession);
    syncWalletSession().catch(showWalletError);
    return control.walletListenersCleanup;
}

// ============================================================
// DESTROY WALLET CONTROLLER
// ============================================================

export function destroyWalletController() {
    ++control.walletSyncSequence;

    control.walletSyncTask = null;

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
        }
    }

    control.walletListenersCleanup = null;
}
