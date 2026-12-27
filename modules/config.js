
import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (!APP_CONFIG || typeof APP_CONFIG !== "object") {
    throw new Error("JosJis central configuration is unavailable.");
}

const STAKING_CONFIG = APP_CONFIG.staking;
const NETWORK_CONFIG = APP_CONFIG.network;
const TOKEN_CONFIG = APP_CONFIG.tokens?.JJS;
const CONTRACT_CONFIG = APP_CONFIG.contracts;

if (
    !STAKING_CONFIG ||
    !NETWORK_CONFIG ||
    !TOKEN_CONFIG ||
    !CONTRACT_CONFIG
) {
    throw new Error("Required staking configuration is missing.");
}

function isValidAddress(value) {
    return (
        typeof value === "string" &&
        /^0x[a-fA-F0-9]{40}$/.test(value)
    );
}

function requirePositiveInteger(value, name) {
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number <= 0) {
        throw new Error(
            `Invalid staking configuration: ${name}.`
        );
    }

    return number;
}

function requireNonNegativeInteger(value, name) {
    const number = Number(value);

    if (!Number.isSafeInteger(number) || number < 0) {
        throw new Error(
            `Invalid staking configuration: ${name}.`
        );
    }

    return number;
}

const chainId = requirePositiveInteger(
    NETWORK_CONFIG.chainId,
    "network.chainId"
);

const decimals = requireNonNegativeInteger(
    TOKEN_CONFIG.decimals,
    "tokens.JJS.decimals"
);

if (decimals > 255) {
    throw new Error("Invalid JJS token decimals.");
}

const deploymentBlock = requirePositiveInteger(
    STAKING_CONFIG.deploymentBlock,
    "staking.deploymentBlock"
);

const autoRefresh = requirePositiveInteger(
    STAKING_CONFIG.autoRefresh,
    "staking.autoRefresh"
);

const logChunkSize = requirePositiveInteger(
    STAKING_CONFIG.logChunkSize,
    "staking.logChunkSize"
);

const eventScanOverlap = requirePositiveInteger(
    STAKING_CONFIG.eventScanOverlap,
    "staking.eventScanOverlap"
);

const eventScanConcurrency = requirePositiveInteger(
    STAKING_CONFIG.eventScanConcurrency,
    "staking.eventScanConcurrency"
);

const positionBatchSize = requirePositiveInteger(
    STAKING_CONFIG.positionBatchSize,
    "staking.positionBatchSize"
);

const cacheDuration = requirePositiveInteger(
    STAKING_CONFIG.cacheDuration,
    "staking.cacheDuration"
);

const transactionConfirmations = requirePositiveInteger(
    STAKING_CONFIG.transaction?.confirmations,
    "staking.transaction.confirmations"
);

const transactionTimeout = requirePositiveInteger(
    STAKING_CONFIG.transaction?.timeout,
    "staking.transaction.timeout"
);

if (
    typeof NETWORK_CONFIG.chainHex !== "string" ||
    !/^0x[0-9a-fA-F]+$/.test(NETWORK_CONFIG.chainHex) ||
    Number.parseInt(NETWORK_CONFIG.chainHex, 16) !== chainId
) {
    throw new Error("Network chain ID configuration mismatch.");
}

if (
    TOKEN_CONFIG.symbol !== "JJS" ||
    TOKEN_CONFIG.standard !== "ERC20"
) {
    throw new Error("Invalid JJS token configuration.");
}

if (
    !isValidAddress(TOKEN_CONFIG.address) ||
    !isValidAddress(CONTRACT_CONFIG.JJS_TOKEN) ||
    !isValidAddress(CONTRACT_CONFIG.JJS_STAKING)
) {
    throw new Error("Invalid staking contract address configuration.");
}

if (
    TOKEN_CONFIG.address.toLowerCase() !==
    CONTRACT_CONFIG.JJS_TOKEN.toLowerCase()
) {
    throw new Error("JJS token address configuration mismatch.");
}

if (
    STAKING_CONFIG.contractAddress &&
    (
        !isValidAddress(STAKING_CONFIG.contractAddress) ||
        STAKING_CONFIG.contractAddress.toLowerCase() !==
        CONTRACT_CONFIG.JJS_STAKING.toLowerCase()
    )
) {
    throw new Error("Staking contract address configuration mismatch.");
}

if (chainId !== Number(APP_CONFIG.app?.defaultChainId)) {
    throw new Error("Staking network does not match the central default network.");
}

const DURATION_ENTRIES = Object.freeze([
    [60, "1 Minute"],
    [300, "5 Minutes"],
    [86400, "1 Day"],
    [604800, "7 Days"],
    [2592000, "30 Days"],
    [7776000, "90 Days"],
    [15552000, "180 Days"],
    [31536000, "365 Days"]
]);

export const DEFAULT_DURATION = "604800";

export const DURATION_LABELS = Object.freeze(
    Object.fromEntries(
        DURATION_ENTRIES.map(([duration, label]) => [
            String(duration),
            label
        ])
    )
);

if (!DURATION_LABELS[DEFAULT_DURATION]) {
    throw new Error("Default staking duration is not configured.");
}

export const DURATION_OPTIONS = Object.freeze(
    DURATION_ENTRIES.map(([duration, label]) =>
        Object.freeze({
            value: String(duration),
            label
        })
    )
);

export const CONFIG = Object.freeze({
    networkName: NETWORK_CONFIG.name,
    chainId,
    chainHex: NETWORK_CONFIG.chainHex,

    explorer: Object.freeze({
        name: NETWORK_CONFIG.explorer?.name ?? "",
        baseUrl: NETWORK_CONFIG.explorer?.baseUrl ?? "",
        addressUrl: NETWORK_CONFIG.explorer?.addressUrl ?? "",
        tokenUrl: NETWORK_CONFIG.explorer?.tokenUrl ?? "",
        transactionUrl:
            NETWORK_CONFIG.explorer?.transactionUrl ?? ""
    }),

    deploymentBlock,

    autoRefresh,
    logChunkSize,
    eventScanOverlap,
    eventScanConcurrency,
    positionBatchSize,
    cacheDuration,

    transactionConfirmations,
    transactionTimeout,

    decimals,

    defaultDuration: DEFAULT_DURATION,

    tokenAddress: CONTRACT_CONFIG.JJS_TOKEN,
    stakingAddress: CONTRACT_CONFIG.JJS_STAKING
});

export const TOKEN_ABI = Object.freeze([
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)"
]);

export const STAKING_ABI = Object.freeze([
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
]);

export const UNIT = 10n ** BigInt(CONFIG.decimals);
