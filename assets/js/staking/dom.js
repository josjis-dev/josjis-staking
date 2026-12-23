// ============================================================
// DOM ELEMENT ACCESS
// ============================================================

const getElement = (id) =>
    document.getElementById(id);

// ============================================================
// APPLICATION ELEMENTS
// ============================================================

export const elements = {
    // Wallet
    walletStatus: getElement("walletStatus"),
    walletAddress: getElement("walletAddress"),
    connectBtn: getElement("connectBtn"),
    disconnectBtn: getElement("disconnectBtn"),
    copyBtn: getElement("copyBtn"),
    explorerLink: getElement("explorerLink"),
    stakingMessage: getElement("stakingMessage"),

    // Dashboard
    refreshBtn: getElement("refreshBtn"),

    // Network
    networkName: getElement("networkName"),
    networkChainId: getElement("networkChainId"),

    // Staking overview
    totalStaked: getElement("totalStaked"),
    availableBalance: getElement("availableBalance"),
    activePositions: getElement("activePositions"),
    pendingRewards: getElement("pendingRewards"),

    // Staking form
    stakeAmount: getElement("stakeAmount"),
    maxBtn: getElement("maxBtn"),
    stakeDuration: getElement("stakeDuration"),
    selectedRewardRate: getElement("selectedRewardRate"),
    estimatedReward: getElement("estimatedReward"),
    stakeBtn: getElement("stakeBtn"),
    stakeMessage: getElement("stakeMessage"),

    // Staking positions
    positionsContainer: getElement("positionsContainer")
};
