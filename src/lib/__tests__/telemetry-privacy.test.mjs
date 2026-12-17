import assert from "node:assert/strict";
import test from "node:test";
import { redactFinancialCredentials } from "../telemetryPrivacy.ts";

test("filters credential keys at any depth", () => {
    const out = redactFinancialCredentials({
        request: { url: "https://x.test/api/pay", headers: { authorization: "Bearer a", cookie: "c" } },
        extra: { nested: [{ pin: "1234", otp: "999", keep: "ok" }] },
    });
    assert.equal(out.request.headers.authorization, "[Filtered]");
    assert.equal(out.request.headers.cookie, "[Filtered]");
    assert.deepEqual(out.extra.nested, [{ pin: "[Filtered]", otp: "[Filtered]", keep: "ok" }]);
});

test("drops request data and cookies on sensitive API routes", () => {
    const out = redactFinancialCredentials({ request: { url: "https://x.test/api/user/pin", data: "{}", cookies: { a: "b" } } });
    assert.equal(out.request.data, undefined);
    assert.equal(out.request.cookies, undefined);
});

test("does not overflow the stack on a self-referencing event", () => {
    // Shape of what the Sentry SDK hangs on a transaction: a scope whose client reaches its
    // tracer, whose sampler points back at the client.
    const client = { _options: { dsn: "d" } };
    client._tracer = { _sampler: { _client: client } };
    const scope = { _client: client, _tags: {} };
    const event = {
        type: "transaction",
        contexts: { trace: { op: "http.server" } },
        sdkProcessingMetadata: { capturedSpanScope: scope, capturedSpanIsolationScope: scope },
        extra: {},
    };
    event.extra.self = event.extra; // a cycle in the payload itself

    const out = redactFinancialCredentials(event);
    assert.equal(out.extra.self, "[Circular]");
    // SDK internals are passed through by reference, untouched, so the SDK can still use them.
    assert.equal(out.sdkProcessingMetadata, event.sdkProcessingMetadata);
    assert.equal(out.sdkProcessingMetadata.capturedSpanScope, scope);
});

test("the old walker overflowed on the same shape", () => {
    const visit = (value) => {
        if (Array.isArray(value)) return value.map(visit);
        if (!value || typeof value !== "object") return value;
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
    };
    const client = {};
    client._tracer = { _sampler: { _client: client } };
    assert.throws(() => visit({ sdkProcessingMetadata: { capturedSpanScope: { _client: client } } }), RangeError);
});

test("repeated references that are not cycles are kept", () => {
    const shared = { a: 1 };
    const out = redactFinancialCredentials({ x: shared, y: [shared, shared] });
    assert.deepEqual(out, { x: { a: 1 }, y: [{ a: 1 }, { a: 1 }] });
});

test("very deep payloads are capped instead of overflowing", () => {
    let deep = {};
    const root = deep;
    for (let i = 0; i < 20000; i++) deep = deep.next = {};
    assert.doesNotThrow(() => redactFinancialCredentials(root));
});
