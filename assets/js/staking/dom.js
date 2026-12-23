
const getElement = (id) => document.getElementById(id);

export const elements = {
    walletStatus: getElement("walletStatus"),
    walletAddress: getElement("walletAddress"),
    connectBtn: getElement("connectBtn"),
    copyBtn: getElement("copyBtn"),
    explorerLink: getElement("explorerLink"),
    stakingMessage: getElement("stakingMessage"),
    refreshBtn: getElement("refreshBtn"),

    networkName: getElement("networkName"),
    networkChainId: getElement("networkChainId"),

    totalStaked: getElement("totalStaked"),
    availableBalance: getElement("availableBalance"),
    activePositions: getElement("activePositions"),
    pendingRewards: getElement("pendingRewards"),

    stakeAmount: getElement("stakeAmount"),
    maxBtn: getElement("maxBtn"),
    stakeDuration: getElement("stakeDuration"),
    selectedRewardRate: getElement("selectedRewardRate"),
    estimatedReward: getElement("estimatedReward"),
    stakeBtn: getElement("stakeBtn"),
    stakeMessage: getElement("stakeMessage"),

    positionsContainer: getElement("positionsContainer")
};
