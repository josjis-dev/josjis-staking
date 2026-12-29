/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/form-controller.js
 * Description: Manages staking form input and reward estimation.
 *
 * Responsibilities:
 * - Validate and process staking form values.
 * - Update staking amount and duration estimates.
 * - Synchronize form controls with wallet and contract state.
 *
 * Dependencies:
 * - ../../../modules/helpers.js
 * - ../../../modules/config.js
 * - ../../../modules/contracts.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - createFormController
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import {
    formatJJS,
    formatJJSInput,
    parseJJS,
    getErrorMessage
} from "../../../modules/helpers.js";

import {
    CONFIG
} from "../../../modules/config.js";

import {
    getDurationConfig,
    getJJSBalance
} from "../../../modules/contracts.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setMessage,
    updateActionButtons
} from "./ui.js";

export function createFormController({
    isActiveWallet
} = {}) {
    function updateStakeEstimate() {
        if (!elements.estimatedReward) {
            return;
        }

        try {
            const amount =
                elements.stakeAmount?.value?.trim() || "0";

            const parsedAmount = parseJJS(amount);

            if (parsedAmount <= 0n || state.durationRewardBps <= 0n) {
                elements.estimatedReward.textContent = "0";
                return;
            }

            const reward =
                parsedAmount *
                state.durationRewardBps /
                10000n;

            elements.estimatedReward.textContent =
                formatJJS(reward);

        } catch {
            elements.estimatedReward.textContent = "0";
        }
    }

    async function updateDurationInfo() {
        if (!elements.stakeDuration) {
            return;
        }

        const requestSequence =
            ++control.durationRequestSequence;

        const duration = elements.stakeDuration.value;

        if (!duration || !state.contractReady) {
            state.durationRewardBps = 0n;

            if (elements.selectedRewardRate) {
                elements.selectedRewardRate.textContent = "0%";
            }

            updateStakeEstimate();

            return;
        }

        try {
            const config = await getDurationConfig(duration);

            if (
                requestSequence !==
                control.durationRequestSequence
            ) {
                return;
            }

            if (!config || !config.enabled) {
                state.durationRewardBps = 0n;

                if (elements.selectedRewardRate) {
                    elements.selectedRewardRate.textContent = "0%";
                }

                setMessage(
                    elements.stakeMessage,
                    "This staking duration is unavailable.",
                    "warning"
                );

                updateStakeEstimate();

                return;
            }

            state.durationRewardBps =
                BigInt(config.rewardBps);

            if (elements.selectedRewardRate) {
                const rate =
                    Number(config.rewardBps) / 100;

                elements.selectedRewardRate.textContent =
                    `${rate.toFixed(2)}%`;
            }

            setMessage(elements.stakeMessage, "");

            updateStakeEstimate();

        } catch (error) {
            if (
                requestSequence !==
                control.durationRequestSequence
            ) {
                return;
            }

            console.error(
                "Duration configuration error:",
                error
            );

            state.durationRewardBps = 0n;

            if (elements.selectedRewardRate) {
                elements.selectedRewardRate.textContent = "0%";
            }

            setMessage(
                elements.stakeMessage,
                getErrorMessage(error),
                "error"
            );

            updateStakeEstimate();
        }
    }

    async function handleMaxAmount() {
        if (state.busy || state.refreshing) {
            return;
        }

        if (!state.connected || !state.walletAddress) {
            setMessage(
                elements.stakeMessage,
                "Connect your wallet first.",
                "error"
            );

            return;
        }

        if (
            !state.providerReady ||
            !state.contractReady ||
            state.chainId !== Number(CONFIG.chainId)
        ) {
            setMessage(
                elements.stakeMessage,
                "Wallet or staking contract is not ready.",
                "error"
            );

            return;
        }

        if (state.stakingPaused) {
            setMessage(
                elements.stakeMessage,
                "Staking is currently paused.",
                "warning"
            );

            return;
        }

        const walletAddress = state.walletAddress;
        const walletSequence = control.walletSyncSequence;

        try {
            const balance = await getJJSBalance(walletAddress);

            const walletStillActive =
                walletSequence === control.walletSyncSequence &&
                (
                    typeof isActiveWallet === "function"
                        ? isActiveWallet(walletAddress)
                        : Boolean(
                            state.connected &&
                            state.walletAddress &&
                            state.walletAddress.toLowerCase() ===
                                walletAddress.toLowerCase()
                        )
                );

            if (!walletStillActive) {
                return;
            }

            if (elements.stakeAmount) {
                elements.stakeAmount.value =
                    formatJJSInput(balance);
            }

            updateStakeEstimate();

            setMessage(elements.stakeMessage, "");

        } catch (error) {
            console.error(
                "Max balance error:",
                error
            );

            setMessage(
                elements.stakeMessage,
                getErrorMessage(error),
                "error"
            );
        }
    }

    function handleAmountInput() {
        updateStakeEstimate();
    }

    function resetForm() {
        control.durationRequestSequence++;

        state.durationRewardBps = 0n;

        if (elements.stakeAmount) {
            elements.stakeAmount.value = "";
        }

        if (elements.selectedRewardRate) {
            elements.selectedRewardRate.textContent = "0%";
        }

        if (elements.estimatedReward) {
            elements.estimatedReward.textContent = "0";
        }

        setMessage(elements.stakeMessage, "");

        updateActionButtons();
    }

    return {
        updateStakeEstimate,
        updateDurationInfo,
        handleMaxAmount,
        handleAmountInput,
        resetForm
    };
}
