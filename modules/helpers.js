
/**
 * ============================================================
 * PROJECT: JOSJIS
 * MODULE: STAKING HELPERS
 * FILE: member/staking/modules/helpers.js
 * ============================================================
 *
 * PURPOSE:
 * Provides reusable utility functions for the staking interface.
 *
 * RESPONSIBILITIES:
 * - Format and parse JJS token amounts.
 * - Calculate and format staking countdowns.
 * - Format Unix timestamps.
 * - Shorten wallet addresses and transaction hashes.
 * - Extract readable error messages.
 * - Validate basic EVM wallet address syntax.
 *
 * ARCHITECTURE:
 * Token precision is obtained from central configuration.
 * Blockchain operations remain delegated to JosJis Core.
 * ============================================================
 */

// ============================================================
// 1. LOAD CENTRAL TOKEN CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "../../../config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

const JJS_DECIMALS =
    Number(APP_CONFIG.tokens.JJS.decimals);

const JJS_UNIT =
    10n ** BigInt(JJS_DECIMALS);

// ============================================================
// 2. FORMAT JJS AMOUNT
// ============================================================

/**
 * Converts JJS base units into a readable decimal string.
 *
 * @param {bigint|string|number} value - Token amount in base units.
 * @param {number} precision - Maximum displayed decimal places.
 * @returns {string} Formatted JJS amount.
 */
export function formatJJS(value, precision = 4) {
    try {
        const amount = BigInt(value ?? 0);

        const whole = amount / JJS_UNIT;
        const fraction = amount % JJS_UNIT;

        const safePrecision = Math.max(
            0,
            Math.min(
                JJS_DECIMALS,
                Math.trunc(Number(precision) || 0)
            )
        );

        const fractionText = fraction
            .toString()
            .padStart(JJS_DECIMALS, "0")
            .slice(0, safePrecision)
            .replace(/0+$/, "");

        if (!fractionText) {
            return whole.toLocaleString("en-US");
        }

        return (
            whole.toLocaleString("en-US") +
            "." +
            fractionText
        );

    } catch (error) {
        console.error("formatJJS error:", error);
        return "0";
    }
}

// ============================================================
// 3. PARSE JJS AMOUNT
// ============================================================

/**
 * Converts a human-readable JJS amount into base units.
 *
 * @param {string|number} value - Human-readable JJS amount.
 * @returns {bigint} Amount in base units.
 * @throws {Error} If the supplied amount is invalid.
 */
export function parseJJS(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        throw new Error("Invalid JJS amount.");
    }

    const amount = String(value).trim();

    const amountPattern = new RegExp(
        `^\\d+(\\.\\d{1,${JJS_DECIMALS}})?$`
    );

    if (!amountPattern.test(amount)) {
        throw new Error("Enter a valid JJS amount.");
    }

    const [whole, fraction = ""] =
        amount.split(".");

    return (
        BigInt(whole) * JJS_UNIT +
        BigInt(
            (fraction + "0".repeat(JJS_DECIMALS))
                .slice(0, JJS_DECIMALS) || "0"
        )
    );
}

// ============================================================
// 4. FORMAT COUNTDOWN
// ============================================================

/**
 * Formats the remaining time until a staking position unlocks.
 *
 * @param {number|string|bigint} unlockTime - Unix timestamp.
 * @returns {string} Remaining time or "Unlocked".
 */
export function formatCountdown(unlockTime) {
    try {
        const unlock = Number(unlockTime);
        const now = Math.floor(Date.now() / 1000);

        let remaining = unlock - now;

        if (!Number.isFinite(remaining) || remaining <= 0) {
            return "Unlocked";
        }

        const days = Math.floor(remaining / 86400);
        remaining %= 86400;

        const hours = Math.floor(remaining / 3600);
        remaining %= 3600;

        const minutes = Math.floor(remaining / 60);
        const seconds = remaining % 60;

        const parts = [];

        if (days > 0) parts.push(`${days}d`);
        if (hours > 0) parts.push(`${hours}h`);
        if (minutes > 0) parts.push(`${minutes}m`);

        parts.push(`${seconds}s`);

        return parts.join(" ");

    } catch (error) {
        console.error("formatCountdown error:", error);
        return "--";
    }
}

// ============================================================
// 5. GET TIME REMAINING
// ============================================================

/**
 * Calculates remaining seconds before a position unlocks.
 *
 * @param {number|string|bigint} unlockTime - Unix timestamp.
 * @returns {number} Remaining seconds.
 */
export function getTimeRemaining(unlockTime) {
    const unlock = Number(unlockTime);
    const now = Math.floor(Date.now() / 1000);

    if (!Number.isFinite(unlock)) {
        return 0;
    }

    return Math.max(0, unlock - now);
}

// ============================================================
// 6. FORMAT DATE
// ============================================================

/**
 * Converts a Unix timestamp into a readable local date.
 *
 * @param {number|string|bigint} timestamp - Unix timestamp.
 * @returns {string} Formatted date or "--".
 */
export function formatDate(timestamp) {
    try {
        const date = new Date(Number(timestamp) * 1000);

        if (Number.isNaN(date.getTime())) {
            return "--";
        }

        return date.toLocaleString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });

    } catch (error) {
        console.error("formatDate error:", error);
        return "--";
    }
}

// ============================================================
// 7. SHORTEN WALLET ADDRESS
// ============================================================

/**
 * Shortens an EVM wallet address for interface display.
 *
 * @param {string} address - Wallet address.
 * @param {number} start - Retained characters after 0x.
 * @param {number} end - Retained trailing characters.
 * @returns {string} Shortened address.
 */
export function shortenAddress(address, start = 6, end = 4) {
    if (
        typeof address !== "string" ||
        !address.startsWith("0x") ||
        address.length < start + end + 2
    ) {
        return address || "--";
    }

    return (
        address.slice(0, start + 2) +
        "..." +
        address.slice(-end)
    );
}

// ============================================================
// 8. GET ERROR MESSAGE
// ============================================================

/**
 * Extracts a readable message from common JavaScript errors.
 *
 * @param {Error|object|string|null|undefined} error - Error value.
 * @returns {string} Readable error message.
 */
export function getErrorMessage(error) {
    if (!error) {
        return "Unknown error.";
    }

    if (error.reason) return error.reason;
    if (error.shortMessage) return error.shortMessage;
    if (error.info?.error?.message) {
        return error.info.error.message;
    }
    if (error.data?.message) return error.data.message;
    if (error.message) return error.message;

    return String(error);
}

// ============================================================
// 9. VALIDATE WALLET ADDRESS
// ============================================================

/**
 * Validates the basic EVM wallet address format.
 *
 * @param {string} address - Address to validate.
 * @returns {boolean} True when the format is valid.
 */
export function isValidAddress(address) {
    return (
        typeof address === "string" &&
        /^0x[a-fA-F0-9]{40}$/.test(address)
    );
}

// ============================================================
// 10. FORMAT TRANSACTION HASH
// ============================================================

/**
 * Shortens a valid 32-byte transaction hash.
 *
 * @param {string} hash - Transaction hash.
 * @returns {string} Shortened hash.
 */
export function shortenHash(hash) {
    if (
        typeof hash !== "string" ||
        !hash.startsWith("0x") ||
        hash.length !== 66
    ) {
        return hash || "--";
    }

    return hash.slice(0, 10) + "..." + hash.slice(-8);
}
