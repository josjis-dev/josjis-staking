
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
 * ============================================================
 */

// ============================================================
// 1. LOAD CENTRAL TOKEN CONFIGURATION
// ============================================================

import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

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

function normalizeJJSAmount(value) {
    if (
        typeof value === "number" &&
        !Number.isSafeInteger(value)
    ) {
        throw new Error(
            "Invalid JJS base-unit amount."
        );
    }

    if (
        typeof value !== "bigint" &&
        typeof value !== "number" &&
        typeof value !== "string"
    ) {
        throw new Error(
            "Invalid JJS base-unit amount."
        );
    }

    if (
        typeof value === "string" &&
        !/^-?\d+$/.test(value.trim())
    ) {
        throw new Error(
            "Invalid JJS base-unit amount."
        );
    }

    return BigInt(value ?? 0);
}

// ============================================================
// 3. NORMALIZE DISPLAY PRECISION
// ============================================================

function normalizePrecision(
    precision,
    fallback = 4
) {
    const value = Number(precision);

    if (!Number.isFinite(value)) {
        return Math.min(
            JJS_DECIMALS,
            Math.max(0, fallback)
        );
    }

    return Math.max(
        0,
        Math.min(
            JJS_DECIMALS,
            Math.trunc(value)
        )
    );
}

// ============================================================
// 4. FORMAT JJS AMOUNT
// ============================================================

export function formatJJS(
    value,
    precision = 4
) {
    try {
        const amount = normalizeJJSAmount(value);

        const negative = amount < 0n;

        const absoluteAmount = negative
            ? -amount
            : amount;

        const whole = absoluteAmount / JJS_UNIT;
        const fraction = absoluteAmount % JJS_UNIT;

        const safePrecision = normalizePrecision(
            precision,
            4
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
// 5. FORMAT JJS FOR NUMERIC INPUT
// ============================================================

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

        const safePrecision = normalizePrecision(
            precision,
            JJS_DECIMALS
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
// 6. PARSE JJS AMOUNT
// ============================================================

export function parseJJS(value) {
    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        throw new Error(
            "Invalid JJS amount."
        );
    }

    if (
        typeof value === "number" &&
        !Number.isFinite(value)
    ) {
        throw new Error(
            "Invalid JJS amount."
        );
    }

    const amount = String(value).trim();

    if (!amount) {
        throw new Error(
            "Enter a valid JJS amount."
        );
    }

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
            (
                fraction +
                "0".repeat(JJS_DECIMALS)
            ).slice(0, JJS_DECIMALS) || "0"
        )
        : 0n;

    return (
        BigInt(whole) * JJS_UNIT +
        fractionalUnits
    );
}

// ============================================================
// 7. FORMAT COUNTDOWN
// ============================================================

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
// 8. GET TIME REMAINING
// ============================================================

export function getTimeRemaining(unlockTime) {
    try {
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

    } catch {
        return 0;
    }
}

// ============================================================
// 9. FORMAT DATE
// ============================================================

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
// 10. SHORTEN WALLET ADDRESS
// ============================================================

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
// 11. GET ERROR MESSAGE
// ============================================================

export function getErrorMessage(error) {
    if (!error) {
        return "Unknown error.";
    }

    if (typeof error === "string") {
        return error.trim() || "Unknown error.";
    }

    const visited = new Set();

    function findMessage(value, depth = 0) {
        if (
            value === null ||
            value === undefined ||
            depth > 5
        ) {
            return null;
        }

        if (typeof value === "string") {
            return value.trim() || null;
        }

        if (typeof value !== "object") {
            return null;
        }

        if (visited.has(value)) {
            return null;
        }

        visited.add(value);

        const preferredFields = [
            "shortMessage",
            "reason",
            "message"
        ];

        for (const field of preferredFields) {
            const candidate = value[field];

            if (
                typeof candidate === "string" &&
                candidate.trim()
            ) {
                return candidate.trim();
            }
        }

        const nestedFields = [
            "error",
            "info",
            "data",
            "cause",
            "response"
        ];

        for (const field of nestedFields) {
            const message = findMessage(
                value[field],
                depth + 1
            );

            if (message) {
                return message;
            }
        }

        return null;
    }

    return (
        findMessage(error) ||
        "An unexpected error occurred."
    );
}

// ============================================================
// 12. VALIDATE WALLET ADDRESS
// ============================================================

export function isValidAddress(address) {
    return (
        typeof address === "string" &&
        /^0x[a-fA-F0-9]{40}$/.test(address)
    );
}

// ============================================================
// 13. FORMAT TRANSACTION HASH
// ============================================================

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
