
import { modal } from "https://josjis.dev/web3/web3-config.js";

import { CONFIG } from "../../../modules/config.js";
import { getErrorMessage } from "../../../modules/helpers.js";

import {
    initializeWalletListeners,
    clearWalletSession,
    getWalletSigner,
    getWalletProvider
} from "../../../modules/wallet.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setMessage,
    setWalletUI,
    updateActionButtons
} from "./ui.js";

export function createWalletController({
    startDashboardRefresh,
    clearDashboard,
    renderPositions,
    updateStakeEstimate
} = {}) {
    function isAvailable(callback) {
        return typeof callback === "function";
    }

    function clearWalletUI() {
        control.walletSyncSequence++;
        control.dashboardRefreshSequence++;
        control.durationRequestSequence++;

        control.dashboardRefreshPending = false;

        state.walletAddress = null;
        state.walletProvider = null;

        state.connected = false;
        state.providerReady = false;

        state.chainId = null;

        state.refreshing = false;
        state.positionsLoading = false;

        state.positions = [];
        state.durationRewardBps = 0n;

        clearWalletSession();

        setWalletUI(false);

        if (isAvailable(clearDashboard)) {
            clearDashboard({
                totalStaked: elements.totalStaked,
                balance: elements.availableBalance,
                availableRewards: elements.pendingRewards,
                totalPositions: elements.activePositions
            });
        }

        if (isAvailable(renderPositions)) {
            renderPositions([]);
        }

        setMessage(
            elements.stakingMessage,
            "Connect your wallet to continue."
        );

        setMessage(elements.stakeMessage, "");

        if (elements.selectedRewardRate) {
            elements.selectedRewardRate.textContent = "0%";
        }

        if (isAvailable(updateStakeEstimate)) {
            updateStakeEstimate();
        }

        updateActionButtons();
    }

    function isCurrentWalletSession(sequence, address, chainId) {
        if (sequence !== control.walletSyncSequence) {
            return false;
        }

        const latestAddress = modal?.getAddress?.();
        const latestChainId = Number(modal?.getChainId?.());

        return Boolean(
            latestAddress &&
            typeof latestAddress === "string" &&
            latestAddress.toLowerCase() === address.toLowerCase() &&
            latestChainId === chainId
        );
    }

    async function performWalletSync() {
        const sequence = ++control.walletSyncSequence;

        try {
            if (
                !modal ||
                typeof modal.getAddress !== "function" ||
                typeof modal.getChainId !== "function"
            ) {
                throw new Error(
                    "AppKit account information is unavailable."
                );
            }

            const address = modal.getAddress();
            const chainId = modal.getChainId();

            if (!address) {
                clearWalletUI();
                return;
            }

            if (
                typeof address !== "string" ||
                !/^0x[a-fA-F0-9]{40}$/.test(address)
            ) {
                throw new Error(
                    "AppKit returned an invalid wallet address."
                );
            }

            const normalizedAddress = address;
            const normalizedChainId = Number(chainId);

            if (!Number.isSafeInteger(normalizedChainId)) {
                throw new Error(
                    "Unable to determine the wallet network."
                );
            }

            const previousAddress = state.walletAddress;

            const accountChanged = Boolean(
                previousAddress &&
                previousAddress.toLowerCase() !==
                    normalizedAddress.toLowerCase()
            );

            const networkChanged =
                state.chainId !== null &&
                state.chainId !== normalizedChainId;

            if (accountChanged || networkChanged) {
                control.dashboardRefreshSequence++;
                control.durationRequestSequence++;

                state.positions = [];
                state.positionsLoading = false;
                state.refreshing = false;
                state.durationRewardBps = 0n;

                if (isAvailable(renderPositions)) {
                    renderPositions([]);
                }
            }

            state.connected = true;
            state.walletAddress = normalizedAddress;
            state.chainId = normalizedChainId;

            setWalletUI(true, normalizedAddress);

            if (normalizedChainId !== CONFIG.chainId) {
                state.walletProvider = null;
                state.providerReady = false;

                clearWalletSession();

                setMessage(
                    elements.stakingMessage,
                    "Please switch your wallet to Polygon Mainnet.",
                    "warning"
                );

                updateActionButtons();

                if (isAvailable(startDashboardRefresh)) {
                    startDashboardRefresh();
                }

                return;
            }

            if (
                !accountChanged &&
                !networkChanged &&
                state.providerReady &&
                state.walletProvider
            ) {
                if (isAvailable(startDashboardRefresh)) {
                    startDashboardRefresh();
                }

                return;
            }

            state.providerReady = false;
            state.walletProvider = null;

            updateActionButtons();

            setMessage(
                elements.stakingMessage,
                "Checking transaction signer..."
            );

            const signer = await getWalletSigner();
            const signerAddress = await signer.getAddress();

            if (
                !isCurrentWalletSession(
                    sequence,
                    normalizedAddress,
                    normalizedChainId
                )
            ) {
                control.walletSyncPending = true;
                return;
            }

            if (
                typeof signerAddress !== "string" ||
                signerAddress.toLowerCase() !==
                    normalizedAddress.toLowerCase()
            ) {
                throw new Error(
                    "Signer address does not match the connected wallet."
                );
            }

            state.walletProvider =
                getWalletProvider() ||
                signer.provider ||
                signer;

            state.providerReady = true;

            setMessage(
                elements.stakingMessage,
                "Wallet connected. Transaction signer ready.",
                "success"
            );

            updateActionButtons();

            if (isAvailable(startDashboardRefresh)) {
                startDashboardRefresh();
            }

        } catch (error) {
            console.error(
                "AppKit wallet synchronization error:",
                error
            );

            if (sequence !== control.walletSyncSequence) {
                return;
            }

            state.walletProvider = null;
            state.providerReady = false;

            clearWalletSession();

            updateActionButtons();

            setMessage(
                elements.stakingMessage,
                getErrorMessage(error),
                "error"
            );

            if (state.connected && state.walletAddress) {
                if (isAvailable(startDashboardRefresh)) {
                    startDashboardRefresh();
                }
            }
        }
    }

    function syncAppKitWallet() {
        control.walletSyncPending = true;

        if (control.walletSyncTask) {
            return control.walletSyncTask;
        }

        control.walletSyncTask = (async () => {
            while (control.walletSyncPending) {
                control.walletSyncPending = false;

                await performWalletSync();
            }
        })().finally(() => {
            control.walletSyncTask = null;

            if (control.walletSyncPending) {
                void syncAppKitWallet();
            }
        });

        return control.walletSyncTask;
    }

    function setupWalletListeners() {
        if (control.walletListenersCleanup) {
            return;
        }

        control.walletListenersCleanup =
            initializeWalletListeners({
                onState: () => {
                    void syncAppKitWallet();
                },

                onAccount: () => {
                    void syncAppKitWallet();
                },

                onNetwork: () => {
                    void syncAppKitWallet();
                },

                onProvider: ({ provider, error } = {}) => {
                    if (error) {
                        console.error(
                            "Wallet provider update error:",
                            error
                        );
                    }

                    if (provider) {
                        state.walletProvider = provider;
                    }

                    state.providerReady = false;

                    updateActionButtons();

                    void syncAppKitWallet();
                }
            });
    }

    function connectWallet() {
        if (control.walletConnectTask) {
            return control.walletConnectTask;
        }

        control.walletConnectTask = (async () => {
            try {
                if (!modal || typeof modal.open !== "function") {
                    throw new Error(
                        "Wallet connection modal is unavailable."
                    );
                }

                setMessage(
                    elements.stakingMessage,
                    "Opening wallet connection..."
                );

                await modal.open();

                await syncAppKitWallet();

            } catch (error) {
                console.error(
                    "Wallet connection error:",
                    error
                );

                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );

            } finally {
                control.walletConnectTask = null;
            }
        })();

        return control.walletConnectTask;
    }

    return {
        clearWalletUI,
        performWalletSync,
        syncAppKitWallet,
        setupWalletListeners,
        connectWallet
    };
}
