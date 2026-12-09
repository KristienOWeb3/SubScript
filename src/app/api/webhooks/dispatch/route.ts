import { NextResponse } from "next/server";
import crypto from "crypto";
import { sanitizeInput } from "@/utils/security";
import { recordMerchantEvent } from "@/lib/events/recordMerchantEvent";
import { checkMerchantTier1 } from "@/lib/v1/merchantAuth";
import { isPublicEventType, resolveEventType } from "@/lib/events/types";

export async function POST(request: Request) {
    try {
        const authHeader = request.headers.get("Authorization");
        const expectedSecret = process.env.KEEPER_SECRET;
        if (!expectedSecret) {
            return NextResponse.json({ error: "Internal Server Error: Keeper secret key configuration missing" }, { status: 500 });
        }
        
        const expectedAuth = `Bearer ${expectedSecret}`;
        const authDigest = crypto.createHash("sha256").update(authHeader || "").digest();
        const expectedDigest = crypto.createHash("sha256").update(expectedAuth).digest();

        if (!authHeader || !crypto.timingSafeEqual(authDigest, expectedDigest)) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
            return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
        }

        const sanitizedBody = sanitizeInput(body);
        const { walletAddress, event, data } = sanitizedBody;

        if (
            typeof walletAddress !== "string" ||
            !/^0x[a-fA-F0-9]{40}$/.test(walletAddress) ||
            typeof event !== "string" ||
            !data ||
            typeof data !== "object"
        ) {
            return NextResponse.json(
                { error: "Malformed payload parameters" },
                { status: 400 }
            );
        }

        /* Legacy names (subscription.created, subscription.cancelled, ...) are translated to the
           canonical type merchants receive. A name nothing may emit used to reach
           recordMerchantEvent, throw there, and come back as an opaque 500. */
        const eventType = resolveEventType(event);
        if (!eventType || !isPublicEventType(eventType)) {
            return NextResponse.json(
                { error: `Event type '${event}' can't be dispatched. Use a public event type from src/lib/events/types.ts.` },
                { status: 400 }
            );
        }

        const normalizedWallet = walletAddress.toLowerCase();

        const isTier1 = await checkMerchantTier1(normalizedWallet);
        if (!isTier1) {
            console.warn(`[dispatch] Skip dispatch: Merchant ${normalizedWallet} does not have Tier 1 verification.`);
            return NextResponse.json({ error: "Forbidden: Event dispatching requires Tier 1 KYC verification." }, { status: 403 });
        }

        /* Record the event and fan out to endpoints asynchronously.
           No network I/O happens in this request path (Finding 80). */
        const resourceType = String(data.resource_type || eventType.split(".")[0] || "unknown");
        const resourceId = String(data.resource_id || data.id || "");
        const resourceVersion = Number(data.resource_version || data.version || 1);

        const dispatchEnvironment = (data.environment === "LIVE" || process.env.NEXT_PUBLIC_ENVIRONMENT === "mainnet") ? "LIVE" : "TEST";
        const result = await recordMerchantEvent({
            merchantAddress: normalizedWallet,
            environment: dispatchEnvironment as "TEST" | "LIVE",
            eventType,
            resourceType,
            resourceId,
            resourceVersion,
            data: data as Record<string, unknown>,
            correlationId: data.correlation_id || crypto.randomUUID(),
            causationId: data.causation_id,
            transitionKey: `dispatch_${normalizedWallet}_${eventType}_${Date.now()}`,
        });

        return NextResponse.json({
            success: true,
            message: `Event recorded. ${result.queued} delivery(s) queued for async dispatch.`,
            dispatchedCount: result.queued,
            eventId: result.eventId,
        });
    } catch (error: any) {
        console.error("Webhook dispatch error:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
