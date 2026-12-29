import test from "node:test";
import assert from "node:assert/strict";
import { isTransientRpcError } from "../../modules/rpc-error-classifier.mjs";

test("recognizes common transient RPC error codes", () => {
    for (const code of [
        "NETWORK_ERROR",
        "TIMEOUT",
        "ECONNRESET",
        "ETIMEDOUT",
        "UND_ERR_SOCKET"
    ]) {
        assert.equal(isTransientRpcError({ code }), true, code);
    }
});

test("recognizes transient HTTP response statuses", () => {
    for (const status of [408, 425, 429, 500, 502, 503, 504]) {
        assert.equal(isTransientRpcError({ response: { status } }), true, String(status));
    }
});

test("recognizes nested network and rate-limit messages", () => {
    assert.equal(
        isTransientRpcError({
            error: {
                info: {
                    message: "request timed out"
                }
            }
        }),
        true
    );

    assert.equal(
        isTransientRpcError({
            message: "Too many requests; rate limit exceeded"
        }),
        true
    );
});

test("does not classify contract reverts as transient", () => {
    assert.equal(
        isTransientRpcError({
            code: "CALL_EXCEPTION",
            shortMessage: "execution reverted"
        }),
        false
    );
});

test("does not classify wallet rejection or validation errors as transient", () => {
    assert.equal(
        isTransientRpcError({
            code: "ACTION_REJECTED",
            message: "user rejected transaction"
        }),
        false
    );

    assert.equal(
        isTransientRpcError(new Error("Invalid staking position ID.")),
        false
    );
});

test("handles empty, primitive, and circular errors safely", () => {
    assert.equal(isTransientRpcError(null), false);
    assert.equal(isTransientRpcError("ordinary application error"), false);

    const error = { message: "connection reset" };
    error.cause = error;

    assert.equal(isTransientRpcError(error), true);
});
