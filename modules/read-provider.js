/**
 * Provides read-only contract access with a connected-wallet fallback.
 */

import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();
const ETHERS_SOURCE = APP_CONFIG?.dependencies?.ethers?.source;

if (typeof ETHERS_SOURCE !== "string" || !ETHERS_SOURCE.trim()) {
    throw new Error("Central ethers dependency configuration is unavailable.");
}

const { BrowserProvider } = await import(ETHERS_SOURCE);

if (typeof BrowserProvider !== "function") {
    throw new Error("Ethers BrowserProvider is unavailable.");
}

import { CONFIG } from "./config.js";
import { RPC } from "https://code.josjis.dev/core/public/rpc.js";
import {
    getWalletProvider,
    initializeWalletProvider
} from "./wallet.js";

const CHAIN_ID = Number(CONFIG.chainId);

if (!Number.isSafeInteger(CHAIN_ID) || CHAIN_ID <= 0) {
    throw new Error("Invalid configured blockchain network.");
}

function getMessage(error) {
    return error?.shortMessage || error?.message || String(error);
}

function isTransientRpcError(error) {
    const transientCodes = new Set([
        "NETWORK_ERROR",
        "SERVER_ERROR",
        "TIMEOUT",
        "ECONNRESET",
        "ECONNREFUSED",
        "ECONNABORTED",
        "ETIMEDOUT",
        "ENOTFOUND",
        "EAI_AGAIN",
        "UND_ERR_CONNECT_TIMEOUT",
        "UND_ERR_SOCKET"
    ]);
    const visited = new Set();
    const messages = [];
    let transientCodeFound = false;
    let transientStatusFound = false;

    function inspect(value, depth = 0) {
        if (
            value === null ||
            value === undefined ||
            depth > 5
        ) {
            return;
        }

        if (typeof value === "string") {
            messages.push(value);
            return;
        }

        if (
            typeof value !== "object" ||
            visited.has(value)
        ) {
            return;
        }

        visited.add(value);

        if (value.code !== undefined) {
            const code = String(value.code).toUpperCase();
            transientCodeFound ||= transientCodes.has(code);
        }

        const status = Number(
            value.status ?? value.statusCode ?? value.response?.status
        );

        if (
            Number.isInteger(status) &&
            (
                status === 408 ||
                status === 425 ||
                status === 429 ||
                status >= 500
            )
        ) {
            transientStatusFound = true;
        }

        for (const field of [
            "shortMessage",
            "message",
            "reason",
            "cause",
            "error",
            "info",
            "response",
            "body"
        ]) {
            if (value[field] !== undefined) {
                inspect(value[field], depth + 1);
            }
        }
    }

    inspect(error);

    const message = messages.join(" ").toLowerCase();
    const transientMessage =
        /timed?\s*out|timeout|network error|fetch failed|failed to fetch|socket hang up|connection (?:reset|refused|closed|aborted)|dns|rate limit|too many requests|service unavailable|bad gateway|gateway timeout|rpc endpoint.{0,50}(?:failed|unavailable)|all rpc.{0,30}failed/.test(message);

    return (
        transientCodeFound ||
        transientStatusFound ||
        transientMessage
    );
}

async function readFromWallet(callback, rpcError) {
    const walletProvider =
        getWalletProvider() ||
        await initializeWalletProvider();

    if (!walletProvider || typeof walletProvider.request !== "function") {
        throw rpcError;
    }

    const chainIdValue = await walletProvider.request({
        method: "eth_chainId"
    });

    const walletChainId = Number(BigInt(chainIdValue));

    if (walletChainId !== CHAIN_ID) {
        throw new Error(
            `Connected wallet is on chain ${walletChainId}; expected chain ${CHAIN_ID}.`,
            { cause: rpcError }
        );
    }

    const accounts = await walletProvider.request({
        method: "eth_accounts"
    });

    if (!Array.isArray(accounts) || accounts.length === 0) {
        throw new Error(
            "Connect a wallet to use the RPC fallback.",
            { cause: rpcError }
        );
    }

    const provider = new BrowserProvider(walletProvider);
    const network = await provider.getNetwork();

    if (Number(network.chainId) !== CHAIN_ID) {
        throw new Error(
            "Connected wallet provider network validation failed.",
            { cause: rpcError }
        );
    }

    return callback(provider);
}

export async function readWithProvider(callback) {
    if (typeof callback !== "function") {
        throw new TypeError("A provider read callback is required.");
    }

    try {
        return await RPC.rpcRequest(callback);
    } catch (rpcError) {
        if (!isTransientRpcError(rpcError)) {
            throw rpcError;
        }

        try {
            console.warn(
                "[Staking Read] Core RPC is temporarily unavailable; trying connected wallet provider.",
                getMessage(rpcError)
            );

            return await readFromWallet(callback, rpcError);
        } catch (walletError) {
            throw new Error(
                `RPC read failed and wallet fallback was unavailable: ${getMessage(walletError)}`,
                { cause: walletError }
            );
        }
    }
}
