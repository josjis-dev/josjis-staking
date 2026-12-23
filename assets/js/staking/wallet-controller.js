import { CONFIG } from "../../../modules/config.js";
import { getErrorMessage } from "../../../modules/helpers.js";

import {
    getWalletSigner,
    getWalletProvider,
    initializeWalletListeners,
    clearWalletSession
} from "../../../modules/wallet.js";

import {
    modal
} from "https://josjis.dev/assets/js/core/appkit-manager.js";

import { elements } from "./dom.js";
import { state } from "./state.js";
import { setWalletUI, updateActionButtons } from "./ui.js";

let walletSyncSequence = 0;

export async function connectWallet() {
    try {
        if (!modal || typeof modal.open !== "function") {
            throw new Error("Wallet connection service is unavailable.");
        }

        await modal.open({
            view: "Connect"
        });
    } catch (error) {
        console.error("Wallet connection failed:", error);
        setWalletUI(false);
        updateActionButtons();

        if (elements.stakingMessage) {
            elements.stakingMessage.textContent = getErrorMessage(error);
        }
    }
}

export async function syncWalletSession(account = null) {
    const sequence = ++walletSyncSequence;

    try {
        const signer = await getWalletSigner();
        const provider = await getWalletProvider();

        if (sequence !== walletSyncSequence) return;

        if (!signer || !provider) {
            await disconnectWallet();
            return;
        }

        const address = account || await signer.getAddress();

        if (!address) {
            await disconnectWallet();
            return;
        }

        const network = await provider.getNetwork();

        if (sequence !== walletSyncSequence) return;

        state.walletAddress = address;
        state.walletConnected = true;
        state.providerReady = true;
        state.chainId = Number(network.chainId);

        setWalletUI(true, address);
        updateActionButtons();

        if (state.chainId !== Number(CONFIG.chainId)) {
            state.networkCorrect = false;

            if (elements.stakingMessage) {
                elements.stakingMessage.textContent =
                    "Please switch to the supported network.";
            }

            updateActionButtons();
            return;
        }

        state.networkCorrect = true;
        updateActionButtons();

        if (typeof state.refreshData === "function") {
            await state.refreshData();
        }
    } catch (error) {
        if (sequence !== walletSyncSequence) return;

        console.error("Wallet session synchronization failed:", error);

        state.walletConnected = false;
        state.providerReady = false;
        state.networkCorrect = false;

        setWalletUI(false);
        updateActionButtons();
    }
}

export async function disconnectWallet() {
    walletSyncSequence++;

    try {
        await clearWalletSession();
    } catch (error) {
        console.error("Wallet disconnection failed:", error);
    }

    state.walletAddress = null;
    state.walletConnected = false;
    state.providerReady = false;
    state.networkCorrect = false;

    setWalletUI(false);
    updateActionButtons();
}

export function setupWalletController() {
    initializeWalletListeners({
        onConnect: async (account) => {
            await syncWalletSession(account);
        },

        onDisconnect: async () => {
            await disconnectWallet();
        },

        onAccountChanged: async (account) => {
            if (!account) {
                await disconnectWallet();
                return;
            }

            await syncWalletSession(account);
        },

        onChainChanged: async () => {
            await syncWalletSession();
        }
    });
}
