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
    if (control.walletConnectTask) {
        return control.walletConnectTask;
    }

    control.walletConnectTask = (async () => {
        try {
            if (
                !AppKit?.modal ||
                typeof AppKit.modal.open !== "function"
            ) {
                throw new Error(
                    "Wallet connection service is unavailable."
                );
            }

            showWalletMessage(
                "Waiting for wallet connection...",
                "info"
            );

            await AppKit.modal.open({
                view: "Connect"
            });

            await syncWalletSession();

        } catch (error) {
            console.error(
                "Wallet connection failed:",
                error
            );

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
    const sequence =
        ++control.walletSyncSequence;

    control.walletSyncTask = sequence;

    try {
        const session = getWalletSession();

        if (
            !session?.connected ||
            !session.walletAddress
        ) {
            if (isCurrentSync(sequence)) {
                setWalletState();
                showWalletMessage("");
            }

            return false;
        }

        const address =
            account || session.walletAddress;

        if (
            typeof address !== "string" ||
            !/^0x[a-fA-F0-9]{40}$/.test(address)
        ) {
            throw new Error(
                "Invalid wallet address."
            );
        }

        if (
            address.toLowerCase() !==
            session.walletAddress.toLowerCase()
        ) {
            throw new Error(
                "Wallet account changed. Please reconnect your wallet."
            );
        }

        const provider =
            getWalletProvider() ||
            session.walletProvider;

        if (!isCurrentSync(sequence)) {
            return false;
        }

        if (!provider) {
            setWalletState({
                connected: true,
                address,
                provider: null,
                providerReady: false,
                chainId: session.walletChainId
            });

            showWalletMessage(
                "Initializing wallet provider...",
                "info"
            );

            return false;
        }

        const sessionChainId =
            Number(session.walletChainId);

        setWalletState({
            connected: true,
            address,
            provider,
            providerReady: true,
            chainId: sessionChainId
        });

        if (
            sessionChainId !== Number(CONFIG.chainId)
        ) {
            showWalletMessage(
                "Please switch your wallet to the configured network.",
                "error"
            );

            return false;
        }

        const browserProvider =
            await createBrowserProvider(provider);

        if (!isCurrentSync(sequence)) {
            return false;
        }

        if (!browserProvider) {
            throw new Error(
                "Wallet browser provider is unavailable."
            );
        }

        const network =
            await browserProvider.getNetwork();

        if (!isCurrentSync(sequence)) {
            return false;
        }

        const actualChainId =
            Number(network.chainId);

        if (
            actualChainId !== Number(CONFIG.chainId)
        ) {
            setWalletState({
                connected: true,
                address,
                provider,
                providerReady: true,
                chainId: actualChainId
            });

            showWalletMessage(
                "Please switch your wallet to the configured network.",
                "error"
            );

            return false;
        }

        const signer =
            await getWalletSigner(provider);

        if (!isCurrentSync(sequence)) {
            return false;
        }

        if (
            !signer ||
            typeof signer.getAddress !== "function"
        ) {
            throw new Error(
                "Wallet signer is unavailable."
            );
        }

        const signerAddress =
            await signer.getAddress();

        if (!isCurrentSync(sequence)) {
            return false;
        }

        if (
            !signerAddress ||
            signerAddress.toLowerCase() !==
                address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account changed. Please reconnect your wallet."
            );
        }

        const latestSession =
            getWalletSession();

        if (
            !latestSession?.connected ||
            !latestSession.walletAddress ||
            latestSession.walletAddress.toLowerCase() !==
                signerAddress.toLowerCase() ||
            Number(latestSession.walletChainId) !==
                Number(CONFIG.chainId)
        ) {
            throw new Error(
                "Wallet session changed during synchronization."
            );
        }

        setWalletState({
            connected: true,
            address: signerAddress,
            provider,
            providerReady: true,
            chainId: actualChainId
        });

        showWalletMessage("", "");

        return true;

    } catch (error) {
        if (!isCurrentSync(sequence)) {
            return false;
        }

        console.error(
            "Wallet session synchronization failed:",
            error
        );

        const session = getWalletSession();

        if (
            session?.connected &&
            session.walletAddress
        ) {
            const provider =
                getWalletProvider();

            setWalletState({
                connected: true,
                address: session.walletAddress,
                provider,
                providerReady: Boolean(provider),
                chainId: session.walletChainId
            });

        } else {
            setWalletState();
        }

        showWalletError(error);

        return false;

    } finally {
        if (isCurrentSync(sequence)) {
            control.walletSyncTask = null;
        }
    }
}

// ============================================================
// DISCONNECT WALLET
// ============================================================

export async function disconnectWallet() {
    ++control.walletSyncSequence;

    control.walletSyncTask = null;

    try {
        if (
            !AppKit?.modal ||
            typeof AppKit.modal.disconnect !== "function"
        ) {
            throw new Error(
                "AppKit disconnect is unavailable. The wallet session was not disconnected."
            );
        }

        await AppKit.modal.disconnect();

        clearWalletSession();

        setWalletState();

        showWalletMessage(
            "Wallet disconnected.",
            "success"
        );

        return true;

    } catch (error) {
        console.error(
            "Wallet disconnection failed:",
            error
        );

        const session = getWalletSession();

        if (
            session?.connected &&
            session.walletAddress
        ) {
            const provider =
                getWalletProvider();

            setWalletState({
                connected: true,
                address: session.walletAddress,
                provider,
                providerReady: Boolean(provider),
                chainId: session.walletChainId
            });
        }

        showWalletError(error);

        return false;
    }
}

// ============================================================
// WALLET LISTENERS
// ============================================================

export function setupWalletController() {
    if (
        typeof control.walletListenersCleanup === "function"
    ) {
        control.walletListenersCleanup();
        control.walletListenersCleanup = null;
    }

    const cleanup = initializeWalletListeners({
        onState: async (session) => {
            if (!session?.address) {
                const currentSession =
                    getWalletSession();

                if (!currentSession?.connected) {
                    ++control.walletSyncSequence;

                    clearWalletSession();
                    setWalletState();

                    showWalletMessage("");

                    return;
                }
            }

            await syncWalletSession(
                session?.address || null
            );
        },

        onAccount: async (account) => {
            if (!account?.address) {
                ++control.walletSyncSequence;

                clearWalletSession();
                setWalletState();

                showWalletMessage("");

                return;
            }

            await syncWalletSession(account.address);
        },

        onNetwork: async (network) => {
            await syncWalletSession();

            const chainId =
                Number(network?.chainId);

            if (
                chainId &&
                chainId !== Number(CONFIG.chainId)
            ) {
                showWalletMessage(
                    "Please switch your wallet to the configured network.",
                    "error"
                );
            }
        },

        onProvider: async (result) => {
            if (result?.error) {
                console.error(
                    "Wallet provider initialization failed:",
                    result.error
                );

                showWalletError(result.error);

                return;
            }

            if (!result?.provider) {
                const session =
                    getWalletSession();

                if (!session?.connected) {
                    ++control.walletSyncSequence;

                    clearWalletSession();
                    setWalletState();
                }

                return;
            }

            await syncWalletSession();
        }
    });

    control.walletListenersCleanup = cleanup;

    return cleanup;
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
