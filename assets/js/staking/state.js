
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
