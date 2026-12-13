
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING CONFIGURATION
 * FILE: modules/config.js
 * ============================================================
 *
 * PURPOSE:
 * Provides centralized staking settings and contract ABIs.
 * ============================================================
 */

import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (!APP_CONFIG) {
    throw new Error("JosJis configuration is unavailable.");
}

const STAKING_CONFIG = APP_CONFIG.staking;
const JJS_CONFIG = APP_CONFIG.tokens?.JJS;
const NETWORK_CONFIG = APP_CONFIG.network;
const CONTRACT_CONFIG = APP_CONFIG.contracts;

if (
    !STAKING_CONFIG ||
    !JJS_CONFIG ||
    !NETWORK_CONFIG ||
    !CONTRACT_CONFIG
) {
    throw new Error("Required staking configuration is missing.");
}

if (
    !CONTRACT_CONFIG.JJS_TOKEN ||
    !CONTRACT_CONFIG.JJS_STAKING
) {
    throw new Error("Staking contract addresses are missing.");
}

if (
    STAKING_CONFIG.contractAddress &&
    STAKING_CONFIG.contractAddress.toLowerCase() !==
    CONTRACT_CONFIG.JJS_STAKING.toLowerCase()
) {
    throw new Error("Staking contract address configuration mismatch.");
}

export const CONFIG = Object.freeze({
    chainId: NETWORK_CONFIG.chainId,

    chainHex: NETWORK_CONFIG.chainHex,

    explorer: Object.freeze({
        name: NETWORK_CONFIG.explorer?.name ?? "",
        baseUrl: NETWORK_CONFIG.explorer?.baseUrl ?? "",
        addressUrl: NETWORK_CONFIG.explorer?.addressUrl ?? "",
        tokenUrl: NETWORK_CONFIG.explorer?.tokenUrl ?? "",
        transactionUrl: NETWORK_CONFIG.explorer?.transactionUrl ?? ""
    }),

    deploymentBlock: STAKING_CONFIG.deploymentBlock,

    autoRefresh: STAKING_CONFIG.autoRefresh,

    logChunkSize: STAKING_CONFIG.logChunkSize,

    eventScanOverlap: STAKING_CONFIG.eventScanOverlap,

    eventScanConcurrency: STAKING_CONFIG.eventScanConcurrency,

    positionBatchSize: STAKING_CONFIG.positionBatchSize,

    cacheDuration: STAKING_CONFIG.cacheDuration,

    transactionConfirmations:
        STAKING_CONFIG.transaction?.confirmations ?? 1,

    transactionTimeout:
        STAKING_CONFIG.transaction?.timeout ?? 180000,

    decimals: JJS_CONFIG.decimals,

    tokenAddress: CONTRACT_CONFIG.JJS_TOKEN,

    stakingAddress: CONTRACT_CONFIG.JJS_STAKING
});

export const TOKEN_ABI = [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)"
];

export const STAKING_ABI = [
    "function BPS() view returns (uint256)",
    "function MAX_DURATION() view returns (uint256)",
    "function MAX_REWARD_BPS() view returns (uint256)",
    "function availableRewards() view returns (uint256)",
    "function durationConfigs(uint256) view returns (uint16 rewardBps, bool enabled)",
    "function nextPositionId() view returns (uint256)",
    "function owner() view returns (address)",
    "function pendingOwner() view returns (address)",
    "function positions(uint256) view returns (address user, uint256 amount, uint256 reward, uint64 unlockTime, bool principalWithdrawn, bool rewardClaimed)",
    "function stakingPaused() view returns (bool)",
    "function stakingToken() view returns (address)",
    "function totalReservedRewards() view returns (uint256)",
    "function totalStaked() view returns (uint256)",

    "function stake(uint256 amount, uint256 duration) returns (uint256 id)",
    "function withdrawPrincipal(uint256 id)",
    "function claimReward(uint256 id)",

    "function fundRewards(uint256 amount)",
    "function withdrawUnusedRewards(address recipient, uint256 amount)",

    "function setDuration(uint256 duration, uint16 rewardBps, bool enabled)",
    "function setPaused(bool paused)",

    "function acceptOwnership()",
    "function transferOwnership(address newOwner)",
    "function renounceOwnership()",

    "event DurationUpdated(uint256 duration, uint16 rewardBps, bool enabled)",
    "event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner)",
    "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
    "event PauseUpdated(bool paused)",
    "event PrincipalWithdrawn(uint256 indexed id, address indexed user, uint256 amount)",
    "event RewardClaimed(uint256 indexed id, address indexed user, uint256 amount)",
    "event RewardsFunded(address indexed funder, uint256 amount)",
    "event Staked(uint256 indexed id, address indexed user, uint256 amount, uint256 reward)",
    "event UnusedRewardsWithdrawn(address indexed recipient, uint256 amount)",

    "error OwnableInvalidOwner(address owner)",
    "error OwnableUnauthorizedAccount(address account)",
    "error ReentrancyGuardReentrantCall()",
    "error SafeERC20FailedOperation(address token)"
];

export const DURATION_LABELS = Object.freeze({
    "60": "1 Minute",
    "300": "5 Minutes",
    "86400": "1 Day",
    "604800": "7 Days",
    "2592000": "30 Days",
    "7776000": "90 Days",
    "15552000": "180 Days",
    "31536000": "365 Days"
});

export const UNIT = 10n ** BigInt(CONFIG.decimals);
