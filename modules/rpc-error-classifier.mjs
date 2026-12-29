const TRANSIENT_CODES = new Set([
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

const TRANSIENT_MESSAGE_PATTERN =
    /timed?\\s*out|timeout|network error|fetch failed|failed to fetch|socket hang up|connection (?:reset|refused|closed|aborted)|dns|rate limit|too many requests|service unavailable|bad gateway|gateway timeout|rpc endpoint.{0,50}(?:failed|unavailable)|all rpc.{0,30}failed/i;

export function isTransientRpcError(error) {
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
            transientCodeFound ||= TRANSIENT_CODES.has(code);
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

    return (
        transientCodeFound ||
        transientStatusFound ||
        TRANSIENT_MESSAGE_PATTERN.test(messages.join(" "))
    );
}
