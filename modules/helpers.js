
/**
 * ============================================================
 * PROJECT: josjis
 * MODULE: STAKING HELPERS
 * FILE: modules/helpers.js
 * ============================================================
 *
 * PURPOSE:
 * Provides reusable utility functions for the staking interface.
 *
 * RESPONSIBILITIES:
 * - Format and parse JJS token amounts.
 * - Format JJS amounts for numeric inputs.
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
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

if (!APP_CONFIG?.tokens?.JJS) {
    throw new Error(
        "JJS token configuration is unavailable."
    );
}

const JJS_DECIMALS = Number(
    APP_CONFIG.tokens.JJS.decimals
);

if (
    !Number.isSafeInteger(JJS_DECIMALS) ||
    JJS_DECIMALS < 0 ||
    JJS_DECIMALS > 255
) {
    throw new Error(
        "Invalid JJS token decimals configuration."
    );
}

const JJS_UNIT = 10n ** BigInt(JJS_DECIMALS);

// ============================================================
// 2. NORMALIZE JJS BASE UNITS
// ============================================================

/**
 * Converts a token base-unit value into a normalized BigInt.
 *
 * @param {bigint|string|number} value - Token amount in base units.
 * @returns {bigint} Normalized token amount.
 */
function normalizeJJSAmount(value) {
    if (
        typeof value === "number" &&
        !Number.isSafeInteger(value)
    ) {
        throw new Error(
            "Invalid JJS base-unit amount."
        );
    }

    return BigInt(value ?? 0);
}

// ============================================================
// 3. FORMAT JJS AMOUNT
// ============================================================

/**
 * Converts JJS base units into a readable decimal string.
 *
 * Includes thousands separators for interface display.
 *
 * @param {bigint|string|number} value - Token amount in base units.
 * @param {number} precision - Maximum displayed decimal places.
 * @returns {string} Formatted JJS amount.
 */
export function formatJJS(value, precision = 4) {
    try {
        const amount = normalizeJJSAmount(value);

        const negative = amount < 0n;
        const absoluteAmount = negative
            ? -amount
            : amount;

        const whole = absoluteAmount / JJS_UNIT;
        const fraction = absoluteAmount % JJS_UNIT;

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

        const formattedWhole =
            whole.toLocaleString("en-US");

        if (!fractionText) {
            return (
                `${negative ? "-" : ""}` +
                formattedWhole
            );
        }

        return (
            `${negative ? "-" : ""}` +
            `${formattedWhole}.${fractionText}`
        );

    } catch (error) {
        console.error(
            "[Helpers] JJS formatting failed:",
            error
        );

        return "0";
    }
}

// ============================================================
// 4. FORMAT JJS FOR NUMERIC INPUT
// ============================================================

/**
 * Converts JJS base units into a plain decimal string.
 *
 * Does not include thousands separators.
 * Suitable for HTML input type="number".
 *
 * @param {bigint|string|number} value - Token amount in base units.
 * @param {number} precision - Maximum displayed decimal places.
 * @returns {string} Plain decimal amount.
 */
export function formatJJSInput(
    value,
    precision = JJS_DECIMALS
) {
    try {
        const amount = normalizeJJSAmount(value);

        const negative = amount < 0n;
        const absoluteAmount = negative
            ? -amount
            : amount;

        const whole = absoluteAmount / JJS_UNIT;
        const fraction = absoluteAmount % JJS_UNIT;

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
            return (
                `${negative ? "-" : ""}` +
                whole.toString()
            );
        }

        return (
            `${negative ? "-" : ""}` +
            `${whole.toString()}.${fractionText}`
        );

    } catch (error) {
        console.error(
            "[Helpers] JJS input formatting failed:",
            error
        );

        return "0";
    }
}

// ============================================================
// 5. PARSE JJS AMOUNT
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

    const fractionPattern = JJS_DECIMALS > 0
        ? `(?:\\.\\d{1,${JJS_DECIMALS}})?`
        : "";

    const amountPattern = new RegExp(
        `^\\d+${fractionPattern}$`
    );

    if (!amountPattern.test(amount)) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

    const [whole, fraction = ""] =
        amount.split(".");

    const fractionalUnits = JJS_DECIMALS > 0
        ? BigInt(
            (fraction + "0".repeat(JJS_DECIMALS))
                .slice(0, JJS_DECIMALS) || "0"
        )
        : 0n;

    return (
        BigInt(whole) * JJS_UNIT +
        fractionalUnits
    );
}

