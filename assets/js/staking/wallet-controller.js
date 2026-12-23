
import { modal } from "https://josjis.dev/web3/web3-config.js";

import { CONFIG } from "../../../modules/config.js";

import {
    getErrorMessage
} from "../../../modules/helpers.js";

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

const EXPECTED_CHAIN_ID = Number(CONFIG.chainId);

export function createWalletController({
    startDashboardRefresh,
    clearDashboard,
    renderPositions,
    updateStakeEstimate
} = {}) {
    function isAvailable(callback) {
        return typeof callback === "function";
    }

    function isValidAddress(address) {
        return (
            typeof address === "string" &&
            /^0x[a-fA-F0-9]{40}$/.test(address)
        );
    }

    function isCurrentWalletSession(
        sequence,
        address,
        chainId
    ) {
        if (sequence !== control.walletSyncSequence) {
            return false;
        }

        const latestAddress = modal?.getAddress?.();
        const latestChainId = Number(
            modal?.getChainId?.()
        );

        return Boolean(
            isValidAddress(latestAddress) &&
            latestAddress.toLowerCase() ===
                address.toLowerCase() &&
            latestChainId === chainId
        );
    }

    function refreshDashboard() {
        if (isAvailable(startDashboardRefresh)) {
            startDashboardRefresh();
        }
    }

    function clearWalletUI() {
        control.walletSyncSequence++;
        control.dashboardRefreshSequence++;
        control.durationRequestSequence++;

        control.dashboardRefreshPending = false;
        control.walletSyncPending = false;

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

        setMessage(
            elements.stakeMessage,
            ""
        );

        if (elements.selectedRewardRate) {
            elements.selectedRewardRate.textContent = "0%";
        }

        if (isAvailable(updateStakeEstimate)) {
            updateStakeEstimate();
        }

        updateActionButtons();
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
            const chainId = Number(modal.getChainId());

            if (!address) {
                clearWalletUI();
                return;
            }

            if (!isValidAddress(address)) {
                throw new Error(
                    "AppKit returned an invalid wallet address."
                );
            }

            if (!Number.isSafeInteger(chainId)) {
                throw new Error(
                    "Unable to determine the wallet network."
                );
            }

            const previousAddress = state.walletAddress;

            const accountChanged = Boolean(
                previousAddress &&
                previousAddress.toLowerCase() !==
                    address.toLowerCase()
            );

            const networkChanged =
                state.chainId !== null &&
                state.chainId !== chainId;

            if (accountChanged || networkChanged) {
                control.dashboardRefreshSequence++;
                control.durationRequestSequence++;

                control.dashboardRefreshPending = false;

                state.walletProvider = null;
                state.providerReady = false;

                state.positions = [];
                state.positionsLoading = false;
                state.refreshing = false;

                state.durationRewardBps = 0n;

                clearWalletSession();

                if (isAvailable(renderPositions)) {
                    renderPositions([]);
                }
            }

            state.connected = true;
            state.walletAddress = address;
            state.chainId = chainId;

            setWalletUI(true, address);

            if (chainId !== EXPECTED_CHAIN_ID) {
                state.walletProvider = null;
                state.providerReady = false;

                clearWalletSession();

                setMessage(
                    elements.stakingMessage,
                    "Please switch your wallet to Polygon Mainnet.",
                    "warning"
                );

                updateActionButtons();

                refreshDashboard();

                return;
            }

            if (
                !accountChanged &&
                !networkChanged &&
                state.providerReady &&
                state.walletProvider
            ) {
                refreshDashboard();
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

            if (!signer || typeof signer.getAddress !== "function") {
                throw new Error(
                    "Wallet signer is unavailable."
                );
            }

            const signerAddress = await signer.getAddress();

            if (
                !isCurrentWalletSession(
                    sequence,
                    address,
                    chainId
                )
            ) {
                control.walletSyncPending = true;
                return;
            }

            if (
                !isValidAddress(signerAddress) ||
                signerAddress.toLowerCase() !==
                    address.toLowerCase()
            ) {
                throw new Error(
                    "Signer address does not match the connected wallet."
                );
            }

            const provider = getWalletProvider();

            if (!provider) {
                throw new Error(
                    "Wallet provider is unavailable."
                );
            }

            if (
                !isCurrentWalletSession(
                    sequence,
                    address,
                    chainId
                )
            ) {
                control.walletSyncPending = true;
                return;
            }

            state.walletProvider = provider;
            state.providerReady = true;

            setMessage(
                elements.stakingMessage,
                "Wallet connected. Transaction signer ready.",
                "success"
            );

            updateActionButtons();

            refreshDashboard();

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
                refreshDashboard();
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

        const cleanup = initializeWalletListeners({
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
                } else {
                    state.walletProvider = null;
                    state.providerReady = false;
                }

                updateActionButtons();

                void syncAppKitWallet();
            }
        });

        if (typeof cleanup === "function") {
            control.walletListenersCleanup = cleanup;
        } else {
            console.warn(
                "Wallet listener cleanup function is unavailable."
            );
        }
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
