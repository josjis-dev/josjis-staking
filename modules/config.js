
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING CONFIGURATION
 * FILE: member/staking/modules/config.js
 * NETWORK: Polygon Mainnet
 * ============================================================
 *
 * PURPOSE:
 * Provides centralized staking settings and contract ABIs.
 *
 * RESPONSIBILITIES:
 * 1. Load shared network and token configuration.
 * 2. Define staking-specific runtime settings.
 * 3. Provide token and staking contract ABIs.
 * 4. Define supported staking duration labels.
 * 5. Provide the token unit multiplier.
 * ============================================================
 */

// ============================================================
// 1. LOAD CENTRAL CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "../../../config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

// ============================================================
// 2. STAKING CONFIGURATION
// ============================================================

const STAKING_CONFIG = APP_CONFIG.staking;
const JJS_CONFIG = APP_CONFIG.tokens.JJS;

/**
 * Shared and staking-specific runtime configuration.
 */
export const CONFIG = Object.freeze({

    chainId: APP_CONFIG.network.chainId,

    deploymentBlock:
        STAKING_CONFIG.deploymentBlock,

    autoRefresh:
        STAKING_CONFIG.autoRefresh,

    logChunkSize:
        STAKING_CONFIG.logChunkSize,

    eventScanOverlap:
        STAKING_CONFIG.eventScanOverlap,

    eventScanConcurrency:
        STAKING_CONFIG.eventScanConcurrency,

    positionBatchSize:
        STAKING_CONFIG.positionBatchSize,

    cacheDuration:
        STAKING_CONFIG.cacheDuration,

    transactionConfirmations:
        STAKING_CONFIG.transaction?.confirmations ?? 1,

    transactionTimeout:
        STAKING_CONFIG.transaction?.timeout ?? 180000,

    decimals: JJS_CONFIG.decimals,

    tokenAddress:
        APP_CONFIG.contracts.JJS_TOKEN,

    stakingAddress:
        APP_CONFIG.contracts.JJS_STAKING

});

// ============================================================
// 3. ERC-20 TOKEN ABI
// ============================================================

/**
 * Minimal ERC20 ABI required by staking transactions.
 */
export const TOKEN_ABI = [
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)"
];

// ============================================================
// 4. STAKING CONTRACT ABI
// ============================================================

/**
 * ABI for the deployed JosJis staking contract.
 */
export const STAKING_ABI = [

    // Read-only functions.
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

    // User staking functions.
    "function stake(uint256 amount, uint256 duration) returns (uint256 id)",
    "function withdrawPrincipal(uint256 id)",
    "function claimReward(uint256 id)",

    // Reward funding functions.
    "function fundRewards(uint256 amount)",
    "function withdrawUnusedRewards(address recipient, uint256 amount)",

    // Owner management functions.
    "function setDuration(uint256 duration, uint16 rewardBps, bool enabled)",
    "function setPaused(bool paused)",

    // Ownership management functions.
    "function acceptOwnership()",
    "function transferOwnership(address newOwner)",
    "function renounceOwnership()",

    // Contract events.
    "event DurationUpdated(uint256 duration, uint16 rewardBps, bool enabled)",
    "event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner)",
    "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
    "event PauseUpdated(bool paused)",
    "event PrincipalWithdrawn(uint256 indexed id, address indexed user, uint256 amount)",
    "event RewardClaimed(uint256 indexed id, address indexed user, uint256 amount)",
    "event RewardsFunded(address indexed funder, uint256 amount)",
    "event Staked(uint256 indexed id, address indexed user, uint256 amount, uint256 reward)",
    "event UnusedRewardsWithdrawn(address indexed recipient, uint256 amount)",

    // Custom errors.
    "error OwnableInvalidOwner(address owner)",
    "error OwnableUnauthorizedAccount(address account)",
    "error ReentrancyGuardReentrantCall()",
    "error SafeERC20FailedOperation(address token)"

];

// ============================================================
// 5. STAKING DURATION LABELS
// ============================================================

/**
 * Human-readable labels for supported staking durations.
 */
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

// ============================================================
// 6. TOKEN UNIT MULTIPLIER
// ============================================================

/**
 * Token unit multiplier derived from central token decimals.
 */
export const UNIT =
    10n ** BigInt(CONFIG.decimals);
