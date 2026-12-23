
import { CONFIG } from "../../../modules/config.js";

import {
    formatCountdown
} from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import { updateActionButtons } from "./ui.js";

export function createPositionsUI() {
    function createPositionElement(position) {
        const card = document.createElement("div");

        card.className = "position-card";

        const title = document.createElement("h3");
        title.textContent = `Position #${position.id}`;

        const amount = document.createElement("p");
        amount.textContent =
            `Staked: ${position.amountFormatted} JJS`;

        const reward = document.createElement("p");
        reward.textContent =
            `Reward: ${position.rewardFormatted} JJS`;

        const unlock = document.createElement("p");
        unlock.textContent =
            `Unlock: ${position.unlockDate}`;

        const countdown = document.createElement("p");
        countdown.className = "position-countdown";
        countdown.dataset.unlockTime =
            String(position.unlockTime);

        countdown.textContent =
            position.countdown || "";

        const status = document.createElement("p");

        status.textContent =
            position.principalWithdrawn
                ? "Principal withdrawn"
                : position.unlocked
                    ? "Ready to withdraw"
                    : "Locked";

        const rewardStatus = document.createElement("p");

        rewardStatus.textContent =
            position.rewardClaimed
                ? "Reward claimed"
                : position.reward > 0n
                    ? "Reward available"
                    : "No reward";

        const actions = document.createElement("div");
        actions.className = "position-actions";

        if (position.canWithdraw) {
            const withdrawButton =
                document.createElement("button");

            withdrawButton.type = "button";
            withdrawButton.textContent =
                "Withdraw Principal";

            withdrawButton.dataset.action = "withdraw";
            withdrawButton.dataset.positionId =
                String(position.id);

            withdrawButton.disabled =
                !state.connected ||
                !state.providerReady ||
                state.chainId !== Number(CONFIG.chainId) ||
                state.busy ||
                state.refreshing;

            actions.appendChild(withdrawButton);
        }

        if (position.canClaim) {
            const claimButton =
                document.createElement("button");

            claimButton.type = "button";
            claimButton.textContent = "Claim Reward";

            claimButton.dataset.action = "claim";
            claimButton.dataset.positionId =
                String(position.id);

            claimButton.disabled =
                !state.connected ||
                !state.providerReady ||
                state.chainId !== Number(CONFIG.chainId) ||
                state.busy ||
                state.refreshing;

            actions.appendChild(claimButton);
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

    function renderPositions(positions = state.positions) {
        if (!elements.positionsContainer) {
            return;
        }

        elements.positionsContainer.replaceChildren();

        if (!Array.isArray(positions) || positions.length === 0) {
            const empty = document.createElement("p");

            empty.textContent = state.connected
                ? state.positionsLoading
                    ? "Loading staking positions..."
                    : "No staking positions found."
                : "Connect your wallet to view positions.";

            elements.positionsContainer.appendChild(empty);

            updateActionButtons();

            return;
        }

        const fragment = document.createDocumentFragment();

        for (const position of positions) {
            fragment.appendChild(
                createPositionElement(position)
            );
        }

        elements.positionsContainer.appendChild(fragment);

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
        if (control.countdownInterval) {
            return;
        }

        updateCountdowns();

        control.countdownInterval = setInterval(
            updateCountdowns,
            1000
        );
    }

    function stopCountdown() {
        if (!control.countdownInterval) {
            return;
        }

        clearInterval(control.countdownInterval);
        control.countdownInterval = null;
    }

    return {
        createPositionElement,
        renderPositions,
        updateCountdowns,
        startCountdown,
        stopCountdown
    };
}
