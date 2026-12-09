import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/* The public event catalog is a promise to integrators: subscribe to this and it will arrive.
   On 2026-12-09 an audit found 17 public types that nothing emitted, so merchants could subscribe
   to events that never fired, and 18 types that were emitted but appeared nowhere in the docs.
   These tests keep the catalog, the producers and the docs in step. */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
/* Normalized to LF: several of these files are checked out with CRLF line endings. */
const read = (relative) => readFileSync(path.join(repoRoot, relative), "utf8").replace(/\r\n/g, "\n");

function catalog() {
    const source = read("src/lib/events/types.ts");
    const reservedAt = source.indexOf("export const RESERVED_EVENT_TYPES");
    const allAt = source.indexOf("export const ALL_EVENT_TYPES");
    const names = (text) => [...new Set([...text.matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]))];
    return {
        publicTypes: names(source.slice(0, source.indexOf("export const PUBLIC_EVENT_TYPES"))),
        reservedTypes: names(source.slice(reservedAt, allAt)),
    };
}

/* Files that name event types without emitting them: the catalog itself, docs, the OpenAPI
   description, the signed-sample test route, inbound parsing, validation and unused builders. */
const NOT_PRODUCERS = [
    "src/lib/events/types.ts",
    "src/lib/events/builders.ts",
    "src/lib/events/enabledEvents.ts",
    "src/lib/events/constants.ts",
    "src/lib/subscriptions/inboundWebhook.ts",
    "src/app/api/openapi/",
    "src/app/api/webhooks/test/",
    "src/app/api/webhooks/subscript/",
    "src/app/docs/",
];

function productionSources() {
    const files = [];
    (function walk(dir) {
        for (const entry of readdirSync(path.join(repoRoot, dir), { withFileTypes: true })) {
            const relative = `${dir}/${entry.name}`;
            if (entry.isDirectory()) {
                if (entry.name !== "__tests__" && entry.name !== "node_modules") walk(relative);
            } else if (/\.(ts|tsx)$/.test(entry.name) && !NOT_PRODUCERS.some((skip) => relative.startsWith(skip))) {
                files.push(relative);
            }
        }
    })("src");
    return files.map((file) => read(file)).join("\n");
}

test("every public event type has a producer", () => {
    const { publicTypes } = catalog();
    const sources = productionSources();
    assert.ok(publicTypes.length > 20, "the catalog parser found the public types");
    const orphans = publicTypes.filter((type) => !sources.includes(`"${type}"`));
    assert.deepEqual(orphans, [], `Public event types with no producer (move them to RESERVED_EVENT_TYPES): ${orphans.join(", ")}`);
});

test("the docs event table lists exactly the public event types, on the page and in its plain-text copy", () => {
    const { publicTypes } = catalog();
    const samples = read("src/app/docs/_content/samples.ts");
    const table = samples.slice(samples.indexOf("export const WEBHOOK_EVENTS"), samples.indexOf("export const webhookPayloadCode"));
    const documented = [...table.matchAll(/\["([a-z_]+\.[a-z_]+)",/g)].map((m) => m[1]);
    assert.deepEqual([...documented].sort(), [...publicTypes].sort());
    assert.match(read("src/app/docs/webhooks/page.tsx"), /WEBHOOK_EVENTS\.map/);
    assert.match(read("src/app/docs/_content/markdown.ts"), /WEBHOOK_EVENTS\.map/);
});

test("every public event type is described in the OpenAPI webhooks section, and nothing else is", () => {
    const { publicTypes, reservedTypes } = catalog();
    const openapi = read("src/app/api/openapi/route.ts");
    const section = openapi.slice(openapi.indexOf("const WEBHOOK_EVENT_SUMMARIES"));
    const described = [...section.slice(0, section.indexOf("};")).matchAll(/"([a-z_]+\.[a-z_]+)":/g)].map((m) => m[1]);
    assert.deepEqual([...described].sort(), [...publicTypes].sort());
    assert.deepEqual(described.filter((type) => reservedTypes.includes(type)), []);
});

test("the docs never present a reserved type or a legacy alias as an event you receive", () => {
    const { reservedTypes } = catalog();
    const docs = [
        "src/app/docs/webhooks/page.tsx",
        "src/app/docs/subscriptions/page.tsx",
        "src/app/docs/_content/markdown.ts",
        "src/app/docs/_content/samples.ts",
    ].map(read).join("\n");
    const mentioned = reservedTypes.filter((type) => docs.includes(type));
    assert.deepEqual(mentioned, [], `Reserved types named in the docs: ${mentioned.join(", ")}`);
    /* subscription.created is the legacy name of subscription.activated. It may appear only in
       the sentence that explains the alias. */
    for (const match of docs.matchAll(/subscription\.created/g)) {
        const context = docs.slice(Math.max(0, match.index - 160), match.index + 40);
        assert.match(context, /know it as|legacy|alias/i, `subscription.created presented as a current event: …${context.trim()}`);
    }
});

test("the dashboard test buttons and the docs only offer events the test route accepts", () => {
    const route = read("src/app/api/webhooks/test/route.ts");
    const supportedBlock = route.slice(route.indexOf("const SUPPORTED_TEST_EVENTS"), route.indexOf("]);"));
    const supported = [...supportedBlock.matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]);
    assert.ok(supported.length > 0);

    const dashboard = read("src/app/dashboard/page.tsx");
    const buttonsBlock = dashboard.slice(dashboard.indexOf("const WEBHOOK_TEST_EVENTS"), dashboard.indexOf("] as const;", dashboard.indexOf("const WEBHOOK_TEST_EVENTS")));
    const buttons = [...buttonsBlock.matchAll(/\["([a-z_]+\.[a-z_]+)",/g)].map((m) => m[1]);
    assert.ok(buttons.length > 0, "found the dashboard test buttons");
    assert.deepEqual(buttons.filter((type) => !supported.includes(type)), []);

    const markdown = read("src/app/docs/_content/markdown.ts");
    const sentence = markdown.slice(markdown.indexOf("It can send"), markdown.indexOf("Send\n", markdown.indexOf("It can send")) + 4);
    const documented = [...sentence.matchAll(/([a-z_]+\.[a-z_]+)/g)].map((m) => m[1]);
    assert.deepEqual([...documented].sort(), [...supported].sort());
});

test("the CLI trigger only simulates public event types", () => {
    const { publicTypes } = catalog();
    const trigger = read("packages/cli/src/commands/trigger.ts");
    const list = trigger.slice(trigger.indexOf("const KNOWN_EVENTS"), trigger.indexOf("] as const"));
    const simulated = [...list.matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map((m) => m[1]);
    assert.ok(simulated.length > 0);
    assert.deepEqual(simulated.filter((type) => !publicTypes.includes(type)), []);
});
