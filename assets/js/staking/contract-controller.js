/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/contract-controller.js
 * Description: Coordinates staking contract validation and readiness state.
 *
 * Responsibilities:
 * - Initialize and validate the configured staking contract.
 * - Synchronize contract readiness and paused state.
 * - Report initialization errors to the staking interface.
 *
 * Dependencies:
 * - ../../../modules/contracts.js
 * - ../../../modules/helpers.js
 * - ./dom.js
 * - ./state.js
 * - ./ui.js
 *
 * Public API:
 * - createContractController
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
import { validateStakingContract } from "../../../modules/contracts.js";
import { getErrorMessage } from "../../../modules/helpers.js";

import { elements } from "./dom.js";
import { state, control } from "./state.js";

import {
    setMessage,
    updateActionButtons
} from "./ui.js";

export function createContractController() {
    async function initializeContracts() {
        if (state.contractReady) {
            return true;
        }

        if (control.contractInitializationTask) {
            return control.contractInitializationTask;
        }

        control.contractInitializationTask = (async () => {
            try {
                setMessage(
                    elements.stakingMessage,
                    "Validating staking contract..."
                );

                const result = await validateStakingContract();

                if (!result || !result.valid) {
                    throw new Error(
                        result?.error ||
                        "Staking contract validation failed."
                    );
                }

                state.contractReady = true;
                state.stakingPaused = Boolean(result.paused);

                if (state.stakingPaused) {
                    setMessage(
                        elements.stakingMessage,
                        "Staking is currently paused.",
                        "warning"
                    );
                } else {
                    setMessage(
                        elements.stakingMessage,
                        "Staking contract connected.",
                        "success"
                    );
                }

                updateActionButtons();

                return true;

            } catch (error) {
                console.error(
                    "Contract initialization error:",
                    error
                );

                state.contractReady = false;
                state.stakingPaused = false;

                updateActionButtons();

                setMessage(
                    elements.stakingMessage,
                    getErrorMessage(error),
                    "error"
                );

                return false;

            } finally {
                control.contractInitializationTask = null;
            }
        })();

        return control.contractInitializationTask;
    }

    function resetContractState() {
        state.contractReady = false;
        state.stakingPaused = false;

        updateActionButtons();
    }

    return {
        initializeContracts,
        resetContractState
    };
}
