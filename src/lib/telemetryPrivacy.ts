const PRIVATE_KEY = /^(?:pin|currentPin|newPin|otp|password|salt|pin_hash|token|stepUpToken|authorization|cookie|set-cookie|body|requestBody|x-step-up-token|x-transaction-pin-token)$/i;

/* Sentry keeps live SDK objects (scopes, which reach the client and its tracer, which point back
   at the client) under `sdkProcessingMetadata` on the event it hands to beforeSend. The SDK reads
   them after beforeSend returns and strips the field before sending, so it never leaves the
   process: pass it through untouched instead of walking it. */
const SDK_INTERNAL_KEYS = new Set(["sdkProcessingMetadata"]);

/* The rest of the event is JSON-shaped and Sentry normalizes it to depth 3 or so, so this cap is
   only a backstop against a stack overflow if something unexpected nests deeper. */
const MAX_DEPTH = 64;

export function redactFinancialCredentials<T>(event: T): T {
    /* Objects on the current path. A reference back to one of them is a cycle: walking it would
       recurse forever (RangeError: Maximum call stack size exceeded), and Sentry would then drop
       the original event and report that RangeError instead. */
    const ancestors = new WeakSet<object>();

    const visit = (value: unknown, depth: number): unknown => {
        if (!value || typeof value !== "object") return value;
        if (ancestors.has(value)) return "[Circular]";
        if (depth >= MAX_DEPTH) return "[MaxDepth]";

        ancestors.add(value);
        try {
            if (Array.isArray(value)) return value.map((item) => visit(item, depth + 1));
            return Object.fromEntries(
                Object.entries(value).map(([key, item]) => {
                    if (depth === 0 && SDK_INTERNAL_KEYS.has(key)) return [key, item];
                    return [key, PRIVATE_KEY.test(key) ? "[Filtered]" : visit(item, depth + 1)];
                }),
            );
        } finally {
            ancestors.delete(value);
        }
    };

    const cleaned = visit(event, 0) as any;
    if (cleaned?.request && /\/api\/(?:user|merchant|execute-tx|auth)(?:\/|$)/.test(cleaned.request.url ?? "")) {
        delete cleaned.request.data;
        delete cleaned.request.cookies;
    }
    return cleaned as T;
}
