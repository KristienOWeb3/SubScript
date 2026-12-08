/* Public lookup for a single merchant subscription plan — powers the shareable
   /subscribe/[planId] page so a brand-new customer (no DM, no session) can see
   what they're subscribing to before they sign in. Read-only; active plans only. */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAccountRole } from "@/lib/accounts/roles";
import { resolveMerchantDisplayName } from "@/lib/merchants/identity";
import { readSubscriptionCheckoutMeta, subscriptionCheckoutPeriod } from "@/lib/subscriptionCheckout";
import { formatPromotion, isPromotionLive, type PromotionRow } from "@/lib/subscriptions/promotions";

type RouteContext = {
    params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
    try {
        const { id } = await params;
        if (!id) {
            return NextResponse.json({ error: "Missing plan id" }, { status: 400 });
        }

        const merchantPlan = await prisma.merchantPlan.findUnique({ where: { id } }).catch(() => null);
        const checkout = !merchantPlan
            ? await prisma.paymentLink.findUnique({ where: { id } }).catch(() => null)
            : null;
        const checkoutMeta = readSubscriptionCheckoutMeta(checkout?.stateSnapshot);
        if ((!merchantPlan || !merchantPlan.active)
            && (!checkout || !checkout.active || !["PENDING", "PROCESSING"].includes(checkout.status) || !checkoutMeta)) {
            return NextResponse.json({ error: "Plan not found or inactive" }, { status: 404 });
        }
        const plan = merchantPlan?.active ? merchantPlan : {
            id: checkout!.id,
            name: checkout!.title,
            description: checkout!.description,
            detailsUrl: null,
            amountUsdc: checkout!.amountUsdc,
            periodSeconds: subscriptionCheckoutPeriod(checkoutMeta!),
            minCommitmentSeconds: BigInt(checkoutMeta!.minCommitmentSeconds || 0),
            merchantAddress: checkout!.merchantAddress,
            checkoutSessionId: checkout!.id,
            successUrl: checkoutMeta!.successUrl,
            cancelUrl: checkoutMeta!.cancelUrl,
        };

        const merchantAddress = plan.merchantAddress.toLowerCase();
        const [merchant, role] = await Promise.all([
            prisma.merchant.findUnique({
                where: { walletAddress: merchantAddress },
                select: { verified: true, profilePic: true, displayName: true },
            }).catch(() => null),
            getAccountRole(merchantAddress).catch(() => null),
        ]);

        const merchantName = resolveMerchantDisplayName(merchant?.displayName);

        /* Live introductory offer on catalog plans (checkout sessions carry none). The
           subscribe page uses it to disclose due-today vs recurring price BEFORE the
           customer authorizes; eligibility (once-per-customer, new-customers-only) is
           re-checked at subscribe time. */
        const livePromotion = merchantPlan?.active
            ? await prisma.merchantPlanPromotion.findFirst({
                where: { planId: merchantPlan.id, active: true },
            }).catch(() => null)
            : null;
        const promotion = livePromotion && isPromotionLive(livePromotion as PromotionRow)
            ? formatPromotion(livePromotion as PromotionRow)
            : null;

        return NextResponse.json({
            success: true,
            plan: {
                id: plan.id,
                name: plan.name,
                description: plan.description ?? null,
                detailsUrl: plan.detailsUrl ?? null,
                amountUsdc: plan.amountUsdc.toString(),
                periodSeconds: plan.periodSeconds.toString(),
                minCommitmentSeconds: (plan.minCommitmentSeconds ?? BigInt(0)).toString(),
                merchantAddress,
                checkoutSessionId: "checkoutSessionId" in plan ? plan.checkoutSessionId : undefined,
                successUrl: "successUrl" in plan ? plan.successUrl : undefined,
                cancelUrl: "cancelUrl" in plan ? plan.cancelUrl : undefined,
                promotion,
            },
            merchant: {
                address: merchantAddress,
                name: merchantName,
                alias: null,
                profilePic: merchant?.profilePic || null,
                verified: Boolean(merchant?.verified),
                isEnterprise: role === "ENTERPRISE",
            },
        }, { status: 200 });
    } catch (error: any) {
        console.error("Public plan lookup failed:", error);
        /* Public route: log the error, never return it. */
        return NextResponse.json({ error: "Failed to load plan" }, { status: 500 });
    }
}
