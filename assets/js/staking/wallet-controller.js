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
    modal
} from "https://josjis.dev/assets/js/core/appkit-manager.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";
import {
    setWalletUI,
    updateActionButtons
} from "./ui.js";

let walletSyncSequence = 0;
let walletListenersCleanup = null;

function setWalletState({
    connected = false,
    address = null,
    provider = null,
    providerReady = false,
    chainId = null
} = {}) {
    state.connected = Boolean(connected);
    state.walletAddress = address || null;
    state.walletProvider = provider || null;
    state.providerReady = Boolean(providerReady);
    state.chainId = chainId === null
        ? null
        : Number(chainId);

    setWalletUI(
        state.connected,
        state.walletAddress
    );

    updateActionButtons();
}

function showWalletError(error) {
    if (elements.stakingMessage) {
        elements.stakingMessage.textContent =
            getErrorMessage(error);
    }
}

export async function connectWallet() {
    try {
        if (
            !modal ||
            typeof modal.open !== "function"
        ) {
            throw new Error(
                "Wallet connection service is unavailable."
            );
        }

        await modal.open({
            view: "Connect"
        });

        await syncWalletSession();

    } catch (error) {
        console.error(
            "Wallet connection failed:",
            error
        );

        showWalletError(error);
    }
}

export async function syncWalletSession(account = null) {
    const sequence = ++walletSyncSequence;

    try {
        const session = getWalletSession();

        if (!session?.connected || !session.walletAddress) {
            if (sequence === walletSyncSequence) {
                setWalletState();
            }

            return false;
        }

        const address =
            account ||
            session.walletAddress;

        const provider =
            getWalletProvider() ||
            session.walletProvider;

        if (sequence !== walletSyncSequence) {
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

            return false;
        }

        const chainId = Number(
            session.walletChainId
        );

        setWalletState({
            connected: true,
            address,
            provider,
            providerReady: true,
            chainId
        });

        if (chainId !== Number(CONFIG.chainId)) {
            if (elements.stakingMessage) {
                elements.stakingMessage.textContent =
                    "Please switch your wallet to Polygon Mainnet.";
            }

            return false;
        }

        const browserProvider =
            await createBrowserProvider();

        if (sequence !== walletSyncSequence) {
            return false;
        }

        const network =
            await browserProvider.getNetwork();

        const actualChainId =
            Number(network.chainId);

        if (actualChainId !== Number(CONFIG.chainId)) {
            setWalletState({
                connected: true,
                address,
                provider,
                providerReady: true,
                chainId: actualChainId
            });

            if (elements.stakingMessage) {
                elements.stakingMessage.textContent =
                    "Please switch your wallet to Polygon Mainnet.";
            }

            return false;
        }

        const signer = await getWalletSigner();

        if (sequence !== walletSyncSequence) {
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

        if (
            !signerAddress ||
            signerAddress.toLowerCase() !==
                address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account changed. Please reconnect your wallet."
            );
        }

        setWalletState({
            connected: true,
            address: signerAddress,
            provider,
            providerReady: true,
            chainId: actualChainId
        });

        if (elements.stakingMessage) {
            elements.stakingMessage.textContent = "";
        }

        if (typeof state.refreshData === "function") {
            await state.refreshData();
        }

        return true;

    } catch (error) {
        if (sequence !== walletSyncSequence) {
            return false;
        }

        console.error(
            "Wallet session synchronization failed:",
            error
        );

        const session = getWalletSession();

        if (session?.connected && session.walletAddress) {
            setWalletState({
                connected: true,
                address: account || session.walletAddress,
                provider: getWalletProvider(),
                providerReady: Boolean(
                    getWalletProvider()
                ),
                chainId: session.walletChainId
            });
        } else {
            setWalletState();
        }

        showWalletError(error);

        return false;
    }
}

export function disconnectWallet() {
    walletSyncSequence++;

    try {
        clearWalletSession();
    } catch (error) {
        console.error(
            "Wallet session cleanup failed:",
            error
        );
    }

    setWalletState();

    if (elements.stakingMessage) {
        elements.stakingMessage.textContent = "";
    }
}

export function setupWalletController() {
    if (typeof walletListenersCleanup === "function") {
        walletListenersCleanup();
        walletListenersCleanup = null;
    }

    walletListenersCleanup = initializeWalletListeners({
        onState: async (session) => {
            if (!session?.address) {
                const currentSession = getWalletSession();

                if (!currentSession?.connected) {
                    disconnectWallet();
                    return;
                }
            }

            await syncWalletSession(
                session?.address || null
            );
        },

        onAccount: async (account) => {
            if (!account?.address) {
                disconnectWallet();
                return;
            }

            await syncWalletSession(account.address);
        },

        onNetwork: async (network) => {
            await syncWalletSession();

            const chainId = Number(network?.chainId);

            if (
                chainId &&
                chainId !== Number(CONFIG.chainId) &&
                elements.stakingMessage
            ) {
                elements.stakingMessage.textContent =
                    "Please switch your wallet to Polygon Mainnet.";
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
                disconnectWallet();
                return;
            }

            await syncWalletSession();
        }
    });

    control.walletListenersCleanup =
        walletListenersCleanup;

    return walletListenersCleanup;
}

export function destroyWalletController() {
    walletSyncSequence++;

    if (typeof walletListenersCleanup === "function") {
        walletListenersCleanup();
        walletListenersCleanup = null;
    }

    control.walletListenersCleanup = null;
}
