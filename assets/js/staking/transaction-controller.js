/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/transaction-controller.js
 * Description: Coordinates staking transaction workflows and user feedback.
 *
 * Responsibilities:
 * - Handle token approval and staking transactions.
 * - Handle principal withdrawal and reward claiming.
 * - Refresh application data and report transaction outcomes.
 *
 * Dependencies:
 * - https://code.josjis.dev/core/public/appkit.js
 * - ../../../modules/config.js
 * - ../../../modules/helpers.js
 * - ../../../modules/wallet.js
 * - ../../../modules/staking-actions.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - createTransactionController
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import {
    AppKit
} from "https://code.josjis.dev/core/public/appkit.js";

import { CONFIG } from "../../../modules/config.js";

import {
    parseJJS,
    getErrorMessage
} from "../../../modules/helpers.js";

import {
    getWalletSigner,
    getWalletProvider
} from "../../../modules/wallet.js";

import {
    approveJJS,
    stakeJJS,
    withdrawPrincipal,
    claimReward
} from "../../../modules/staking-actions.js";

import { elements } from "./dom.js";
import { state } from "./state.js";

import {
    setMessage,
    setButtonLoading,
    updateActionButtons
} from "./ui.js";

export function createTransactionController({
    refreshAll,
    updateStakeEstimate,
    isActiveWallet
} = {}) {
    function validateActiveWallet(address) {
        if (
            typeof address !== "string" ||
            !address.trim()
        ) {
            return false;
        }

        if (typeof isActiveWallet === "function") {
            return Boolean(isActiveWallet(address));
        }

        return Boolean(
            state.connected &&
            state.walletAddress &&
            state.walletAddress.toLowerCase() ===
                address.toLowerCase()
        );
    }

    async function requireTransactionReady({
        requireActiveStaking = false
    } = {}) {
        if (
            !state.connected ||
            !state.walletAddress
        ) {
            throw new Error(
                "Connect your wallet first."
            );
        }

        if (
            !state.providerReady ||
            !state.walletProvider
        ) {
            throw new Error(
                "Transaction provider is unavailable. Reconnect your wallet."
            );
        }

        if (
            Number(state.chainId) !==
            Number(CONFIG.chainId)
        ) {
            throw new Error(
                "Please switch your wallet to the configured network."
            );
        }

        if (!state.contractReady) {
            throw new Error(
                "Staking contract is not ready."
            );
        }

        if (
            requireActiveStaking &&
            state.stakingPaused
        ) {
            throw new Error(
                "Staking is currently paused."
            );
        }

        const expectedAddress =
            state.walletAddress;

        const provider =
            getWalletProvider();

        if (!provider) {
            throw new Error(
                "Wallet provider is unavailable."
            );
        }

        const signer =
            await getWalletSigner();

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
                expectedAddress.toLowerCase()
        ) {
            throw new Error(
                "Wallet signer does not match the connected account."
            );
        }

        if (!validateActiveWallet(signerAddress)) {
            throw new Error(
                "Connected wallet has changed."
            );
        }

        if (
            !AppKit?.modal ||
            typeof AppKit.modal.getAddress !== "function" ||
            typeof AppKit.modal.getChainId !== "function"
        ) {
            throw new Error(
                "Wallet session information is unavailable."
            );
        }

        const latestAddress =
            AppKit.modal.getAddress();

        const latestChainId =
            Number(AppKit.modal.getChainId());

        if (
            !latestAddress ||
            latestAddress.toLowerCase() !==
                expectedAddress.toLowerCase()
        ) {
            throw new Error(
                "Wallet account changed. Please reconnect your wallet."
            );
        }

        if (
            latestChainId !==
            Number(CONFIG.chainId)
        ) {
            throw new Error(
                "Please switch your wallet to the configured network."
            );
        }

        if (!validateActiveWallet(expectedAddress)) {
            throw new Error(
                "Connected wallet has changed."
            );
        }

        return {
            address: expectedAddress,
            signer,
            provider
        };
    }

    async function handleStake() {
        if (state.busy) {
            return;
        }

        state.busy = true;

        const originalText =
            elements.stakeBtn?.textContent ||
            "Approve & Stake JJS";

        setButtonLoading(
            elements.stakeBtn,
            true,
            originalText
        );

        updateActionButtons();

        try {
            await requireTransactionReady({
                requireActiveStaking: true
            });

            const amount =
                elements.stakeAmount?.value?.trim();

            const duration =
                elements.stakeDuration?.value;

            if (!amount || !duration) {
                throw new Error(
                    "Enter an amount and select a duration."
                );
            }

            const parsedAmount =
                parseJJS(amount);

            if (parsedAmount <= 0n) {
                throw new Error(
                    "Amount must be greater than zero."
                );
            }

            if (state.durationRewardBps <= 0n) {
                throw new Error(
                    "The selected staking duration is unavailable."
                );
            }

            setMessage(
                elements.stakeMessage,
                "Checking JJS allowance..."
            );

            const approval =
                await approveJJS(amount);

            if (!approval?.approved) {
                throw new Error(
                    "JJS approval was not completed."
                );
            }

            if (!approval.alreadyApproved) {
                setMessage(
                    elements.stakeMessage,
                    "Approval confirmed. Preparing staking transaction...",
                    "success"
                );
            }

            await requireTransactionReady({
                requireActiveStaking: true
            });

            setMessage(
                elements.stakeMessage,
                "Please confirm the staking transaction in your wallet."
            );

            const result =
                await stakeJJS(
                    amount,
                    duration
                );

            setMessage(
                elements.stakeMessage,
                result?.positionId !== null &&
                result?.positionId !== undefined
                    ? `Staking successful. Position #${result.positionId.toString()}`
                    : "Staking successful.",
                "success"
            );

            if (elements.stakeAmount) {
                elements.stakeAmount.value = "";
            }

            if (
                typeof updateStakeEstimate === "function"
            ) {
                updateStakeEstimate();
            }

            if (typeof refreshAll === "function") {
                await refreshAll();
            }

        } catch (error) {
            console.error(
                "Approve and stake error:",
                error
            );

            setMessage(
                elements.stakeMessage,
                getErrorMessage(error),
                "error"
            );

        } finally {
            state.busy = false;

            if (elements.stakeBtn) {
                elements.stakeBtn.textContent =
                    "Approve & Stake JJS";
            }

            updateActionButtons();
        }
    }

    async function handlePositionAction(
        action,
        positionId,
        button
    ) {
        if (state.busy) {
            return;
        }

        if (
            !["withdraw", "claim"].includes(action)
        ) {
            setMessage(
                elements.stakingMessage,
                "Unknown position action.",
                "error"
            );

            return;
        }

        if (
            positionId === null ||
            positionId === undefined ||
            !/^\d+$/.test(String(positionId))
        ) {
            setMessage(
                elements.stakingMessage,
                "Invalid staking position ID.",
                "error"
            );

            return;
        }

        state.busy = true;

        const originalText =
            button?.textContent || "";

        if (button) {
            button.disabled = true;
            button.textContent = "Please wait...";
        }

        updateActionButtons();

        try {
            await requireTransactionReady();

            if (action === "withdraw") {
                setMessage(
                    elements.stakingMessage,
                    `Withdrawing principal from position #${positionId}...`
                );

                await withdrawPrincipal(positionId);

                setMessage(
                    elements.stakingMessage,
                    "Principal withdrawal successful.",
                    "success"
                );

            } else {
                setMessage(
                    elements.stakingMessage,
                    `Claiming reward from position #${positionId}...`
                );

                await claimReward(positionId);

                setMessage(
                    elements.stakingMessage,
                    "Reward claim successful.",
                    "success"
                );
            }

            if (typeof refreshAll === "function") {
                await refreshAll();
            }

        } catch (error) {
            console.error(
                "Position action error:",
                error
            );

            setMessage(
                elements.stakingMessage,
                getErrorMessage(error),
                "error"
            );

        } finally {
            state.busy = false;

            if (button) {
                button.textContent = originalText;
            }

            updateActionButtons();
        }
    }

    return {
        requireTransactionReady,
        handleStake,
        handlePositionAction
    };
}
