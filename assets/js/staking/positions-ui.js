/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/positions-ui.js
 * Description: Renders staking positions and their available actions.
 *
 * Responsibilities:
 * - Build and update staking position interface elements.
 * - Display position timing and status information.
 * - Synchronize position actions with wallet and application state.
 *
 * Dependencies:
 * - ../../../modules/config.js
 * - ../../../modules/helpers.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - createPositionsUI
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import { CONFIG } from "../../../modules/config.js";

import {
    formatCountdown
} from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import { updateActionButtons } from "./ui.js";

const EXPECTED_CHAIN_ID = Number(CONFIG.chainId);

function isWalletReady() {
    return (
        state.connected &&
        state.providerReady &&
        state.contractReady &&
        Number(state.chainId) === EXPECTED_CHAIN_ID
    );
}

function createTextElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    element.textContent = text ?? "";

    return element;
}

export function createPositionsUI() {
    function createActionButton(
        action,
        positionId,
        label
    ) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.dataset.action = action;
        button.dataset.positionId = String(positionId);

        button.disabled = (
            !isWalletReady() ||
            state.busy ||
            state.refreshing
        );

        return button;
    }

    function createPositionElement(position) {
        if (
            !position ||
            position.id === undefined ||
            position.amount === undefined ||
            position.reward === undefined
        ) {
            throw new Error("Invalid staking position data.");
        }

        const card = document.createElement("article");

        card.className = "position-card";
        card.dataset.positionId = String(position.id);

        const title = createTextElement(
            "h3",
            "position-title",
            `Position #${position.id}`
        );

        const amount = createTextElement(
            "p",
            "position-amount",
            `Staked: ${position.amountFormatted} JJS`
        );

        const reward = createTextElement(
            "p",
            "position-reward",
            `Reward: ${position.rewardFormatted} JJS`
        );

        const unlock = createTextElement(
            "p",
            "position-unlock",
            `Unlock: ${position.unlockDate}`
        );

        const countdown = createTextElement(
            "p",
            "position-countdown",
            position.countdown || ""
        );

        countdown.dataset.unlockTime =
            String(position.unlockTime);

        const principalStatus = position.principalWithdrawn
            ? "Principal withdrawn"
            : position.unlocked
                ? "Ready to withdraw"
                : "Locked";

        const status = createTextElement(
            "p",
            "position-status",
            principalStatus
        );

        const rewardStatusText = position.rewardClaimed
            ? "Reward claimed"
            : BigInt(position.reward) > 0n
                ? "Reward available"
                : "No reward";

        const rewardStatus = createTextElement(
            "p",
            "position-reward-status",
            rewardStatusText
        );

        const actions = document.createElement("div");
        actions.className = "position-actions";

        if (position.canWithdraw) {
            actions.appendChild(
                createActionButton(
                    "withdraw",
                    position.id,
                    "Withdraw Principal"
                )
            );
        }

        if (position.canClaim) {
            actions.appendChild(
                createActionButton(
                    "claim",
                    position.id,
                    "Claim Reward"
                )
            );
        }

        card.append(
            title,
            amount,
            reward,
            unlock,
            countdown,
            status,
            rewardStatus,
            actions
        );

        return card;
    }

    function renderEmptyState() {
        if (!elements.positionsContainer) {
            return;
        }

        const empty = document.createElement("p");

        empty.className = "positions-empty";

        if (!state.connected) {
            empty.textContent =
                "Connect your wallet to view positions.";

        } else if (state.positionsLoading) {
            empty.textContent =
                "Loading staking positions...";

        } else {
            empty.textContent =
                "No staking positions found.";
        }

        elements.positionsContainer.replaceChildren(empty);
    }

    function renderPositions(positions = state.positions) {
        if (!elements.positionsContainer) {
            return;
        }

        if (!Array.isArray(positions) || positions.length === 0) {
            renderEmptyState();
            updateActionButtons();
            updateCountdowns();
            return;
        }

        const fragment = document.createDocumentFragment();

        for (const position of positions) {
            fragment.appendChild(
                createPositionElement(position)
            );
        }

        elements.positionsContainer.replaceChildren(fragment);

        updateCountdowns();
        updateActionButtons();
    }

    function updateCountdowns() {
        if (!elements.positionsContainer) {
            return;
        }

        const countdownElements =
            elements.positionsContainer.querySelectorAll(
                "[data-unlock-time]"
            );

        for (const element of countdownElements) {
            element.textContent = formatCountdown(
                element.dataset.unlockTime
            );
        }
    }

    function startCountdown() {
        if (control.countdownInterval !== null) {
            return;
        }

        updateCountdowns();

        control.countdownInterval = window.setInterval(
            updateCountdowns,
            1000
        );
    }

    function stopCountdown() {
        if (control.countdownInterval === null) {
            return;
        }

        window.clearInterval(control.countdownInterval);

        control.countdownInterval = null;
    }

    function destroy() {
        stopCountdown();

        if (elements.positionsContainer) {
            elements.positionsContainer.replaceChildren();
        }
    }

    return {
        createPositionElement,
        renderPositions,
        updateCountdowns,
        startCountdown,
        stopCountdown,
        destroy
    };
}
