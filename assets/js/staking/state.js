/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/staking/state.js
 * Description: Stores shared staking application state and controller coordination values.
 *
 * Responsibilities:
 * - Maintain wallet, contract, dashboard, and position state.
 * - Track asynchronous operation sequences and shared tasks.
 * - Provide state references to staking controllers.
 *
 * Dependencies:
 * - No external module dependencies.
 *
 * Public API:
 * - state
 * - control
 *
 * Architecture:
 * - ES Module
 * - Staking application layer
 * ============================================================
 */
export const state = {
    walletAddress: null,
    walletProvider: null,

    connected: false,
    providerReady: false,

    chainId: null,

    contractReady: false,
    stakingPaused: false,

    refreshing: false,
    positionsLoading: false,
    busy: false,

    durationRewardBps: 0n,
    positions: []
};

export const control = {
    refreshInterval: null,
    countdownInterval: null,

    walletSyncSequence: 0,
    walletSyncTask: null,
    walletSyncPending: false,
    walletConnectTask: null,
    walletListenersCleanup: null,

    contractInitializationTask: null,

    durationRequestSequence: 0,

    dashboardRefreshSequence: 0,
    dashboardRefreshTask: null,
    dashboardRefreshPending: false,

    initializationTask: null
};
