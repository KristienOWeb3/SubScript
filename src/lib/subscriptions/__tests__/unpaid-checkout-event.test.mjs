import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
    return readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
}

/* POST /api/v1/subscriptions creates an unpaid checkout. It used to announce that with
   subscription.activated and status "incomplete", so a merchant that unlocked access on
   subscription.activated without reading status handed out access before any payment. The
   catalog types subscription.activated as status "active" with a transaction hash, and the
   OpenAPI spec calls it "on-chain confirmation received". */
test("creating an API subscription checkout emits checkout.created, never subscription.activated", () => {
    const route = source("src/app/api/v1/subscriptions/route.ts");

    assert.doesNotMatch(route, /dispatchDurableSubscriptionWebhook\(\s*merchantAddress,\s*"subscription\.activated"/);
    assert.match(route, /dispatchDurableSubscriptionWebhook\(merchantAddress, "checkout\.created"/);
    /* Recorded against the checkout session, not a subscription that does not exist yet. */
    assert.match(route, /`checkout-created:\$\{link\.id\}`, \{ type: "checkout_session", id: link\.id \}/);
    assert.match(route, /checkout_url: checkoutUrl/);
});

test("subscription.activated is only sent with status active", () => {
    const subscribe = source("src/app/api/user/subscription/subscribe/route.ts");
    const calls = subscribe.split('"subscription.activated", subscriptionWebhookData({').slice(1);
    assert.ok(calls.length > 0, "the subscribe route should still emit subscription.activated");
    for (const call of calls) {
        assert.match(call.slice(0, 200), /status: "active"/);
    }
});

test("the dispatcher records a resource override and otherwise defaults to the subscription", () => {
    const delivery = source("src/lib/subscriptions/webhookDelivery.ts");
    assert.match(delivery, /resource\?: \{ type: string; id: string \}/);
    assert.match(delivery, /const resourceType = resource\?\.type \?\? "subscription";/);
});