// ============================================================
// 6. FORMAT COUNTDOWN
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

        if (
            !Number.isSafeInteger(unlock) ||
            unlock < 0
        ) {
            return "--";
        }

        const now = Math.floor(
            Date.now() / 1000
        );

        let remaining = unlock - now;

        if (remaining <= 0) {
            return "Unlocked";
        }

        const days = Math.floor(
            remaining / 86400
        );

        remaining %= 86400;

        const hours = Math.floor(
            remaining / 3600
        );

        remaining %= 3600;

        const minutes = Math.floor(
            remaining / 60
        );

        const seconds = remaining % 60;

        const parts = [];

        if (days > 0) {
            parts.push(`${days}d`);
        }

        if (hours > 0) {
            parts.push(`${hours}h`);
        }

        if (minutes > 0) {
            parts.push(`${minutes}m`);
        }

        parts.push(`${seconds}s`);

        return parts.join(" ");

    } catch (error) {
        console.error(
            "[Helpers] Countdown formatting failed:",
            error
        );

        return "--";
    }
}

// ============================================================
// 7. GET TIME REMAINING
// ============================================================

/**
 * Calculates remaining seconds before a position unlocks.
 *
 * @param {number|string|bigint} unlockTime - Unix timestamp.
 * @returns {number} Remaining seconds.
 */
export function getTimeRemaining(unlockTime) {
    const unlock = Number(unlockTime);

    if (
        !Number.isSafeInteger(unlock) ||
        unlock < 0
    ) {
        return 0;
    }

    const now = Math.floor(
        Date.now() / 1000
    );

    return Math.max(
        0,
        unlock - now
    );
}

// ============================================================
// 8. FORMAT DATE
// ============================================================

/**
 * Converts a Unix timestamp into a readable local date.
 *
 * @param {number|string|bigint} timestamp - Unix timestamp.
 * @returns {string} Formatted date or "--".
 */
export function formatDate(timestamp) {
    try {
        const unixTimestamp = Number(timestamp);

        if (
            !Number.isSafeInteger(unixTimestamp) ||
            unixTimestamp < 0
        ) {
            return "--";
        }

        const date = new Date(
            unixTimestamp * 1000
        );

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
        console.error(
            "[Helpers] Date formatting failed:",
            error
        );

        return "--";
    }
}

// ============================================================
// 9. SHORTEN WALLET ADDRESS
// ============================================================

/**
 * Shortens an EVM wallet address for interface display.
 *
 * @param {string} address - Wallet address.
 * @param {number} start - Retained characters after 0x.
 * @param {number} end - Retained trailing characters.
 * @returns {string} Shortened address.
 */
export function shortenAddress(
    address,
    start = 6,
    end = 4
) {
    if (
        typeof address !== "string" ||
        !/^0x[a-fA-F0-9]{40}$/.test(address)
    ) {
        return "--";
    }

    const safeStart = Math.max(
        1,
        Math.min(
            40,
            Math.trunc(Number(start) || 6)
        )
    );

    const safeEnd = Math.max(
        1,
        Math.min(
            40 - safeStart,
            Math.trunc(Number(end) || 4)
        )
    );

    return (
        address.slice(0, safeStart + 2) +
        "..." +
        address.slice(-safeEnd)
    );
}

// ============================================================
// 10. GET ERROR MESSAGE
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

    if (typeof error === "string") {
        return error;
    }

    const candidates = [
        error.shortMessage,
        error.reason,
        error.info?.error?.message,
        error.data?.message,
        error.error?.message,
        error.message
    ];

    for (const message of candidates) {
        if (
            typeof message === "string" &&
            message.trim()
        ) {
            return message.trim();
        }
    }

    return String(error);
}

// ============================================================
// 11. VALIDATE WALLET ADDRESS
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
// 12. FORMAT TRANSACTION HASH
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
        !/^0x[a-fA-F0-9]{64}$/.test(hash)
    ) {
        return "--";
    }

    return (
        hash.slice(0, 10) +
        "..." +
        hash.slice(-8)
    );
}
