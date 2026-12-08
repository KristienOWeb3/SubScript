import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError } from "@/lib/apiErrors";
import { authenticateMerchantApiKey } from "@/lib/v1/merchantAuth";
import { vaultScopeForKeyMode } from "@/lib/vault/environment";

function formatVault(vault: any) {
    return {
        id: vault.id,
        userAddress: vault.userAddress,
        merchantAddress: vault.merchantAddress,
        active: vault.active,
        balanceUsdc: vault.balanceUsdc.toString(),
        commitUsdc: vault.commitUsdc.toString(),
        owedUsdc: vault.owedUsdc.toString(),
        accruedUsageUsdc: vault.accruedUsageUsdc.toString(),
        remainingUsdc: (vault.balanceUsdc > vault.accruedUsageUsdc
            ? vault.balanceUsdc - vault.accruedUsageUsdc
            : BigInt(0)).toString(),
        thresholdUsdc: vault.thresholdUsdc.toString(),
        topUpAmountUsdc: vault.topUpAmountUsdc.toString(),
        monthlyLimitUsdc: vault.monthlyLimitUsdc.toString(),
        monthlySpentUsdc: vault.monthlySpentUsdc.toString(),
        cycleStart: vault.cycleStart,
        lockedUntil: vault.lockedUntil,
        disputed: vault.disputed,
        environment: vault.environment,
        settlementChainId: vault.settlementChainId.toString(),
        lastTopUpAt: vault.lastTopUpAt,
        createdAt: vault.createdAt,
        updatedAt: vault.updatedAt,
    };
}

export async function GET(request: Request) {
    const requestId = crypto.randomUUID();
    try {
        /* Same key checks as report-usage and the v1 API. The key's mode decides which
           environment's vault this can read: sk_test_ sees testnet, sk_live_ sees mainnet. */
        if (!request.headers.get("authorization")?.startsWith("Bearer ")) {
            return apiError({
                status: 401,
                code: "unauthorized",
                requestId,
                message: "Unauthorized: pass 'Authorization: Bearer sk_live_...' (or sk_test_...) from Dashboard -> Developers -> API keys.",
            });
        }
        const auth = await authenticateMerchantApiKey(request);
        if (!auth.ok) {
            return apiError({
                status: auth.status,
                code: auth.status === 403 ? "forbidden" : "unauthorized",
                requestId,
                message: auth.error,
            });
        }
        const scope = vaultScopeForKeyMode(auth.mode);

        const { searchParams, origin } = new URL(request.url);
        const userAddress = searchParams.get("userAddress") || searchParams.get("customer") || "";
        if (!/^0x[a-fA-F0-9]{40}$/.test(userAddress)) {
            return apiError({
                status: 400,
                code: "invalid_user_address",
                requestId,
                message: "Bad Request: userAddress must be a 0x wallet address.",
            });
        }

        const merchantAddress = auth.merchantAddress;
        const normalizedUser = userAddress.toLowerCase();
        const vault = await prisma.meteredVault.findUnique({
            where: {
                userAddress_merchantAddress_environment_settlementChainId: {
                    userAddress: normalizedUser,
                    merchantAddress,
                    environment: scope.environment,
                    settlementChainId: BigInt(scope.settlementChainId),
                },
            },
        });

        if (!vault) {
            return NextResponse.json({
                success: true,
                exists: false,
                active: false,
                code: "NO_VAULT",
                userAddress: normalizedUser,
                merchantAddress,
                message: "No vault exists for this user and merchant yet.",
                onboarding: {
                    dashboardUrl: `${origin}/dashboard/user?tab=commit&merchantAddress=${encodeURIComponent(merchantAddress)}`,
                    action: "Ask the customer to open SubScript, choose Commit, select your merchant address, and escrow the required amount.",
                },
            }, { status: 200 });
        }

        const userAccount = await prisma.userEmbeddedWallet.findUnique({
            where: { walletAddress: normalizedUser },
            select: { email: true, emailVerifiedAt: true },
        });
        const verifiedOwner = Boolean(userAccount?.email && userAccount.emailVerifiedAt);

        return NextResponse.json({
            success: true,
            exists: true,
            active: vault.active,
            code: vault.active ? "VAULT_ACTIVE" : "VAULT_INACTIVE",
            vault: formatVault(vault),
            verifiedOwner,
            onboarding: vault.active ? null : {
                dashboardUrl: `${origin}/dashboard/user?tab=commit&merchantAddress=${encodeURIComponent(merchantAddress)}`,
                action: "Ask the customer to re-commit from the SubScript user dashboard before granting more metered service.",
            },
        }, { status: 200 });
    } catch (error: any) {
        console.error(`Vault status error [${requestId}]:`, error);
        return apiError({
            status: 500,
            code: "internal_error",
            requestId,
            message: "Internal Server Error. Quote the request_id when reporting this.",
        });
    }
}
