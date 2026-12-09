"use client";

import { ensureTransactionPinSetup, fetchWithTransactionPin } from "@/lib/client/transactionPin";
import { cancelTransactionPinPrompt } from "@/components/TransactionPinPrompt";

import { useMemo, useState, useEffect, useLayoutEffect, useCallback, useRef, Fragment } from "react";
import { ethers } from "ethers";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import MerchantDashboardNav from "@/components/dashboard/MerchantDashboardNav";
import MerchantOverview from "@/components/dashboard/MerchantOverview";
import NotificationBell from "@/components/dashboard/NotificationBell";
import DashboardSkeleton from "@/components/DashboardSkeleton";
import Skeleton from "@/components/ui/Skeleton";
import Toast from "@/components/ui/Toast";
import { SkeletonCard, SkeletonRows, SkeletonStatGrid } from "@/components/ui/skeletons";
import { APP_ROUTES, getDashboardUrl, getAdminUrl } from "@/utils/navigation";
import { compressAvatarImage } from "@/utils/imageCompression";
import { buildCheckoutUrl, buildSubscribeUrl } from "@/lib/checkoutUrl";
import { buildWalletAuthMessage } from "@/lib/walletAuthMessage";
import WithdrawModal from "@/components/WithdrawModal";
import SendWalletModal from "@/components/SendWalletModal";
import QrScannerModal from "@/components/QrScannerModal";
import { resolveScannedTarget } from "@/lib/qr/scanTargets";
import ConfirmModal from "@/components/ConfirmModal";
import MerchantDisplayNameModal from "@/components/dashboard/MerchantDisplayNameModal";
import PayoutDestinationNoticeModal, { hasSeenPayoutDestinationNotice, markPayoutDestinationNoticeSeen } from "@/components/dashboard/PayoutDestinationNoticeModal";
import MerchantPreviewModal from "@/components/dashboard/MerchantPreviewModal";
import DurationPicker from "@/components/DurationPicker";
import KycVerificationPanel from "@/components/KycVerificationPanel";
import SupportChatModal from "@/components/support/SupportChatModal";
import { useAccount, useConfig, useConnect, useDisconnect, useWriteContract, useSwitchChain, useReadContract, useSignMessage } from "wagmi";
import { getAccount } from "wagmi/actions";
import { injected } from "wagmi/connectors";
import {
    createPublicClient,
    http,
    formatUnits,
    parseUnits,
} from "viem";
import { activeArcChain } from "@/lib/wagmi";
import { arcHttp } from "@/lib/arc/transport";
import { 
    Activity, Key, Code2, Webhook, ArrowRightLeft, 
    ShieldAlert, Copy, Check, Eye, EyeOff, RotateCw, 
    RefreshCw, Sliders, CheckCircle, AlertTriangle,
    Loader2, Award, Crown, ExternalLink, LogOut,
    Wallet, Shield, BarChart3, Link2, QrCode, Lock, Building2,
    Play, Pause, Trash2, Globe, ArrowDown, ArrowUpRight, ArrowUp, ChevronDown, ChevronRight, User, Share2,
    ShieldCheck, KycVerificationPendingIcon, Save, SquaresFour, MessageSquare, HelpCircle, Send, Terminal, Bell, Search, ChevronLeft, ArrowLeft,
    Settings, CheckoutPlaybook, ThemePicker, TransactionLogs
} from "@/components/icons";
import { useTheme } from "@/hooks/useTheme";
import { useSwipeTabs } from "@/hooks/useSwipeTabs";
import { QRCode } from "react-qrcode-logo";
import type { MerchantAnalyticsSummary, MerchantSubscriptionDetail } from "@/lib/analytics/merchantSubscriptions";
import { PayrollContent } from "@/app/dashboard/payroll/PayrollContent";
import MerchantReceiveModal from "@/components/dashboard/MerchantReceiveModal";
import { formatWalletError } from "@/lib/walletErrors";

import {

    SUBSCRIPT_ROUTER_ADDRESS,
    STANDARD_CONTRACT_ADDRESS,
    USDC_NATIVE_GAS_ADDRESS,
    CONFIDENTIAL_CONTRACT_ADDRESS
} from "@/lib/contracts/constants";
import { STANDARD_SUBSCRIPT_ABI, SUBSCRIPT_ROUTER_ABI, USDC_ERC20_ABI, CONFIDENTIAL_CONTRACT_ABI } from "@/lib/contracts/abis";
import FinancialStatusBadge from "@/components/FinancialStatusBadge";
import { COMMIT_LIVE_REFRESH_MS } from "@/lib/vault/liveRefresh";

const TEST_PUBLISHABLE_KEY = "pk_test_51Px9800Z7Z4M19XQY1R93B";

const publicClient = createPublicClient({
    chain: activeArcChain,
    transport: arcHttp(),
});

const ERC20_ABI = USDC_ERC20_ABI;
const ROUTER_ABI = SUBSCRIPT_ROUTER_ABI;
const STANDARD_ABI = STANDARD_SUBSCRIPT_ABI;


type TabId = "overview" | "advanced" | "payment-links" | "plans" | "apikeys" | "checkout" | "webhooks" | "settings" | "payroll" | "offramp";

type MerchantSubView =
    | "menu"
    | "profile"
    | "appearance"
    | "dns"
    | "kyc"
    | "dunning"
    | "transactions"
    | "notifications"
    | "security"
    | "support";

type MerchantPlan = {
    id: string;
    targetSubscriber?: string | null;
    merchantAddress: string;
    name: string;
    description?: string | null;
    detailsUrl?: string | null;
    amountUsdc: string;
    periodSeconds: string;
    active: boolean;
};

type PlanPromotion = {
    id: string;
    planId: string;
    name: string;
    discountType: string;
    discountBps: number | null;
    regularAmountUsdc: string;
    introductoryAmountUsdc: string;
    introductoryCycles: number;
    startsAt: string | null;
    expiresAt: string | null;
    maxRedemptions: number | null;
    redemptionCount: number;
    newCustomersOnly: boolean;
    active: boolean;
};

const PLAN_DESCRIPTION_MAX = 300;

const formatApiKeyFingerprint = (value: string | null | undefined) => {
    if (!value) return null;
    if (value.includes("...")) return value;
    if (value.length <= 12) return "••••••••";
    return `${value.slice(0, 12)}...${value.slice(-4)}`;
};

const formatPlanAmount = (micros: string) => {
    try {
        return Number(formatUnits(BigInt(micros), 6)).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    } catch {
        return "0.00";
    }
};

const limitDecimals = (value: string, maxDecimals: number = 6): string => {
    if (!value || !value.includes(".")) return value;
    const [integer, fraction] = value.split(".");
    return `${integer}.${fraction.slice(0, maxDecimals)}`;
};

const formatPlanPeriod = (seconds: string) => {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return "cycle";
    const days = Math.round(value / 86400);
    if (days === 1) return "day";
    if (days === 7) return "week";
    if (days >= 28 && days <= 31) return "month";
    if (days >= 364 && days <= 366) return "year";
    return `${days} days`;
};

const formatUsdcMicros = (value: any) => {
    try {
        const micros = BigInt(String(value ?? "0"));
        const unit = BigInt(1_000_000);
        const sign = micros < BigInt(0) ? "-" : "";
        const absolute = micros < BigInt(0) ? -micros : micros;
        const whole = absolute / unit;
        const fraction = (absolute % unit).toString().padStart(6, "0").slice(0, 2);
        return `${sign}${whole.toString()}.${fraction}`;
    } catch {
        return "0.00";
    }
};


const microsToNumber = (value: any) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
};

const shortenHash = (value: string | undefined) => {
    if (!value) return "";
    if (value.length <= 14) return value;
    return `${value.slice(0, 8)}...${value.slice(-6)}`;
};

const comingSoonMerchantSettings = new Set([
    "pushEnabled",
    "payoutSettlementEnabled",
    "disputeAlertsEnabled",
    "securityMultiSigEnabled",
]);

const WEBHOOK_TEST_EVENTS = [
    ["payment.succeeded", "Send payment.succeeded"],
    ["checkout.created", "Send checkout.created"],
    ["subscription.activated", "Send subscription.activated"],
    ["subscription.renewed", "Send subscription.renewed"],
    ["subscription.canceled", "Send subscription.canceled"],
] as const;

export default function DashboardPage() {
    const router = useRouter();
    const [isMounted, setIsMounted] = useState(false);
    const { address: realAddress, isConnected: realIsConnected, chainId } = useAccount();
    const { connect, connectors, error: connectError, isError: isConnectError, isPending: isConnecting } = useConnect();
    const { disconnect } = useDisconnect();
    const { writeContractAsync } = useWriteContract();
    const walletConfig = useConfig();
    const { switchChain, switchChainAsync } = useSwitchChain();
    /* Soulbound Access Key (SBT) State removed because SBT infrastructure is deleted */

    /* Payment Links States */
    const [paymentLinks, setPaymentLinks] = useState<any[]>([]);
    const [isLinksLoading, setIsLinksLoading] = useState(false);
    const [initialLinksFetched, setInitialLinksFetched] = useState(false);
    const [merchantPlans, setMerchantPlans] = useState<MerchantPlan[]>([]);
    const [planPromotions, setPlanPromotions] = useState<PlanPromotion[]>([]);
    const [isPlansLoading, setIsPlansLoading] = useState(false);
    const [initialPlansFetched, setInitialPlansFetched] = useState(false);
    const [planName, setPlanName] = useState("");
    const [planDescription, setPlanDescription] = useState("");
    const [planDetailsUrl, setPlanDetailsUrl] = useState("");
    const [planAmountUsdc, setPlanAmountUsdc] = useState("");
    const [planPeriodDays, setPlanPeriodDays] = useState("30");
    const [planError, setPlanError] = useState<string | null>(null);
    const [planSuccess, setPlanSuccess] = useState<string | null>(null);

    const [linkTitle, setLinkTitle] = useState("");
    const [linkDescription, setLinkDescription] = useState("");
    const [linkAmountUsdc, setLinkAmountUsdc] = useState("");
    const [linkDurationMinutes, setLinkDurationMinutes] = useState(1440); /* Default to 24 hours (1440 mins) */
    const [linkExternalReference, setLinkExternalReference] = useState("");
    const [linkMaxUses, setLinkMaxUses] = useState("1");
    const [linkInvoiceNumber, setLinkInvoiceNumber] = useState("");
    const [linkDueDate, setLinkDueDate] = useState("");
    const [linkPayerEmail, setLinkPayerEmail] = useState("");

    /* Configurable dunning: failed renewal attempts before the keeper stops a customer sub. */
    const [dunningMaxFailures, setDunningMaxFailures] = useState("4");
    const [dunningLoaded, setDunningLoaded] = useState(false);
    const [dunningSaving, setDunningSaving] = useState(false);
    const [dunningMessage, setDunningMessage] = useState<string | null>(null);
    const [isCreatingLink, setIsCreatingLink] = useState(false);
    const [linkError, setLinkError] = useState<string | null>(null);
    const [linkSuccess, setLinkSuccess] = useState<string | null>(null);
    const [createdLinkInfo, setCreatedLinkInfo] = useState<{ id: string; title: string; checkoutUrl: string } | null>(null);
    const [showToast, setShowToast] = useState(false);
    const [toastMessage, setToastMessage] = useState("");
    const [confirmModal, setConfirmModal] = useState<{
        open: boolean;
        title: string;
        description: string;
        confirmLabel: string;
        cancelLabel?: string;
        variant: "danger" | "warning" | "default";
        onConfirm: () => void;
        onCancel?: () => void;
    } | null>(null);
    const [linkCopyFeedback, setLinkCopyFeedback] = useState<{ [id: string]: boolean }>({});
    const [expandedLinkId, setExpandedLinkId] = useState<string | null>(null);
    const [showLinkAdvanced, setShowLinkAdvanced] = useState(true);
    const [showCheckoutAdvanced, setShowCheckoutAdvanced] = useState(false);
    const [walletProvider, setWalletProvider] = useState("none");
    const [dbProvider, setDbProvider] = useState("none");
    const [sessionProvider, setSessionProvider] = useState("none");
    const [ledgerPage, setLedgerPage] = useState(0);
    const [ledgerCursors, setLedgerCursors] = useState<Array<string | null>>([null]);
    const [linksPage, setLinksPage] = useState(0);
    const [webhooksPage, setWebhooksPage] = useState(0);

    const [embeddedWallet, setEmbeddedWallet] = useState<{ wallet: string; email: string } | null>(null);
    const [sessionWallet, setSessionWallet] = useState<string | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [otpEmail, setOtpEmail] = useState("");
    const [otpCode, setOtpCode] = useState("");
    const [otpSent, setOtpSent] = useState(false);
    const [otpLoading, setOtpLoading] = useState(false);
    const [otpSuccess, setOtpSuccess] = useState(false);
    const [otpError, setOtpError] = useState<string | null>(null);
    const [rememberMe, setRememberMe] = useState(true);
    const pendingRequestIdsRef = useRef<Record<string, string>>({});

    const activeMerchantAddress = useMemo(() => {
        return embeddedWallet?.wallet || realAddress || sessionWallet || "";
    }, [embeddedWallet, realAddress, sessionWallet]);

    const isConnected = realIsConnected || !!embeddedWallet || !!sessionWallet;
    const address = activeMerchantAddress;

    const executeContractWrite = async ({
        address: contractAddress,
        abi: contractAbi,
        functionName,
        args = [],
    }: {
        address: string;
        abi: any;
        functionName: string;
        args?: any[];
    }) => {
        if (embeddedWallet) {
            let action = "";
            let serializedArgs: any = {};

            if (functionName === "cancelSubscription") {
                action = "cancelSubscription";
                serializedArgs = { subscriptionId: args[0].toString() };
            } else if (functionName === "withdraw") {
                action = "withdraw";
                serializedArgs = {};
            } else if (functionName === "withdrawTo") {
                action = "withdraw";
                serializedArgs = { to: args[0] };
            } else if (functionName === "transfer") {
                action = "transferUsdc";
                serializedArgs = { to: args[0], amount: args[1].toString() };
            } else if (functionName === "configurePayoutDestination") {
                action = "configurePayoutDestination";
                serializedArgs = { payoutAddress: args[0] };
            } else if (functionName === "approve") {
                action = "approveUsdc";
                serializedArgs = { spender: args[0], amount: args[1].toString() };
            } else if (functionName === "registerViewKey") {
                action = "registerViewKey";
                serializedArgs = { viewKeyHash: args[0] };
            } else if (functionName === "commitViewKey") {
                action = "commitViewKey";
                serializedArgs = { commitment: args[0] };
            } else if (functionName === "revealViewKey") {
                action = "revealViewKey";
                serializedArgs = { viewKeyHash: args[0], salt: args[1] };
            } else {
                throw new Error(`Execution intent not allowlisted for embedded wallets: ${functionName}`);
            }

            const headers: Record<string, string> = { "Content-Type": "application/json" };
            const FINANCIAL_ACTIONS = new Set(["transferUsdc", "withdraw"]);
            const body = JSON.stringify({ action, args: serializedArgs });
            /* The request id doubles as the transaction-PIN operation id, which the server binds to
               the exact body. Key it by the body, not just the action: a retry of the SAME send reuses
               it (safe dedupe), but editing the amount after a failure gets a fresh id instead of
               "This operation is bound to a different request." */
            const pendingKey = `${action}:${body}`;
            if (FINANCIAL_ACTIONS.has(action)) {
                if (!pendingRequestIdsRef.current[pendingKey]) {
                    pendingRequestIdsRef.current[pendingKey] = crypto.randomUUID();
                }
                headers["x-request-id"] = pendingRequestIdsRef.current[pendingKey];
            }
            const res = await fetchWithTransactionPin("/api/execute-tx", {
                method: "POST",
                headers,
                body,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                /* A definite rejection (bad input, insufficient balance, ...) means nothing was
                   submitted, so drop the id and let a corrected retry start clean. Keep it only when
                   the outcome is ambiguous (5xx / in-progress) so a resend can't double-spend. */
                if (res.status >= 400 && res.status < 500 && data?.code !== "TRANSACTION_OPERATION_IN_PROGRESS") {
                    delete pendingRequestIdsRef.current[pendingKey];
                }
                throw new Error(data.error || "Server transaction execution failed");
            }
            delete pendingRequestIdsRef.current[pendingKey];
            return data.txHash as string;
        } else {
            if (!sessionWallet || getAccount(walletConfig).address?.toLowerCase() !== sessionWallet.toLowerCase()) {
                throw new Error("Connect the wallet for your signed-in SubScript account before sending.");
            }
            if (functionName !== "cancelSubscription") await ensureTransactionPinSetup();
            if (chainId !== activeArcChain.id) {
                if (switchChainAsync) {
                    await switchChainAsync({ chainId: activeArcChain.id });
                } else if (switchChain) {
                    switchChain({ chainId: activeArcChain.id });
                }
            }
            if (getAccount(walletConfig).address?.toLowerCase() !== sessionWallet.toLowerCase()) {
                throw new Error("Connect the wallet for your signed-in SubScript account before sending.");
            }
            return await writeContractAsync({
                account: sessionWallet as `0x${string}`,
                address: contractAddress as `0x${string}`,
                abi: contractAbi,
                functionName,
                args,
            });
        }
    };
    const [advancedError, setAdvancedError] = useState<string | null>(null);
    const [rerouteAddress, setRerouteAddress] = useState("");
    const [isRerouting, setIsRerouting] = useState(false);
    const [rerouteSuccess, setRerouteSuccess] = useState(false);
    const [isTriggeringKeeper, setIsTriggeringKeeper] = useState(false);
    const [keeperStatus, setKeeperStatus] = useState<string | null>(null);
    const [keeperError, setKeeperError] = useState<string | null>(null);

    useEffect(() => {
        setIsMounted(true);
    }, [realAddress, realIsConnected]);

    /* Detect browser local currency and fetch real-time exchange rate */
    useEffect(() => {
        if (typeof window === "undefined") return;

        const detectLocalCurrency = () => {
            try {
                const locale = navigator.language || "en-US";
                const parts = locale.split("-");
                const country = parts[1] ? parts[1].toUpperCase() : "";
                
                const countryToCurrency: Record<string, { code: string; symbol: string }> = {
                    NG: { code: "NGN", symbol: "₦" },
                    GB: { code: "GBP", symbol: "£" },
                    DE: { code: "EUR", symbol: "€" },
                    FR: { code: "EUR", symbol: "€" },
                    IT: { code: "EUR", symbol: "€" },
                    ES: { code: "EUR", symbol: "€" },
                    NL: { code: "EUR", symbol: "€" },
                    JP: { code: "JPY", symbol: "¥" },
                    IN: { code: "INR", symbol: "₹" },
                    AU: { code: "AUD", symbol: "A$" },
                    CA: { code: "CAD", symbol: "C$" },
                    US: { code: "USD", symbol: "$" },
                    ZA: { code: "ZAR", symbol: "R" },
                    KE: { code: "KES", symbol: "KSh" },
                    GH: { code: "GHS", symbol: "GH₵" },
                };
                
                if (country && countryToCurrency[country]) {
                    return countryToCurrency[country];
                }
                
                const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
                if (tz.includes("Lagos")) return { code: "NGN", symbol: "₦" };
                if (tz.includes("London")) return { code: "GBP", symbol: "£" };
                if (tz.includes("Europe")) return { code: "EUR", symbol: "€" };
                if (tz.includes("Calcutta") || tz.includes("Kolkata")) return { code: "INR", symbol: "₹" };
                if (tz.includes("Tokyo")) return { code: "JPY", symbol: "¥" };
                if (tz.includes("Sydney") || tz.includes("Melbourne")) return { code: "AUD", symbol: "A$" };
                if (tz.includes("Toronto") || tz.includes("Vancouver")) return { code: "CAD", symbol: "C$" };
                if (tz.includes("Nairobi")) return { code: "KES", symbol: "KSh" };
                if (tz.includes("Accra")) return { code: "GHS", symbol: "GH₵" };
                if (tz.includes("Johannesburg")) return { code: "ZAR", symbol: "R" };
                
            } catch (e) {
                console.error("Failed to detect currency from locale/timezone fallback:", e);
            }
            return { code: "USD", symbol: "$" };
        };

        const initialCurrency = detectLocalCurrency();
        setDetectedCurrency(initialCurrency);

        const fetchGeoCurrencyAndRate = async () => {
            try {
                const res = await fetch(`/api/rates?currency=${encodeURIComponent(initialCurrency.code)}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.success) {
                        const resolvedCode = data.currency || initialCurrency.code;
                        const resolvedSymbol = resolvedCode === "NGN" ? "₦" : (data.symbol && data.symbol !== "E" ? data.symbol : initialCurrency.symbol);
                        setDetectedCurrency({
                            code: resolvedCode,
                            symbol: resolvedSymbol
                        });
                        setExchangeRate(Number(data.rate) || 1.0);
                    }
                }
            } catch (e) {
                console.error("Failed to fetch exchange rates from local API:", e);
            }
        };

        fetchGeoCurrencyAndRate();
    }, []);

    const [merchantTier, setMerchantTier] = useState(0);
    const [vaultBalance, setVaultBalance] = useState(0);
    const [payoutDestination, setPayoutDestination] = useState<string | null>(null);
    const [walletBalance, setWalletBalance] = useState(0);
    const [isRefreshingBalances, setIsRefreshingBalances] = useState(false);
    const [isTier1, setIsTier1] = useState(false);
    const [supportChatOpen, setSupportChatOpen] = useState(false);
    const [promptFlowMode, setPromptFlowMode] = useState<"standard" | "private">("standard");
    const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
    const [isSendWalletOpen, setIsSendWalletOpen] = useState(false);
    const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
    const [isSendingWallet, setIsSendingWallet] = useState(false);
    const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
    const [scannedRecipient, setScannedRecipient] = useState("");

    /* Currency detection and real-time exchange rate states */
    const [detectedCurrency, setDetectedCurrency] = useState<{ code: string; symbol: string }>({ code: "USD", symbol: "$" });
    const [exchangeRate, setExchangeRate] = useState<number>(1.0);

    /* Confidentiality states */
    const [sessionAlert, setSessionAlert] = useState<"role_missing" | "wrong_role" | "wallet_mismatch" | null>(null);
    const [shieldedEnabled, setShieldedEnabled] = useState(false);
    const [viewKey, setViewKey] = useState("");
    const [isViewKeyRegistered, setIsViewKeyRegistered] = useState(false);
    const [showViewKey, setShowViewKey] = useState(false);
    const [copiedViewKey, setCopiedViewKey] = useState(false);
    const [isSavingConfidentiality, setIsSavingConfidentiality] = useState(false);
    const [settlementTimeframe, setSettlementTimeframe] = useState<string>('6M');
    const [balanceVisible, setBalanceVisible] = useState(true);
    const [timeframeOpen, setTimeframeOpen] = useState(false);
    const [fiatSplit, setFiatSplit] = useState(50);

    /* QR Code modal states */
    const [activeQrCodeLink, setActiveQrCodeLink] = useState<string | null>(null);
    const [activeQrCodeTitle, setActiveQrCodeTitle] = useState("");

    /* SubScript Alias DNS states */
    const [merchantAlias, setMerchantAlias] = useState<string | null>(null);
    const [merchantAliasIsAnonymous, setMerchantAliasIsAnonymous] = useState(false);
    const [aliasInput, setAliasInput] = useState("");
    const [aliasIsAnonymousInput, setAliasIsAnonymousInput] = useState(false);
    const [isSavingAlias, setIsSavingAlias] = useState(false);
    const [aliasSuccessMessage, setAliasSuccessMessage] = useState<string | null>(null);
    const [aliasErrorMessage, setAliasErrorMessage] = useState<string | null>(null);



    /* Tier and confidentiality come from the database, and must not sit downstream of the chain
       reads. All of this used to share ONE try block, with the API fetches sequenced after a
       Promise.all of four Arc calls — and Arc's public RPC rate-limits per call while viem does not
       retry its 429s (see lib/arc/transport). A single collision rejected the Promise.all and threw
       before setIsTier1 ever ran, so isTier1 stayed false and a paying merchant was shown the
       upgrade lock over their own API keys, checkout and webhooks. The retrying transport makes that
       far less likely; independence makes it harmless. A chain hiccup may cost you a balance — it
       must never cost you your tier. */
    const refetchBalancesAndTier = useCallback(async () => {
        if (!address) return;

        const loadTier = async () => {
            try {
                const tierRes = await fetch(`/api/merchant/tier?address=${address}`);
                if (!tierRes.ok) return;
                const tierData = await tierRes.json();
                setIsTier1(Number(tierData.tier) >= 1);
                setMerchantTier(Number(tierData.tier));
            } catch (error) {
                console.error("Error loading merchant tier:", error);
            }
        };

        const loadConfidentiality = async () => {
            try {
                const confidentialityRes = await fetch("/api/merchant/confidentiality");
                if (!confidentialityRes.ok) return;
                const confData = await confidentialityRes.json();
                setShieldedEnabled(!!confData.shielded_payouts_enabled);
                setIsViewKeyRegistered(!!confData.view_key_hash);
                if (typeof window !== "undefined" && address) {
                    const cachedKey = sessionStorage.getItem(`subscript_viewkey_${address.toLowerCase()}`);
                    if (cachedKey) {
                        setViewKey(cachedKey);
                    }
                }
            } catch (error) {
                console.error("Error loading confidentiality settings:", error);
            }
        };

        const loadChainState = async () => {
            try {
                /* merchantTiers was read here too and never used — the KYC tier below is canonical. It was
                   a fourth call into the limiter for nothing. */
                const [vaultRaw, payoutRaw, walletRaw] = await Promise.all([
                    publicClient.readContract({
                        address: SUBSCRIPT_ROUTER_ADDRESS,
                        abi: ROUTER_ABI,
                        functionName: "merchantBalances",
                        args: [address as `0x${string}`],
                    }),
                    publicClient.readContract({
                        address: SUBSCRIPT_ROUTER_ADDRESS,
                        abi: ROUTER_ABI,
                        functionName: "merchantPayoutDestination",
                        args: [address as `0x${string}`],
                    }),
                    publicClient.readContract({
                        address: USDC_NATIVE_GAS_ADDRESS,
                        abi: ERC20_ABI,
                        functionName: "balanceOf",
                        args: [address as `0x${string}`],
                    }),
                ]);

                setVaultBalance(parseFloat(formatUnits(vaultRaw, 6)));
                setPayoutDestination(payoutRaw && payoutRaw !== "0x0000000000000000000000000000000000000000" ? payoutRaw : null);
                setWalletBalance(parseFloat(formatUnits(walletRaw as bigint, 6)));
            } catch (error) {
                console.error("Error reading contract data in background:", error);
            }
        };

        await Promise.all([loadTier(), loadConfidentiality(), loadChainState()]);
    }, [address]);

    useEffect(() => {
        if (!address) return;
        refetchBalancesAndTier();
        const interval = setInterval(refetchBalancesAndTier, 8000);
        return () => clearInterval(interval);
    }, [address, refetchBalancesAndTier]);

    useEffect(() => {
        if (typeof window !== "undefined" && address) {
            const storedKey = sessionStorage.getItem(`subscript_viewkey_${address.toLowerCase()}`);
            if (storedKey) {
                setViewKey(storedKey);
            } else {
                setViewKey("");
            }
        }
    }, [address]);

    /* useEffect for SBT metadata fetching removed */



    const refetchTier = refetchBalancesAndTier;
    const refetchVaultBalance = refetchBalancesAndTier;
    const refetchPayoutDest = refetchBalancesAndTier;
    const refetchWalletBalance = refetchBalancesAndTier;

    const handleManualRefreshBalances = async () => {
        setIsRefreshingBalances(true);
        try {
            await refetchBalancesAndTier();
        } catch (err) {
            console.error("Failed to refresh balances manually:", err);
        } finally {
            setIsRefreshingBalances(false);
        }
    };


    const { theme, setTheme, resolvedTheme } = useTheme();
    const [merchantSubView, setMerchantSubView] = useState<MerchantSubView>("menu");
    const [activeTab, setActiveTab] = useState<TabId>("overview");

    /* Support navigating directly to tabs via ?tab=... query param */
    useEffect(() => {
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const tab = params.get("tab");
            const section = params.get("section");
            if (params.get("scroll") === "dns") {
                setActiveTab("settings");
            } else if (tab === "advanced" || tab === "premium" || (tab === "settings" && section === "advanced")) {
                setActiveTab("advanced");
                if (tab !== "settings" || section !== "advanced") {
                    params.set("tab", "settings");
                    params.set("section", "advanced");
                    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}${window.location.hash}`);
                }
            } else if (tab && ["overview", "payment-links", "payroll", "apikeys", "checkout", "webhooks", "settings", "offramp"].includes(tab)) {
                setActiveTab(tab as TabId);
            }
        }
    }, []);

    /* A tab switch always starts at the top — otherwise a scroll depth carried over
       from a longer tab can sit past the end of a shorter one, showing only background. */
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [activeTab]);

    /* Load the dunning config lazily, the first time the settings tab opens. */
    useEffect(() => {
        if (activeTab !== "settings" || dunningLoaded) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch("/api/merchant/dunning");
                const data = await res.json().catch(() => ({}));
                if (!cancelled && res.ok && data.success) {
                    setDunningMaxFailures(String(data.dunning.maxFailures));
                    setDunningLoaded(true);
                }
            } catch { /* keep the default; the card still saves */ }
        })();
        return () => { cancelled = true; };
    }, [activeTab, dunningLoaded]);

    const handleSaveDunning = async () => {
        const value = Number(dunningMaxFailures);
        if (!Number.isInteger(value) || value < 1 || value > 10) {
            setDunningMessage("Choose a whole number between 1 and 10.");
            return;
        }
        setDunningSaving(true);
        setDunningMessage(null);
        try {
            const res = await fetch("/api/merchant/dunning", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ maxFailures: value }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
            setDunningMessage("Saved. Applies from the next billing run.");
            setTimeout(() => setDunningMessage(null), 4000);
        } catch (err: any) {
            setDunningMessage(err.message || "Failed to save dunning settings.");
        } finally {
            setDunningSaving(false);
        }
    };
    const [subTab, setSubTab] = useState<"subscriptions" | "one-time" | "commit">("subscriptions");
    useLayoutEffect(() => () => cancelTransactionPinPrompt(), [activeTab, subTab, merchantSubView]);
    const paymentSubTabsSwipe = useSwipeTabs(["subscriptions", "one-time", "commit"] as const, subTab, setSubTab);
    const [vaults, setVaults] = useState<any[]>([]);
    const [isVaultsLoading, setIsVaultsLoading] = useState(false);
    const vaultRefreshInFlightRef = useRef(false);
    const vaultSnapshotRef = useRef("");
    const [claimableAmount, setClaimableAmount] = useState("0");
    const [isVaultOpsLoading, setIsVaultOpsLoading] = useState(false);
    const [isClaimingVault, setIsClaimingVault] = useState(false);
    const [vaultOpsStatus, setVaultOpsStatus] = useState<{ text: string; type: "success" | "error" } | null>(null);
    const [usageSecretKey, setUsageSecretKey] = useState("");
    const [selectedApiKey, setSelectedApiKey] = useState("");

    const [vaultsError, setVaultsError] = useState<string | null>(null);
    const fetchVaults = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
        if (vaultRefreshInFlightRef.current) return;
        vaultRefreshInFlightRef.current = true;
        if (!silent) setIsVaultsLoading(true);
        if (!silent) setVaultsError(null);
        try {
            const res = await fetch("/api/user/vault/config", { cache: "no-store" });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.success) {
                const nextVaults = data.vaults || [];
                const nextSnapshot = JSON.stringify(nextVaults);
                if (nextSnapshot !== vaultSnapshotRef.current) {
                    vaultSnapshotRef.current = nextSnapshot;
                    setVaults(nextVaults);
                }
            } else {
                /* Don't render "no customers yet" over a failed load — that reads as
                   real business data (zero escrows) when it's actually an error. */
                if (!silent) setVaultsError(data?.error || "Customer escrows could not be loaded. Retry with Refresh.");
            }
        } catch (err) {
            console.error("Failed to load customer vaults:", err);
            if (!silent) setVaultsError("Customer escrows could not be loaded. Retry with Refresh.");
        } finally {
            vaultRefreshInFlightRef.current = false;
            if (!silent) setIsVaultsLoading(false);
        }
    }, []);

    const fetchVaultOps = useCallback(async () => {
        setIsVaultOpsLoading(true);
        try {
            const claimRes = await fetch("/api/merchant/vault/claim");
            const claimData = await claimRes.json().catch(() => null);

            if (claimRes.ok && claimData?.success) {
                setClaimableAmount(claimData.claimableUsdc || "0");
            }
            if (!claimRes.ok) {
                setVaultOpsStatus({
                    text: claimData?.error || "Vault controls could not be loaded.",
                    type: "error"
                });
            }
        } catch (err) {
            console.error("Failed to load merchant vault controls:", err);
        } finally {
            setIsVaultOpsLoading(false);
        }
    }, []);

    const fetchVaultApiKeys = useCallback(async () => {
        try {
            const res = await fetch("/api/merchant/api-keys");
            if (res.ok) {
                const data = await res.json();
                const keys = data.keys || [];
                const usableKey = keys.find((key: any) => key.secretKeyAvailable && key.secretKeyPlain);
                if (usableKey) {
                    setSelectedApiKey(usableKey.secretKeyPlain);
                } else {
                    setSelectedApiKey("");
                }
            }
        } catch (err) {
            console.error("Failed to load API keys:", err);
        }
    }, []);

    useEffect(() => {
        if (activeTab === "payment-links" && subTab === "commit" && address) {
            fetchVaults();
            fetchVaultOps();
            fetchVaultApiKeys();

            const refreshCommit = () => {
                if (document.visibilityState === "visible") void fetchVaults({ silent: true });
            };
            const interval = window.setInterval(refreshCommit, COMMIT_LIVE_REFRESH_MS);
            window.addEventListener("focus", refreshCommit);
            document.addEventListener("visibilitychange", refreshCommit);
            return () => {
                window.clearInterval(interval);
                window.removeEventListener("focus", refreshCommit);
                document.removeEventListener("visibilitychange", refreshCommit);
            };
        }
    }, [activeTab, subTab, address, fetchVaults, fetchVaultOps, fetchVaultApiKeys]);

    const handleClaimVaultFunds = async () => {
        setIsClaimingVault(true);
        setVaultOpsStatus(null);
        try {
            const res = await fetchWithTransactionPin("/api/merchant/vault/claim", {
                method: "POST",
                headers: { "Content-Type": "application/json" }
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data?.success) {
                setVaultOpsStatus({
                    text: `Funds claimed successfully. Tx ${shortenHash(data.txHash)}.`,
                    type: "success"
                });
                setClaimableAmount("0");
                fetchVaultOps();
                handleManualRefreshBalances();
            } else {
                setVaultOpsStatus({ text: data?.error || "Failed to claim settled funds.", type: "error" });
            }
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            setVaultOpsStatus({ text: err.message || "Failed to claim settled funds.", type: "error" });
        } finally {
            setIsClaimingVault(false);
        }
    };

    const [userSettings, setUserSettings] = useState<any>(null);
    /* One-time merchant display-name onboarding. The authoritative gate is displayNameLocked from
       the server; the ref just stops it re-popping after "Decide later" within this page session. */
    const [showNameOnboarding, setShowNameOnboarding] = useState(false);
    const [showCheckoutPreview, setShowCheckoutPreview] = useState(false);
    const nameOnboardingHandledRef = useRef(false);
    /* One-time payout destination notice: on a new merchant's first sign-in, or before their first
       webhook endpoint. pendingWebhookAddRef holds the add that the notice interrupted. */
    const [showPayoutNotice, setShowPayoutNotice] = useState(false);
    const payoutNoticeHandledRef = useRef(false);
    const pendingWebhookAddRef = useRef(false);
    const [settingsTransactions, setSettingsTransactions] = useState<any[]>([]);
    const [settingsTxCategory, setSettingsTxCategory] = useState<string>("all");
    const [settingsTxStatus, setSettingsTxStatus] = useState<string>("all");
    const [settingsTxDatePreset, setSettingsTxDatePreset] = useState<string>("all");
    const [settingsTxStartDate, setSettingsTxStartDate] = useState<string>("");
    const [settingsTxEndDate, setSettingsTxEndDate] = useState<string>("");
    const [settingsTxSearch, setSettingsTxSearch] = useState<string>("");
    const [isSettingsLoading, setIsSettingsLoading] = useState(false);
    const [uploadingPic, setUploadingPic] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [savingSettingsField, setSavingSettingsField] = useState<string | null>(null);
    const [payoutDestinationDraft, setPayoutDestinationDraft] = useState("");
    const [payoutDestinationError, setPayoutDestinationError] = useState<string | null>(null);
    const savedPayoutDestination = userSettings?.payoutDestination || "";

    useEffect(() => {
        if (userSettings) setPayoutDestinationDraft(savedPayoutDestination);
    }, [savedPayoutDestination, userSettings]);
    const [churnQuestionDraft, setChurnQuestionDraft] = useState("");

    /* A new merchant (no saved payout destination yet) sees the payout notice once after sign-in.
       It waits for the display-name onboarding to close so the two never stack. */
    useEffect(() => {
        if (!address || !userSettings || payoutNoticeHandledRef.current) return;
        if (userSettings.payoutDestination) return;
        if (hasSeenPayoutDestinationNotice(address)) return;
        setShowPayoutNotice(true);
    }, [address, userSettings]);

    const fetchSettings = useCallback(async () => {
        if (!address) return;
        setIsSettingsLoading(true);
        try {
            const res = await fetch("/api/user/settings");
            const data = await res.json();
            if (data.success) {
                setUserSettings(data.settings);
                /* Prompt the self-serve merchant to confirm their default display name, once. */
                if (data.settings?.displayNameLocked === false && !nameOnboardingHandledRef.current) {
                    setShowNameOnboarding(true);
                }
                setChurnQuestionDraft(data.settings?.churnSurveyQuestion || "");
                setSettingsTransactions(data.receipts);
                if (data.settings.alias) {
                    const aliasParts = data.settings.alias.split(".");
                }
            }
        } catch (err) {
            console.error("Error fetching settings:", err);
        } finally {
            setIsSettingsLoading(false);
        }
    }, [address]);

    useEffect(() => {
        if (address) {
            fetchSettings();
        }
    }, [address, fetchSettings]);

    const handleToggleSetting = async (field: string, currentValue: boolean) => {
        if (comingSoonMerchantSettings.has(field)) return;
        setSavingSettingsField(field);
        try {
            const res = await fetchWithTransactionPin("/api/user/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ [field]: !currentValue })
            });
            const data = await res.json();
            if (data.success) {
                setUserSettings((prev: any) => ({ ...prev, [field]: !currentValue }));
            }
        } catch (err) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error(`Error saving setting ${field}:`, err);
        } finally {
            setSavingSettingsField(null);
        }
    };

    const handleUpdateChurnSurveyQuestion = async (question: string) => {
        setSavingSettingsField("churnSurveyQuestion");
        try {
            const res = await fetchWithTransactionPin("/api/user/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ churnSurveyQuestion: question })
            });
            const data = await res.json();
            if (data.success) {
                const trimmed = question.trim();
                setUserSettings((prev: any) => ({ ...prev, churnSurveyQuestion: trimmed.length > 0 ? trimmed : null }));
                setToastMessage("Exit-survey question saved");
                setShowToast(true);
                setTimeout(() => setShowToast(false), 3000);
            } else {
                setToastMessage(data.error || "Could not save the exit-survey question");
                setShowToast(true);
                setTimeout(() => setShowToast(false), 3000);
            }
        } catch (err) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Error updating churn survey question:", err);
        } finally {
            setSavingSettingsField(null);
        }
    };

    const handleUpdatePayoutDestination = async (destination: string) => {
        const normalized = destination.trim();
        if (normalized && !ethers.isAddress(normalized)) {
            setPayoutDestinationError("Enter a valid EVM wallet address before saving.");
            return;
        }
        setConfirmModal({
            open: true,
            title: "Update Payout Destination",
            description: `Save ${normalized || "no address"} as the default payout destination? This changes the saved destination but does not move funds now.`,
            confirmLabel: "Save",
            variant: "warning",
            onConfirm: async () => {
                setConfirmModal(null);
                setSavingSettingsField("payoutDestination");
                setPayoutDestinationError(null);
                try {
                    const res = await fetchWithTransactionPin("/api/user/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ payoutDestination: normalized })
                    });
                    const data = await res.json();
                    if (data.success) {
                        setUserSettings((prev: any) => ({ ...prev, payoutDestination: normalized }));
                        setToastMessage("Payout destination updated");
                        setShowToast(true);
                        setTimeout(() => setShowToast(false), 3000);
                    } else {
                        setPayoutDestinationError(data.error || "Could not save the payout destination.");
                    }
                } catch (err) {
            if (err instanceof Error && err.name === "AbortError") return;
                    console.error("Error updating payout destination:", err);
                    setPayoutDestinationError("Network error. Your previous payout destination is still saved.");
                } finally {
                    setSavingSettingsField(null);
                }
            },
        });
    };

    const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 20 * 1024 * 1024) {
            setUploadError("Image size must be smaller than 20MB");
            return;
        }

        setUploadingPic(true);
        setUploadError(null);

        try {
            const compressedDataUrl = await compressAvatarImage(file, 512, 0.85);
            const res = await fetchWithTransactionPin("/api/user/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ profilePic: compressedDataUrl })
            });
            const data = await res.json();
            if (data.success) {
                setUserSettings((prev: any) => ({ ...prev, profilePic: compressedDataUrl }));
            } else {
                setUploadError(data.error || "Upload failed");
            }
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Error uploading profile pic:", err);
            setUploadError(err.message || "Upload failed");
        } finally {
            setUploadingPic(false);
        }
    };

    const [copiedText, setCopiedText] = useState<string | null>(null);

    const [isAuthLoading, setIsAuthLoading] = useState(true);
    
    /* Loading states for initial fetches to support skeleton loading */
    const [initialKeysFetched, setInitialKeysFetched] = useState(false);
    const [initialWebhooksFetched, setInitialWebhooksFetched] = useState(false);
    const [initialEventsFetched, setInitialEventsFetched] = useState(false);
    const [initialContractFetched, setInitialContractFetched] = useState(false);

    const isLoading = !isMounted || isAuthLoading || (isConnected && sessionWallet && (!initialKeysFetched || !initialWebhooksFetched || !initialEventsFetched || !initialContractFetched || !initialLinksFetched || !initialPlansFetched));
    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const { signMessageAsync } = useSignMessage();


    const [apiKeys, setApiKeys] = useState<any[]>([]);
    const [isKeysLoading, setIsKeysLoading] = useState(false);
    const [revealSecret, setRevealSecret] = useState(false);
    const [isRolling, setIsRolling] = useState(false);
    const [apiKeyWebhookUrl, setApiKeyWebhookUrl] = useState("");
    const [apiKeySetupStatus, setApiKeySetupStatus] = useState<string | null>(null);


    const [webhookEndpoints, setWebhookEndpoints] = useState<any[]>([]);
    const [isWebhooksLoading, setIsWebhooksLoading] = useState(false);
    const [webhookEvents, setWebhookEvents] = useState<any[]>([]);
    const [webhookEnvironment, setWebhookEnvironment] = useState<"LIVE" | "TEST">("LIVE");
    const [isEventsLoading, setIsEventsLoading] = useState(false);
    const [webhookUrlInput, setWebhookUrlInput] = useState("");
    const [isAddingWebhook, setIsAddingWebhook] = useState(false);
    const [revealWebhookSecret, setRevealWebhookSecret] = useState<string | null>(null);


    const [selectedWebhook, setSelectedWebhook] = useState<string>("");
    const [isReplaying, setIsReplaying] = useState(false);
    const [isTestingWebhook, setIsTestingWebhook] = useState<string | null>(null);
    const [replayStatus, setReplayStatus] = useState<string | null>(null);


    const [subName, setSubName] = useState("AI Agent Compute Limit");
    const [subCap, setSubCap] = useState("150.00");
    const [subInterval, setSubInterval] = useState("monthly");
    const [subChain, setSubChain] = useState("arc");

    const fetchPaymentLinks = async () => {
        setIsLinksLoading(true);
        try {
            const res = await fetch("/api/payment-links");
            const data = await res.json();
            if (data.links) {
                setPaymentLinks(data.links);
            }
        } catch (err) {
            console.error("Error fetching payment links:", err);
        } finally {
            setIsLinksLoading(false);
            setInitialLinksFetched(true);
        }
    };

    const fetchMerchantPlans = async () => {
        setIsPlansLoading(true);
        try {
            const [res, promoRes] = await Promise.all([
                fetch("/api/merchant/plans"),
                fetch("/api/merchant/promotions"),
            ]);
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || "Failed to load plans");
            }
            setMerchantPlans(data.plans || []);
            const promoData = await promoRes.json().catch(() => ({}));
            if (promoRes.ok && promoData.success) {
                setPlanPromotions(promoData.promotions || []);
            }
        } catch (err: any) {
            console.error("Error fetching merchant plans:", err);
            setPlanError(err.message || "Failed to load plans");
        } finally {
            setIsPlansLoading(false);
            setInitialPlansFetched(true);
        }
    };

    const handleCreatePlan = async (event: React.FormEvent) => {
        event.preventDefault();
        setPlanError(null);
        setPlanSuccess(null);

        if (!planName.trim()) {
            setPlanError("Plan name is required.");
            return;
        }
        if (!planAmountUsdc || Number(planAmountUsdc) <= 0) {
            setPlanError("Amount must be greater than 0 USDC.");
            return;
        }
        if (!planPeriodDays || Number(planPeriodDays) < 1) {
            setPlanError("Billing period must be at least 1 day.");
            return;
        }
        if (planDescription.length > PLAN_DESCRIPTION_MAX) {
            setPlanError(`Description must be ${PLAN_DESCRIPTION_MAX} characters or fewer.`);
            return;
        }
        const trimmedDetailsUrl = planDetailsUrl.trim();
        if (trimmedDetailsUrl && !/^https?:\/\//i.test(trimmedDetailsUrl)) {
            setPlanError("Details link must start with http:// or https://");
            return;
        }

        setIsPlansLoading(true);
        try {
            const res = await fetch("/api/merchant/plans", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: planName,
                    description: planDescription.trim() || undefined,
                    detailsUrl: trimmedDetailsUrl || undefined,
                    amountUsdc: planAmountUsdc,
                    periodDays: Number(planPeriodDays),
                    /* minCommitmentDays is deliberately absent. Nothing ever enforced it — the cancel
                       route never reads min_commitment_until, and no contract signature takes a
                       commitment argument — so from this form it was a promise to customers the
                       product could not keep. The column stays (NOT NULL DEFAULT 0) and API callers
                       can still set it via /api/v1/plans, which is where a merchant who genuinely
                       wants one can disclose it. Omitting the key is the path this form already took
                       whenever the field was left blank. */
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Failed to create plan.");
            setPlanName("");
            setPlanDescription("");
            setPlanDetailsUrl("");
            setPlanAmountUsdc("");
            setPlanPeriodDays("30");
            setPlanSuccess("Plan created. Copy its subscribe link below and share it with customers.");
            setToastMessage("Plan Created");
            setShowToast(true);
            setTimeout(() => setShowToast(false), 3000);
            await fetchMerchantPlans();
        } catch (err: any) {
            setPlanError(err.message || "Failed to create plan.");
        } finally {
            setIsPlansLoading(false);
        }
    };

    const handleTogglePlanActive = async (plan: MerchantPlan) => {
        setPlanError(null);
        setPlanSuccess(null);
        setIsPlansLoading(true);
        try {
            const res = await fetch("/api/merchant/plans", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ planId: plan.id, active: !plan.active }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Failed to update plan.");
            setPlanSuccess(!plan.active ? "Plan reactivated." : "Plan deactivated for new subscribers.");
            await fetchMerchantPlans();
        } catch (err: any) {
            setPlanError(err.message || "Failed to update plan.");
        } finally {
            setIsPlansLoading(false);
        }
    };

    const handleCreatePaymentLink = async (e: React.FormEvent) => {
        e.preventDefault();
        setLinkError(null);
        setLinkSuccess(null);
        setCreatedLinkInfo(null);
        setIsCreatingLink(true);

        try {
            if (!linkTitle.trim()) {
                throw new Error("Title is required");
            }
            if (!linkAmountUsdc || isNaN(Number(linkAmountUsdc)) || Number(linkAmountUsdc) <= 0) {
                throw new Error("Amount must be a positive number");
            }

            const rawAmount = parseUnits(limitDecimals(linkAmountUsdc, 6), 6).toString();
            const totalSelectedSeconds = linkDurationMinutes * 60;
            const expiresTimestamp = Math.floor(Date.now() / 1000) + totalSelectedSeconds;

            const res = await fetch("/api/payment-links", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: linkTitle,
                    description: linkDescription || null,
                    amount_usdc: rawAmount,
                    expires_at: linkDurationMinutes > 0 ? expiresTimestamp : null,
                    external_reference: linkExternalReference || null,
                    max_uses: linkMaxUses ? Number(linkMaxUses) : null,
                    invoice_number: linkInvoiceNumber.trim() || null,
                    due_date: linkDueDate || null,
                    payer_email: linkPayerEmail.trim() || null
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to create payment link");
            }

            setCreatedLinkInfo({
                id: data.link.id,
                title: data.link.title,
                checkoutUrl: data.link.checkoutUrl || buildCheckoutUrl(data.link.id, window.location.origin),
            });
            setLinkSuccess("Payment link created");
            setToastMessage("Link Created Successfully");
            setShowToast(true);
            setTimeout(() => setShowToast(false), 4000);
            setLinkTitle("");
            setLinkDescription("");
            setLinkAmountUsdc("");
            setLinkDurationMinutes(1440);
            setLinkMaxUses("1");
            setLinkInvoiceNumber("");
            setLinkDueDate("");
            setLinkPayerEmail("");
            setLinkExternalReference("");
            await fetchPaymentLinks();
        } catch (err: any) {
            setLinkError(err.message || "Something went wrong");
        } finally {
            setIsCreatingLink(false);
        }
    };

    const handleToggleLinkActive = async (linkId: string, currentActive: boolean) => {
        try {
            const res = await fetch(`/api/payment-links/${linkId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ active: !currentActive }),
            });
            if (res.ok) {
                await fetchPaymentLinks();
            } else {
                const data = await res.json();
                console.error("Failed to toggle payment link active state:", data.error);
            }
        } catch (err) {
            console.error("Error toggling payment link active state:", err);
        }
    };

    const handleUpdateLinkRules = async (linkId: string, durationMinutes: number, maxUses: string | null) => {
        try {
            const expiresAt = durationMinutes > 0
                ? Math.floor(Date.now() / 1000) + durationMinutes * 60
                : null;

            const res = await fetch(`/api/payment-links/${linkId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    expires_at: expiresAt,
                    max_uses: maxUses,
                }),
            });

            if (res.ok) {
                setToastMessage("Payment link rules updated");
                setShowToast(true);
                setTimeout(() => setShowToast(false), 3000);
                await fetchPaymentLinks();
            } else {
                const data = await res.json();
                console.error("Failed to update payment link rules:", data.error);
                setLinkError(data.error || "Failed to update payment link rules");
            }
        } catch (err) {
            console.error("Error updating payment link rules:", err);
            setLinkError("Failed to update payment link rules");
        }
    };

    const handleDeleteLink = async (linkId: string) => {
        setConfirmModal({
            open: true,
            title: "Delete Payment Link",
            description: "This payment link will be permanently deleted. Any pending checkouts using this link will stop working. This cannot be undone.",
            confirmLabel: "Delete",
            variant: "danger",
            onConfirm: async () => {
                setConfirmModal(null);
                try {
                    const res = await fetch(`/api/payment-links/${linkId}`, {
                        method: "DELETE",
                    });
                    if (res.ok) {
                        await fetchPaymentLinks();
                    } else {
                        const data = await res.json();
                        console.error("Failed to delete payment link:", data.error);
                    }
                } catch (err) {
                    console.error("Error deleting payment link:", err);
                }
            },
        });
    };

    const getPublicCheckoutUrl = (linkId: string, checkoutUrl?: string | null) => {
        return checkoutUrl || buildCheckoutUrl(linkId, typeof window !== "undefined" ? window.location.origin : undefined);
    };

    const handleCopyLink = (linkId: string, checkoutUrl?: string | null) => {
        const url = getPublicCheckoutUrl(linkId, checkoutUrl);
        navigator.clipboard.writeText(url);
        setLinkCopyFeedback(prev => ({ ...prev, [linkId]: true }));
        setTimeout(() => {
            setLinkCopyFeedback(prev => ({ ...prev, [linkId]: false }));
        }, 2000);
    };

    const fetchApiKeys = async () => {
        setIsKeysLoading(true);
        try {
            const res = await fetch("/api/keys");
            const data = await res.json();
            if (data.keys) {
                setApiKeys(data.keys);
            }
        } catch (err) {
            console.error("Error fetching keys:", err);
        } finally {
            setIsKeysLoading(false);
            setInitialKeysFetched(true);
        }
    };

    const fetchWebhookEndpoints = async () => {
        setIsWebhooksLoading(true);
        try {
            const res = await fetch("/api/webhooks/endpoints");
            const data = await res.json();
            if (data.endpoints) {
                setWebhookEndpoints(data.endpoints);
            }
        } catch (err) {
            console.error("Error fetching endpoints:", err);
        } finally {
            setIsWebhooksLoading(false);
            setInitialWebhooksFetched(true);
        }
    };

    const fetchWebhookEvents = async (env: "LIVE" | "TEST" = webhookEnvironment) => {
        setIsEventsLoading(true);
        try {
            const res = await fetch(`/api/webhooks/events?environment=${env}`);
            const data = await res.json();
            if (data.events) {
                setWebhookEvents(data.events);
                if (data.events.length > 0) {
                    setSelectedWebhook(data.events[0].id);
                } else {
                    setSelectedWebhook("");
                }
            }
        } catch (err) {
            console.error("Error fetching events:", err);
        } finally {
            setIsEventsLoading(false);
            setInitialEventsFetched(true);
        }
    };


    useEffect(() => {
        let cancelled = false;
        const restoreSession = async () => {
            try {
                const res = await fetch("/api/auth/session", { cache: "no-store" });
                if (!res.ok) throw new Error("Session check unavailable");
                const data = await res.json();
                if (cancelled) return;
                if (data.loggedIn && data.wallet) {
                    if (!data.role) {
                        console.warn("Missing account role");
                        setSessionAlert("role_missing");
                        return;
                    }
                    if (data.role === "USER") {
                        console.warn("Unauthorized role for merchant dashboard");
                        setSessionAlert("wrong_role");
                        return;
                    }
                    setSessionWallet(data.wallet.toLowerCase());
                    setIsAdmin(Boolean(data.isAdmin));
                    if (data.isEmbedded) {
                        setEmbeddedWallet({
                            wallet: data.wallet,
                            email: data.email
                        });
                    } else {
                        setEmbeddedWallet(null);
                    }
                }
            } catch (err) {
                console.error("Error restoring session:", err);
            } finally {
                if (!cancelled) setIsAuthLoading(false);
            }
        };
        restoreSession();
        return () => { cancelled = true; };
    }, [router]);


    useEffect(() => {
        if (!address) {
            setSessionWallet(null);
            setApiKeys([]);
            setWebhookEndpoints([]);
            setWebhookEvents([]);
            setInitialKeysFetched(false);
            setInitialWebhooksFetched(false);
            setInitialEventsFetched(false);
            setInitialContractFetched(false);
            setInitialPlansFetched(false);
            return;
        }

        let cancelled = false;
        const verifySession = async () => {
            try {
                const res = await fetch("/api/auth/session", { cache: "no-store" });
                if (!res.ok) throw new Error("Session check unavailable");
                const data = await res.json();
                if (cancelled) return;
                if (data.loggedIn) {
                    if (data.isEmbedded) {
                        setEmbeddedWallet({
                            wallet: data.wallet,
                            email: data.email
                        });
                    } else if (data.wallet.toLowerCase() !== address.toLowerCase()) {
                        console.warn("Session wallet mismatch");
                        setSessionAlert("wallet_mismatch");
                        return;
                    }
                    if (!data.role) {
                        console.warn("Missing account role");
                        setSessionAlert("role_missing");
                        return;
                    }
                    if (data.role === "USER") {
                        console.warn("Unauthorized role for merchant dashboard");
                        setSessionAlert("wrong_role");
                        return;
                    }
                    setSessionWallet(data.wallet.toLowerCase());
                    setSessionAlert(null);
                } else {
                    setSessionWallet(null);
                }
            } catch (err) {
                console.error("Error verifying session:", err);
            }
        };


        if (isConnected && !embeddedWallet) {
            verifySession();
        }
        return () => { cancelled = true; };
    }, [address, isConnected, embeddedWallet, router]);

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!otpEmail || !otpEmail.includes("@")) {
            setOtpError("Please enter a valid email address.");
            return;
        }
        setOtpLoading(true);
        setOtpError(null);
        try {
            const res = await fetch("/api/auth/otp/send", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: otpEmail }),
            });
            const data = await res.json();
            if (data.success) {
                setOtpSent(true);
                console.log("Development OTP Code:", data.devOtpCode);
            } else {
                setOtpError(data.error || "Failed to send verification code.");
            }
        } catch (err) {
            console.error("Error sending OTP:", err);
            setOtpError("Network error sending OTP code.");
        } finally {
            setOtpLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!otpCode) {
            setOtpError("Please enter the verification code.");
            return;
        }
        setOtpLoading(true);
        setOtpError(null);
        try {
            const res = await fetch("/api/auth/otp/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: otpEmail, code: otpCode, rememberMe }),
            });
            const data = await res.json();
            if (data.success) {
                setEmbeddedWallet({
                    wallet: data.wallet,
                    email: data.email
                });
                setSessionWallet(data.wallet.toLowerCase());
                setOtpSuccess(true);
            } else {
                setOtpError(data.error || "Invalid verification code.");
            }
        } catch (err) {
            console.error("Error verifying OTP:", err);
            setOtpError("Network error verifying OTP code.");
        } finally {
            setOtpLoading(false);
        }
    };

    const fetchAlias = useCallback(async () => {
        try {
            const res = await fetch("/api/merchant/alias");
            if (res.ok) {
                const data = await res.json();
                setMerchantAlias(data.alias);
                setMerchantAliasIsAnonymous(!!data.is_anonymous);
                setAliasInput(data.alias || "");
                setAliasIsAnonymousInput(!!data.is_anonymous);
            }
        } catch (err) {
            console.error("Error fetching merchant alias:", err);
        }
    }, []);

    const handleSaveAlias = async () => {
        setIsSavingAlias(true);
        setAliasSuccessMessage(null);
        setAliasErrorMessage(null);
        try {
            let finalAlias = aliasInput.trim().toLowerCase();
            if (finalAlias && !finalAlias.endsWith(".sub")) {
                finalAlias = finalAlias + ".sub";
            }
            const res = await fetch("/api/merchant/alias", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    alias: finalAlias,
                    isAnonymous: aliasIsAnonymousInput
                })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to save alias");
            }
            setMerchantAlias(data.alias);
            setMerchantAliasIsAnonymous(data.is_anonymous);
            setAliasInput(data.alias || "");
            setAliasSuccessMessage("Alias updated");
            fetchPaymentLinks();
        } catch (err: any) {
            setAliasErrorMessage(err.message || "An error occurred");
        } finally {
            setIsSavingAlias(false);
        }
    };

    const handleDeleteAlias = async () => {
        setIsSavingAlias(true);
        setAliasSuccessMessage(null);
        setAliasErrorMessage(null);
        try {
            const res = await fetch("/api/merchant/alias", {
                method: "DELETE"
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to remove alias");
            }
            setMerchantAlias(null);
            setMerchantAliasIsAnonymous(false);
            setAliasInput("");
            setAliasIsAnonymousInput(false);
            setAliasSuccessMessage("Alias removed");
            fetchPaymentLinks();
        } catch (err: any) {
            setAliasErrorMessage(err.message || "An error occurred");
        } finally {
            setIsSavingAlias(false);
        }
    };

    const loadBackendData = useCallback(async () => {
        if (!sessionWallet) return;
        
        await Promise.all([
            fetchApiKeys(),
            fetchWebhookEndpoints(),
            fetchWebhookEvents(),
            fetchPaymentLinks(),
            fetchMerchantPlans(),
            fetchAlias(),
        ]);
    }, [sessionWallet, fetchAlias]);

    useEffect(() => {
        if (sessionWallet) {
            loadBackendData();
        }
    }, [sessionWallet, loadBackendData]);

    const handleBackendLogin = async () => {
        if (embeddedWallet) return;
        if (!activeMerchantAddress) return;
        setIsLoggingIn(true);
        try {
            const nonceRes = await fetch("/api/auth/nonce");
            const nonceData = await nonceRes.json();
            if (!nonceRes.ok || !nonceData.nonce) {
                throw new Error(nonceData.error || "Failed to fetch nonce");
            }
            const fetchedNonce = nonceData.nonce;
            const message = buildWalletAuthMessage({ address, nonce: fetchedNonce, domain: window.location.host, uri: window.location.origin });
            const signature = await signMessageAsync({ message });
            
            const res = await fetch("/api/auth/verify-signature", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ address: activeMerchantAddress, signature, nonce: fetchedNonce }),
            });
            
            const data = await res.json();
            if (data.success) {
                setSessionWallet(activeMerchantAddress.toLowerCase());
            } else {
                console.error("Login failed:", data.error);
            }
        } catch (err) {
            console.error("Error signing message:", err);
        } finally {
            setIsLoggingIn(false);
        }
    };

    const handleDnsClick = () => {
        setActiveTab("settings");
    };

    const openMerchantAdvancedSettings = () => {
        setMerchantSubView("menu");
        setActiveTab("advanced");
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", "settings");
            url.searchParams.set("section", "advanced");
            window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        }
    };

    const closeMerchantAdvancedSettings = () => {
        setMerchantSubView("menu");
        setActiveTab("settings");
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", "settings");
            url.searchParams.delete("section");
            window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
        }
    };

    const handleLogout = async () => {
        try {
            disconnect();
            await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            setSessionWallet(null);
            setEmbeddedWallet(null);
            setApiKeys([]);
            setWebhookEndpoints([]);
            setWebhookEvents([]);
            setInitialKeysFetched(false);
            setInitialWebhooksFetched(false);
            setInitialEventsFetched(false);
            setInitialContractFetched(false);
        } catch (err) {
            console.error("Error logging out:", err);
        } finally {
            window.location.href = "/signin";
        }
    };

    const handleAddWebhook = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!webhookUrlInput) return;
        if (!payoutNoticeHandledRef.current && !hasSeenPayoutDestinationNotice(address)) {
            pendingWebhookAddRef.current = true;
            setShowPayoutNotice(true);
            return;
        }
        await addWebhookEndpoint();
    };

    const addWebhookEndpoint = async () => {
        if (!webhookUrlInput) return;
        setIsAddingWebhook(true);
        try {
            const res = await fetch("/api/webhooks/endpoints", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url: webhookUrlInput }),
            });
            const data = await res.json();
            if (data.endpoint) {
                setWebhookEndpoints(prev => [data.endpoint, ...prev]);
                setWebhookUrlInput("");
            } else {
                setToastMessage(data.error || "Failed to add endpoint");
                setShowToast(true);
                setTimeout(() => setShowToast(false), 4000);
            }
        } catch (err) {
            console.error("Error adding endpoint:", err);
        } finally {
            setIsAddingWebhook(false);
        }
    };

    const handleDeleteWebhook = async (id: string) => {
        setConfirmModal({
            open: true,
            title: "Delete Webhook Endpoint",
            description: "This endpoint will stop receiving webhook events immediately. This cannot be undone.",
            confirmLabel: "Delete",
            variant: "danger",
            onConfirm: async () => {
                setConfirmModal(null);
                try {
                    const res = await fetch(`/api/webhooks/endpoints?id=${id}`, {
                        method: "DELETE",
                    });
                    const data = await res.json();
                    if (data.success) {
                        setWebhookEndpoints(prev => prev.filter(e => e.id !== id));
                    }
                } catch (err) {
                    console.error("Error deleting endpoint:", err);
                }
            },
        });
    };


    const [isWithdrawing, setIsWithdrawing] = useState(false);
    const [withdrawSuccess, setWithdrawSuccess] = useState(false);


    const [ledgers, setLedgers] = useState<any[]>([]);
    const [ledgerPagination, setLedgerPagination] = useState({ total: 0, totalPages: 1 });
    const [merchantAnalytics, setMerchantAnalytics] = useState<MerchantAnalyticsSummary | null>(null);
    const [isLoadingContract, setIsLoadingContract] = useState(false);
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const ledgerCursor = ledgerCursors[ledgerPage] || null;


    useEffect(() => {
        const merchantAddress = address;
        if (!isConnected || !merchantAddress) {
            setLedgers([]);
            setLedgerPagination({ total: 0, totalPages: 1 });
            setMerchantAnalytics(null);
            setLedgerPage(0);
            setLedgerCursors([null]);
            return;
        }

        let isSubscribed = true;

        async function fetchOnChainData() {
            if (!merchantAddress) return;
            setIsLoadingContract(true);
            try {
                const cursorParam = ledgerCursor ? `&cursor=${encodeURIComponent(ledgerCursor)}` : "";
                const mirrorResponse = await fetch(`/api/merchant/subscriptions?pageSize=5${cursorParam}`);
                const mirrorPayload = await mirrorResponse.json().catch(() => null);
                if (!mirrorResponse.ok || !mirrorPayload?.success) {
                    throw new Error(mirrorPayload?.error || "Subscription analytics could not be loaded");
                }

                /* The server owns merchant scoping, complete aggregates, and page-bounded detail.
                   This keeps browser work constant and removes every protocol-wide RPC scan. */
                const fetchedLedgers = (mirrorPayload.subscriptions || []).map((subscription: MerchantSubscriptionDetail) => {
                    /* The API no longer sends who the subscriber is, so a row is identified by the
                       merchant's own reference when they set one and otherwise by an opaque
                       subscription number. That is enough to match a row against a webhook or an
                       API call without naming the customer. */
                    const reference = subscription.externalReference || `Subscription #${subscription.subscriptionId}`;
                    const nextBillingTs = subscription.nextBillingDate
                        ? Math.floor(new Date(subscription.nextBillingDate).getTime() / 1000)
                        : 0;
                    return {
                        id: `agent-run-${subscription.subscriptionId}`,
                        rawId: subscription.subscriptionId,
                        displayAddress: reference,
                        shortSubAddress: reference,
                        limit: `${formatUnits(BigInt(subscription.amountUsdcMicros), 6)} USDC / ${formatPlanPeriod(subscription.periodSeconds)}`,
                        rawAmount: formatUnits(BigInt(subscription.amountUsdcMicros), 6),
                        rawPeriod: subscription.periodSeconds,
                        nextBilling: subscription.nextBillingDate
                            ? new Date(subscription.nextBillingDate).toLocaleDateString()
                            : "Not scheduled",
                        nextPaymentTs: nextBillingTs,
                        activityAt: subscription.activityAt,
                        active: subscription.status === "ACTIVE",
                        billingStatus: subscription.status,
                        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
                        downgradeFailures: Number(subscription.downgradeFailures || 0),
                    };
                });
                
                if (isSubscribed) {
                    const totalPages = Math.max(1, Number(mirrorPayload.pagination?.totalPages || 1));
                    if (ledgerPage >= totalPages) {
                        setLedgerPage(totalPages - 1);
                        return;
                    }
                    setLedgers(fetchedLedgers);
                    setLedgerPagination({
                        total: Number(mirrorPayload.pagination?.total || 0),
                        totalPages,
                    });
                    const nextCursor = mirrorPayload.pagination?.nextCursor || null;
                    setLedgerCursors((current) => {
                        const updated = current.slice(0, ledgerPage + 1);
                        if (nextCursor) updated[ledgerPage + 1] = String(nextCursor);
                        return updated;
                    });
                    setMerchantAnalytics(mirrorPayload.analytics || null);
                    if (fetchedLedgers.length > 0) {
                        setSelectedWebhook((current) => current || "evt_01_0");
                    }
                }
            } catch (err) {
                console.error("Error fetching on-chain subscriptions:", err);
            } finally {
                if (isSubscribed) {
                    setIsLoadingContract(false);
                    setInitialContractFetched(true);
                }
            }
        }

        fetchOnChainData();
        /* 45s: subscription state changes on billing-cycle timescales; a 10s poll only
           multiplied RPC load (and 429s) without making the numbers fresher in practice. */
        const interval = setInterval(fetchOnChainData, 45000);

        return () => {
            isSubscribed = false;
            clearInterval(interval);
        };
    }, [isConnected, address, isTier1, refreshTrigger, ledgerPage, ledgerCursor]);

    const handleCopy = (text: string, label: string) => {
        try {
            if (typeof navigator !== "undefined" && navigator.clipboard) {
                navigator.clipboard.writeText(text).catch(err => {
                    console.warn("Clipboard write failed:", err);
                });
            }
        } catch (err) {
            console.warn("Synchronous clipboard write failed:", err);
        }
        setCopiedText(label);
        setTimeout(() => setCopiedText(null), 2000);
    };

    const handleRollKeys = async (targetMode: "LIVE" | "TEST" = "LIVE") => {
        const hasActiveKey = apiKeys.some((key) => !key.revoked);
        const isTargetTest = targetMode === "TEST";
        setConfirmModal({
            open: true,
            title: hasActiveKey
                ? (isTargetTest ? "Rotate to Test API Key" : "Rotate Live API Key")
                : (isTargetTest ? "Generate Test API Key" : "Generate Live API Key"),
            description: isTargetTest
                ? "This will issue a sandbox test API key (pk_test_ / sk_test_) for development and testing on Arc testnet. The secret key will be shown once."
                : (hasActiveKey
                    ? "The current API key will stop working immediately. Existing integrations will fail until they are updated with the new live key."
                    : "Your live secret key will be shown once. Save it before leaving this page."),
            confirmLabel: isTargetTest
                ? (hasActiveKey ? "Rotate to Test Key" : "Generate Test Key")
                : (hasActiveKey ? "Rotate Live Key" : "Generate Live Key"),
            variant: hasActiveKey ? "danger" : "default",
            onConfirm: async () => {
                setConfirmModal(null);
                setIsRolling(true);
                setApiKeySetupStatus(null);
                try {
                    const webhookUrl = apiKeyWebhookUrl.trim();
                    const res = await fetch("/api/keys", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            ...(webhookUrl ? { webhookUrl } : {}),
                            mode: targetMode,
                        }),
                    });
                    const data = await res.json();
                    if (data.key) {
                        setApiKeys([data.key]);
                        handleCopy(data.key.secretKeyPlain, "API Secret Key Rolled");
                        if (data.webhookEndpoint) {
                            setWebhookEndpoints((current) => [
                                data.webhookEndpoint,
                                ...current.filter((endpoint) => endpoint.id !== data.webhookEndpoint.id),
                            ]);
                            setApiKeyWebhookUrl("");
                        }
                        if (data.webhookWarning) {
                            setApiKeySetupStatus(`API key created, but webhook setup needs attention: ${data.webhookWarning}`);
                        } else {
                            const isTestGenerated = data.key.mode === "TEST" || data.key.publishableKey?.startsWith("pk_test_");
                            setApiKeySetupStatus(data.webhookEndpoint
                                ? (isTestGenerated ? "Sandbox test API key and webhook endpoint created." : "Live API key and webhook endpoint created.")
                                : (isTestGenerated ? "Sandbox test API key created. Use Arc Testnet USDC to simulate payments." : "Live API key created. Register a webhook before going live."));
                        }
                    } else {
                        setApiKeySetupStatus(data.error || "Could not create API credentials.");
                    }
                } catch (err) {
                    console.error("Error rolling keys:", err);
                    setApiKeySetupStatus("Network error while creating API credentials.");
                } finally {
                    setIsRolling(false);
                }
            },
        });
    };

    const handleRetryCharge = async (rawId: string) => {
        try {
            const userAddress = address as `0x${string}`;
            
            // Query the next unexecuted sequence ID
            let sequenceId = 1;
            while (true) {
                const isExecuted = await publicClient.readContract({
                    address: STANDARD_CONTRACT_ADDRESS,
                    abi: STANDARD_ABI,
                    functionName: "isSequenceExecuted",
                    args: [BigInt(rawId), BigInt(sequenceId)],
                });
                if (!isExecuted) {
                    break;
                }
                sequenceId++;
            }

            await publicClient.simulateContract({
                address: STANDARD_CONTRACT_ADDRESS,
                abi: STANDARD_ABI,
                functionName: "executePayment",
                account: userAddress,
                args: [BigInt(rawId), BigInt(sequenceId)],
            });

            const txHash = await executeContractWrite({
                address: STANDARD_CONTRACT_ADDRESS,
                abi: STANDARD_ABI,
                functionName: "executePayment",
                args: [BigInt(rawId), BigInt(sequenceId)],
            });

            const receipt = await publicClient.waitForTransactionReceipt({
                hash: txHash as `0x${string}`,
                timeout: 120_000,
            });

            if (receipt.status !== "success") {
                throw new Error("Payment execution transaction reverted on-chain.");
            }

            await refetchBalancesAndTier();
            setRefreshTrigger((prev) => prev + 1);
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Error retrying subscription charge:", err);
            setToastMessage(err.message || "Failed to execute subscription payment.");
            setShowToast(true);
            setTimeout(() => setShowToast(false), 4000);
            throw err;
        }
    };

    const handleReplayWebhook = async (eventId?: string) => {
        setIsReplaying(true);
        setReplayStatus(eventId ? "Replaying event..." : "Resending latest event...");
        try {
            const res = await fetch("/api/webhooks/events/replay", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(eventId ? { eventId } : { latest: true, environment: webhookEnvironment }),
            });
            const data = await res.json();
            if (data.success) {
                setReplayStatus(`Webhook event successfully re-delivered. HTTP ${data.status || 200} OK.`);
                await fetchWebhookEvents(webhookEnvironment);
            } else {
                setReplayStatus(`Webhook re-delivery failed: ${data.error || ("HTTP " + (data.status || 500))}`);
            }
            setTimeout(() => setReplayStatus(null), 4000);
        } catch (err) {
            console.error("Error replaying webhook:", err);
            setReplayStatus("Network error replaying webhook.");
            setTimeout(() => setReplayStatus(null), 4000);
        } finally {
            setIsReplaying(false);
        }
    };

    /* Must stay a subset of SUPPORTED_TEST_EVENTS in src/app/api/webhooks/test/route.ts. The buttons
       used to send "test" and "subscription.created", which that route rejects, so two of the three
       health checks failed with a 400 every time. */
    const handleSendWebhookTest = async (eventType: (typeof WEBHOOK_TEST_EVENTS)[number][0]) => {
        setIsTestingWebhook(eventType);
        setReplayStatus(`Sending ${eventType} test event...`);
        try {
            const res = await fetch("/api/webhooks/test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ eventType }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                throw new Error(data.error || data.message || "Test webhook delivery failed.");
            }
            setReplayStatus(data.message || `${eventType} test event sent.`);
            await Promise.all([fetchWebhookEndpoints(), fetchWebhookEvents(webhookEnvironment)]);
        } catch (err: any) {
            setReplayStatus(err.message || "Network error sending test webhook.");
        } finally {
            setIsTestingWebhook(null);
            setTimeout(() => setReplayStatus(null), 6000);
        }
    };


    const handleWithdraw = async (targetAddress?: string) => {
        if (vaultBalance <= 0) return;
        setIsWithdrawing(true);
        try {
            const liveBalanceRaw = await publicClient.readContract({
                address: SUBSCRIPT_ROUTER_ADDRESS,
                abi: ROUTER_ABI,
                functionName: "merchantBalances",
                args: [address as `0x${string}`],
            });
            const liveBalance = Number(formatUnits(liveBalanceRaw, 6));
            if (Math.abs(liveBalance - vaultBalance) > 0.000001) {
                setVaultBalance(liveBalance);
                throw new Error(`Claimable balance changed to ${liveBalance.toFixed(2)} USDC. Review the updated amount before confirming again.`);
            }
            const hasTarget = targetAddress && targetAddress.toLowerCase() !== address?.toLowerCase();
            const txHash = await executeContractWrite({
                address: SUBSCRIPT_ROUTER_ADDRESS,
                abi: ROUTER_ABI,
                functionName: hasTarget ? "withdrawTo" : "withdraw",
                args: hasTarget ? [targetAddress as `0x${string}`] : [],
            });

            const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash as `0x${string}` });
            if (receipt.status !== "success") throw new Error("The withdrawal failed before on-chain confirmation.");

            setWithdrawSuccess(true);
            setToastMessage("Withdrawal confirmed on Arc");
            setShowToast(true);
            setTimeout(() => setShowToast(false), 4000);
            setTimeout(() => setWithdrawSuccess(false), 4000);
            refetchVaultBalance();
            refetchWalletBalance();
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Withdraw failed:", err);
            throw err;
        } finally {
            setIsWithdrawing(false);
        }
    };



    const handleReroute = async () => {
        if (!rerouteAddress || !rerouteAddress.startsWith("0x") || rerouteAddress.length !== 42) {
            setAdvancedError("Please enter a valid Ethereum address (0x...).");
            return;
        }
        setIsRerouting(true);
        setAdvancedError(null);
        try {
            await executeContractWrite({
                address: SUBSCRIPT_ROUTER_ADDRESS,
                abi: ROUTER_ABI,
                functionName: "configurePayoutDestination",
                args: [rerouteAddress as `0x${string}`],
            });
            setRerouteSuccess(true);
            setTimeout(() => setRerouteSuccess(false), 4000);
            refetchPayoutDest();
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Reroute failed:", err);
            setAdvancedError(formatWalletError(err));
        } finally {
            setIsRerouting(false);
        }
    };

    const handleToggleShielded = () => {
        // Fail-closed: Confidential batch payouts cannot be toggled in preview mode
        return;
    };

    const handleGenerateViewKey = () => {
        try {
            const keyBytes = ethers.randomBytes(32);
            const keyHex = ethers.hexlify(keyBytes);
            setViewKey(keyHex);
            setIsViewKeyRegistered(false);
            setShowViewKey(true);
        } catch (err) {
            console.error("Failed to generate view key:", err);
        }
    };

    const handleCopyViewKey = () => {
        if (!viewKey) return;
        navigator.clipboard.writeText(viewKey);
        setCopiedViewKey(true);
        setTimeout(() => setCopiedViewKey(false), 2000);
    };

    const handleSaveConfidentiality = async () => {
        if (!viewKey || !address) return;
        setIsSavingConfidentiality(true);
        setAdvancedError(null);
        try {
            const viewKeyHash = ethers.keccak256(viewKey);

            /* 1. If key is not registered, use commit-reveal to prevent front-running */
            if (!isViewKeyRegistered) {
                /* Generate a random salt to blind the commitment */
                const salt = ethers.hexlify(ethers.randomBytes(32));

                /* commitment = keccak256(abi.encodePacked(viewKeyHash, msg.sender, salt)) */
                const commitment = ethers.keccak256(
                    ethers.solidityPacked(
                        ["bytes32", "address", "bytes32"],
                        [viewKeyHash, address, salt]
                    )
                );

                /* Phase 1: commit the blinded hash */
                await executeContractWrite({
                    address: CONFIDENTIAL_CONTRACT_ADDRESS,
                    abi: CONFIDENTIAL_CONTRACT_ABI,
                    functionName: "commitViewKey",
                    args: [commitment],
                });

                /* Wait for COMMIT_DELAY blocks (~20s on Arc with ~2s blocks).
                   Poll the chain until enough blocks have passed. */
                const provider = new ethers.BrowserProvider((window as any).ethereum);
                const commitBlockNum = await provider.getBlockNumber();
                const targetBlock = commitBlockNum + 11; /* COMMIT_DELAY (10) + 1 margin */

                await new Promise<void>((resolve, reject) => {
                    const maxWait = setTimeout(() => reject(new Error("Timed out waiting for commit delay")), 120_000);
                    const poll = setInterval(async () => {
                        try {
                            const current = await provider.getBlockNumber();
                            if (current >= targetBlock) {
                                clearInterval(poll);
                                clearTimeout(maxWait);
                                resolve();
                            }
                        } catch {
                            /* keep polling */
                        }
                    }, 2000);
                });

                /* Phase 2: reveal the view key hash */
                await executeContractWrite({
                    address: CONFIDENTIAL_CONTRACT_ADDRESS,
                    abi: CONFIDENTIAL_CONTRACT_ABI,
                    functionName: "revealViewKey",
                    args: [viewKeyHash, salt],
                });
            }

            /* 2. Update backend database setting */
            const res = await fetch("/api/merchant/confidentiality", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    shieldedPayoutsEnabled: shieldedEnabled,
                    viewKeyHash: viewKeyHash
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to save confidentiality settings on server");
            }

            setIsViewKeyRegistered(true);
            /* Store in sessionStorage (not localStorage) — cleared on tab close to
               reduce the XSS exposure window for the plaintext view key. */
            if (typeof window !== "undefined" && address) {
                sessionStorage.setItem(`subscript_viewkey_${address.toLowerCase()}`, viewKey);
            }
            
            /* Refresh settings */
            await refetchBalancesAndTier();
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            console.error("Save confidentiality error:", err);
            setAdvancedError(err.message || "Failed to register View Key");
        } finally {
            setIsSavingConfidentiality(false);
        }
    };


    const handleTriggerKeeper = async () => {
        setIsTriggeringKeeper(true);
        setKeeperStatus(null);
        setKeeperError(null);
        try {
            const response = await fetch("/api/keeper/trigger", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || "Failed to trigger keepers");
            }
            if (data.executedCount > 0) {
                setKeeperStatus(`Checked successfully. Executed ${data.executedCount} recurring subscription payment(s) on-chain!`);
            } else {
                setKeeperStatus("Checked successfully. No recurring subscriptions are currently due for renewal.");
            }
            setTimeout(() => setKeeperStatus(null), 5000);
            refetchBalancesAndTier();
        } catch (err: any) {
            console.error("Manual keeper trigger failed:", err);
            setKeeperError(err.message || "Execution failed");
            setTimeout(() => setKeeperError(null), 5000);
        } finally {
            setIsTriggeringKeeper(false);
        }
    };

    const merchantWalletAddress = activeMerchantAddress || "";
    const checkoutCode = useMemo(() => `import { SubScriptCheckoutButton } from "@/components/subscript/SubScriptCheckoutButton";

<SubScriptCheckoutButton
  amountUsdc="${subCap}"
  planName="${subName}"
  description="${subInterval} access"
  externalReference="user_or_order_id"
/>`, [subCap, subInterval, subName]);

    const agentIntegrationPrompt = useMemo(() => {
        return `I want to integrate the SubScript Protocol into this codebase.
Please inspect the workspace. If the initialization package has NOT been run yet, please run it in the terminal first:
npx @subscriptonarc/cli init

This initialization tool installs the SubScript SDK, prompts for deployment parameters, writes SUBSCRIPT_SECRET_KEY and SUBSCRIPT_WEBHOOK_SECRET into .env.local, configures .cursorrules, and scaffolds both a server-side checkout intent route and a signed webhook route.

Once initialized, read .env.local and the .cursorrules file to find the plan parameters (merchant wallet address, plan name, plan cap, interval) and target framework.

Here are my project configuration specifications for this integration:
- Wallet Connection Provider: ${walletProvider === "none" ? "None / Implement standard wallet connection (e.g. RainbowKit or Privy)" : walletProvider}
- Backend & Database Provider: ${dbProvider === "none" ? "None / Detect database from project structure or recommend Prisma" : dbProvider}
- Session Persistence Mechanism: ${sessionProvider === "none" ? "None / Detect session pattern or recommend HTTP secure cookies or JWT" : sessionProvider}

Please complete the following implementation tasks:
1. Checkout Intent Creation: Locate the generated server route (for example, src/app/api/subscript/checkout/route.ts). From the pricing page, call that route with amountUsdc, title, description, externalReference, and an idempotencyKey. Store the returned intentId beside the logged-in user/order/subscription before redirecting the user to checkoutUrl.
2. Webhook Fulfillment: Locate the generated webhook route (for example, src/app/api/webhooks/subscript/route.ts or an Express router). Keep raw-body x-subscript-signature verification enabled. When event.type === "payment.succeeded" (its alias "payment.success" is also accepted), use data.intent_id or data.checkout_session_id to find the local record, enforce idempotency with event.id, and unlock the matching plan exactly once using ${dbProvider === "none" ? "the detected database" : dbProvider}.
3. User Session: Set up session recreation/persistence using ${sessionProvider === "none" ? "HTTP-only secure cookies or JWT" : sessionProvider} so the frontend can determine whether the logged-in user has an active paid subscription. Do not ask my app to know the payer wallet; SubScript maps wallet payment activity to the Checkout Intent.
4. Payment Rail Boundary: Treat hosted checkout as Arc-native USDC only. Do not add unsupported cross-chain checkout claims.
5. Clean Code Practices: Keep SUBSCRIPT_SECRET_KEY and SUBSCRIPT_WEBHOOK_SECRET server-side only. Do not add emojis in comments or logs.`;
    }, [walletProvider, dbProvider, sessionProvider]);

    const cursorMcpConfig = useMemo(() => JSON.stringify({
        mcpServers: {
            subscript: {
                command: "npx",
                args: ["-y", "@subscriptonarc/mcp"],
                env: {
                    SUBSCRIPT_MERCHANT_ADDRESS: merchantWalletAddress || "0xYOUR_CONNECTED_WALLET_ADDRESS",
                    SUBSCRIPT_CHAIN_ID: String(activeArcChain.id),
                    SUBSCRIPT_ROUTER_ADDRESS,
                    SUBSCRIPT_USDC_NATIVE_GAS_ADDRESS: USDC_NATIVE_GAS_ADDRESS,
                },
            },
        },
    }, null, 2), [merchantWalletAddress]);

    const handleConnect = () => {
        const connector = connectors.find((c) => c.id === "injected") || connectors[0];
        if (connector) {
            connect({ connector });
        } else {
            connect({ connector: injected() });
        }
    };


    const activeAllowances = merchantAnalytics?.activeSubscriptions ?? ledgers.filter(l => l.active).length;
    const totalSubs = merchantAnalytics?.totalSubscriptions ?? ledgerPagination.total;
    const revokedCount = Math.max(0, totalSubs - activeAllowances);
    const failureRate = totalSubs > 0 ? ((revokedCount / totalSubs) * 100).toFixed(1) : "0.0";
    /* Only subscriptions that will actually renew belong in a forward projection: an
       on-chain-active sub that is mid-failed-renewal, past due, or ending at period end
       will not collect next cycle, so counting it overstates expected volume. Mirrors
       the isPaying definition in AnalyticsDashboard. */
    const projected30DaySettlement = merchantAnalytics?.mrrUsdc ?? ledgers.reduce((acc, sub) => {
        const willRenew = sub.active
            && sub.billingStatus === "ACTIVE"
        if (!willRenew) return acc;
        const amountNum = parseFloat(sub.rawAmount) || 0;
        const periodNum = parseFloat(sub.rawPeriod) || 2592000;
        const monthlyEquivalent = amountNum * (2592000 / periodNum);
        return acc + monthlyEquivalent;
    }, 0);

    const primaryColorText = "text-[#082824]";
    const primaryColorBg = "bg-[#8AB4DB]";

    const renderPaymentLinksTab = () => {
        if (isConnected && address && !sessionWallet && !embeddedWallet) {
            return (
                <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-center max-w-md mx-auto space-y-6 py-12 text-black font-sans">
                    <Shield className="w-10 h-10 mx-auto text-[#082824]" />
                    <h2 className="text-lg font-semibold text-black">Verify Wallet Ownership</h2>
                    <p className="text-xs text-black/60 leading-relaxed max-w-xs mx-auto">
                        To protect your payment configurations and links, please sign a secure message using your connected wallet.
                    </p>
                    <button
                        onClick={handleBackendLogin}
                        disabled={isLoggingIn}
                        className="w-full py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                    >
                        {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin text-[#082824]" /> : <Shield className="w-4 h-4" />}
                        Authenticate Developer Portal
                    </button>
                </div>
            );
        }

        return (
            <div className="space-y-8">
                {/* Create Payment Link Form */}
                <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                    <div>
                        <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2 flex items-center gap-2.5">
                            <Link2 className="w-5 h-5 text-[#082824]" />
                            Create Hosted Payment Link
                        </h2>
                        <p className="text-sm sm:text-base text-black/70 font-sans leading-relaxed">
                            Generate direct checkout links for individual purchases. Customers will pay USDC on the Arc Network.
                        </p>
                    </div>

                    <form onSubmit={handleCreatePaymentLink} className="space-y-5 font-sans text-sm sm:text-base">
                        <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Product Title *</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Pro Membership Key"
                                    value={linkTitle}
                                    onChange={(e) => setLinkTitle(e.target.value)}
                                    required
                                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">USDC Amount *</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    placeholder="e.g. 15.00"
                                    value={linkAmountUsdc}
                                    onChange={(e) => setLinkAmountUsdc(e.target.value)}
                                    required
                                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Description</label>
                            <textarea
                                placeholder="Describe what the customer gets with this payment link..."
                                value={linkDescription}
                                onChange={(e) => setLinkDescription(e.target.value)}
                                rows={3}
                                className="w-full resize-none rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                            />
                        </div>

                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={() => setShowLinkAdvanced(!showLinkAdvanced)}
                                className="text-xs sm:text-sm text-black/70 hover:text-black flex items-center gap-1.5 font-bold transition-colors"
                            >
                                <Sliders className="w-4 h-4" />
                                {showLinkAdvanced ? "Hide Advanced Options" : "Show Advanced Options"}
                            </button>
                        </div>

                        {showLinkAdvanced && (
                            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-black/10">
                                <div className="col-span-2 grid grid-cols-1 @[720px]/merchant:grid-cols-3 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setLinkDurationMinutes(1440);
                                            setLinkMaxUses("1");
                                        }}
                                        className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                                            linkDurationMinutes === 1440 && linkMaxUses === "1"
                                                ? "border-[#082824] bg-[#082824] text-white shadow-sm dark:border-white/30 dark:bg-white dark:text-[#082824]"
                                                : "border-black/10 bg-black/5 text-black/70 hover:bg-black/10 hover:text-black dark:border-white/10 dark:bg-white/10 dark:text-white/75 dark:hover:bg-white/15 dark:hover:text-white"
                                        }`}
                                    >
                                        One-Time 24H
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setLinkDurationMinutes(7 * 24 * 60);
                                            setLinkMaxUses("");
                                        }}
                                        className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                                            linkDurationMinutes === 7 * 24 * 60 && linkMaxUses !== "1"
                                                ? "border-[#082824] bg-[#082824] text-white shadow-sm dark:border-white/30 dark:bg-white dark:text-[#082824]"
                                                : "border-black/10 bg-black/5 text-black/70 hover:bg-black/10 hover:text-black dark:border-white/10 dark:bg-white/10 dark:text-white/75 dark:hover:bg-white/15 dark:hover:text-white"
                                        }`}
                                    >
                                        Reusable 7D
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setLinkDurationMinutes(0);
                                            setLinkMaxUses("");
                                        }}
                                        className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                                            linkDurationMinutes === 0
                                                ? "border-[#082824] bg-[#082824] text-white shadow-sm dark:border-white/30 dark:bg-white dark:text-[#082824]"
                                                : "border-black/10 bg-black/5 text-black/70 hover:bg-black/10 hover:text-black dark:border-white/10 dark:bg-white/10 dark:text-white/75 dark:hover:bg-white/15 dark:hover:text-white"
                                        }`}
                                    >
                                        No Expiry
                                    </button>
                                </div>
                                <div className="space-y-1.5 col-span-2">
                                    <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Expiration Window</label>
                                    <DurationPicker
                                        value={linkDurationMinutes}
                                        onChange={(mins) => setLinkDurationMinutes(mins)}
                                    />
                                    <p className="text-xs text-black/50">Set duration to 00:00 for a link that does not expire automatically.</p>
                                </div>

                                <div className="space-y-1.5 col-span-2">
                                    <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">External Reference (Optional)</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. internal-sku-102"
                                        value={linkExternalReference}
                                        onChange={(e) => setLinkExternalReference(e.target.value)}
                                        className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                    />
                                </div>

                                <div className="col-span-2 space-y-3 rounded-2xl border border-black/10 bg-black/[0.02] p-5">
                                    <p className="text-xs sm:text-sm font-bold text-[#082824]">
                                        Invoice details <span className="font-normal text-black/50">(optional, turns this link into an invoice; shown on the checkout page)</span>
                                    </p>
                                    <div className="grid gap-3 @[720px]/merchant:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Invoice Number</label>
                                            <input
                                                type="text"
                                                placeholder="INV-2026-001"
                                                value={linkInvoiceNumber}
                                                onChange={(e) => setLinkInvoiceNumber(e.target.value.slice(0, 64))}
                                                className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-black text-sm transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Due Date</label>
                                            <input
                                                type="date"
                                                value={linkDueDate}
                                                onChange={(e) => setLinkDueDate(e.target.value)}
                                                className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-black text-sm transition-colors focus:border-[#8AB4DB] focus:outline-none [color-scheme:light]"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Payer Email</label>
                                            <input
                                                type="email"
                                                placeholder="billing@client.com"
                                                value={linkPayerEmail}
                                                onChange={(e) => setLinkPayerEmail(e.target.value)}
                                                className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3 text-black text-sm transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-1.5 col-span-2">
                                    <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Maximum Uses</label>
                                    <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        placeholder="Unlimited"
                                        value={linkMaxUses}
                                        onChange={(e) => setLinkMaxUses(e.target.value)}
                                        className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                    />
                                    <p className="text-xs text-black/50">Use 1 for one-time checkout links. Leave blank for unlimited reusable links.</p>
                                </div>
                            </div>
                        )}

                        {linkError && (
                            <p className="text-red-500 text-xs sm:text-sm font-bold">{linkError}</p>
                        )}
                        {linkSuccess && (
                            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-5 space-y-4 font-sans text-left text-black">
                                <p className="text-emerald-700 text-sm font-bold">
                                    Payment link created
                                </p>
                                {createdLinkInfo && (
                                    <div className="flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-center justify-between gap-3 bg-white border border-black/10 rounded-2xl p-3.5">
                                        <span className="text-xs sm:text-sm font-mono text-black/80 truncate max-w-[190px] xs:max-w-[240px] sm:max-w-none flex-1">
                                            {createdLinkInfo.checkoutUrl}
                                        </span>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActiveQrCodeLink(createdLinkInfo.checkoutUrl);
                                                    setActiveQrCodeTitle(createdLinkInfo.title);
                                                }}
                                                className="p-2.5 rounded-xl bg-black/5 hover:bg-black/10 border border-black/10 text-black/80 hover:text-black transition-all flex items-center justify-center"
                                                title="Show QR Code"
                                            >
                                                <QrCode className="w-4 h-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleCopyLink(createdLinkInfo.id, createdLinkInfo.checkoutUrl)}
                                                className="px-4 py-2 rounded-xl bg-[#D4E3E8] hover:bg-[#D4E3E8]/80 border border-black/10 text-[#082824] text-xs sm:text-sm font-bold transition-all"
                                            >
                                                {linkCopyFeedback[createdLinkInfo.id] ? "Copied!" : "Copy Link"}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex justify-end pt-2">
                            <button
                                type="submit"
                                disabled={isCreatingLink || !linkTitle || !linkAmountUsdc}
                                className="px-8 py-3.5 bg-[#000000] hover:bg-black/85 disabled:opacity-50 text-white text-sm sm:text-base font-bold rounded-full transition-all flex items-center gap-2 font-sans shadow-sm"
                            >
                                <Link2 className="w-4 h-4" />
                                {isCreatingLink ? "Creating..." : "Create Link"}
                            </button>
                        </div>
                    </form>
                </div>

                {/* Existing Payment Links List */}
                <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 text-black dark:text-white space-y-6 shadow-sm">
                    <div>
                        <h2 className="text-lg font-bold sm:text-xl text-[#082824] dark:text-white mb-1.5">Payment Links</h2>
                        <p className="text-xs sm:text-sm text-black/70 dark:text-white/70 font-sans leading-relaxed">
                            Your payment links in one place. Share them with customers or check their status.
                        </p>
                    </div>

                    <div className="relative">
                        {isLinksLoading && paymentLinks.length > 0 && (
                            <div className="absolute inset-0 bg-black/10 backdrop-blur-[1px] flex items-center justify-center rounded-2xl z-20">
                                <Loader2 className="w-6 h-6 animate-spin text-[#082824]" />
                            </div>
                        )}
                        {isLinksLoading && paymentLinks.length === 0 ? (
                            <div role="status" aria-label="Loading payment links" className="space-y-3 py-3 animate-pulse motion-reduce:animate-none">
                                <span className="sr-only">Loading payment links…</span>
                                {Array.from({ length: 3 }).map((_, i) => (
                                    <div key={i} className="flex justify-between items-center gap-3 bg-black/5 border border-black/5 rounded-2xl p-4">
                                        <div className="min-w-0 space-y-1.5">
                                            <div className="h-4 w-32 max-w-full rounded bg-black/15" />
                                            <div className="h-3 w-20 max-w-full rounded bg-black/10" />
                                        </div>
                                        <div className="h-4 w-16 rounded bg-black/15" />
                                        <div className="h-6 w-20 rounded-xl bg-black/10" />
                                    </div>
                                ))}
                            </div>
                        ) : paymentLinks.length === 0 ? (
                            <div className="text-center py-12 border border-black/10 dark:border-white/10 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02]">
                                <p className="text-black/50 dark:text-white/50 text-xs font-sans">No payment links created yet.</p>
                            </div>
                        ) : (
                            <>
                            <div className="overflow-x-auto">
                                <table className="w-full border-collapse font-sans text-xs">
                                    <thead>
                                        <tr className="border-b border-black/10 dark:border-white/10 text-[10px] uppercase tracking-wider text-black/60 dark:text-white/60 text-left font-sans">
                                            <th className="pb-3 pr-3 font-bold w-[28%] min-w-[170px]">Title</th>
                                            <th className="pb-3 px-3 font-bold whitespace-nowrap">Amount</th>
                                            <th className="pb-3 px-3 font-bold hidden md:table-cell">Reference</th>
                                            <th className="pb-3 px-3 font-bold hidden sm:table-cell whitespace-nowrap">Expiration</th>
                                            <th className="pb-3 px-3 font-bold">Status</th>
                                            <th className="pb-3 pl-3 font-bold text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-black/5 dark:divide-white/5 font-sans">
                                    {(() => {
                                        const linksPageSize = 5;
                                        const paginatedLinks = paymentLinks.slice(linksPage * linksPageSize, (linksPage + 1) * linksPageSize);
                                        return paginatedLinks.map((link) => {
                                            const isExpired = link.expires_at && new Date(link.expires_at) < new Date();
                                            const isExhausted = link.max_uses != null && Number(link.use_count || 0) >= Number(link.max_uses);
                                            const status = !link.active 
                                                ? "Inactive" 
                                                : isExhausted
                                                    ? "Exhausted"
                                                    : isExpired 
                                                        ? "Expired" 
                                                        : "Active";

                                            return (
                                                <Fragment key={link.id}>
                                                    <tr className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                                                        <td className="py-3.5 pr-3 align-middle">
                                                            <div className="font-bold text-[#082824] dark:text-white text-xs sm:text-[13px] leading-tight truncate max-w-[190px] sm:max-w-[260px] md:max-w-[300px]" title={link.title}>
                                                                {link.title}
                                                            </div>
                                                            {link.description && (
                                                                <div className="text-[10px] text-black/60 dark:text-white/60 truncate max-w-[190px] sm:max-w-[260px] mt-0.5" title={link.description}>
                                                                    {link.description}
                                                                </div>
                                                            )}
                                                            {link.max_uses != null && (
                                                                <div className="text-[9px] text-black/40 dark:text-white/40 font-mono mt-0.5">
                                                                    Uses: {link.use_count || 0}/{link.max_uses}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 font-mono font-bold text-[#082824] dark:text-white text-xs sm:text-[13px] whitespace-nowrap align-middle">
                                                            ${(Number(link.amount_usdc) / 1000000).toFixed(2)}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-black/70 dark:text-white/70 font-mono hidden md:table-cell text-[11px] truncate max-w-[130px] align-middle" title={link.external_reference || ""}>
                                                            {link.external_reference || "—"}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-black/60 dark:text-white/60 hidden sm:table-cell text-[11px] whitespace-nowrap align-middle">
                                                            {link.expires_at ? new Date(link.expires_at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }) : "Never"}
                                                        </td>
                                                        <td className="py-3.5 px-3 align-middle">
                                                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border whitespace-nowrap ${
                                                                status === "Active"
                                                                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                                                                    : status === "Expired"
                                                                        ? "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/30"
                                                                        : "bg-black/5 border-black/10 text-black/50 dark:bg-white/10 dark:text-white/50 dark:border-white/10"
                                                            }`}>
                                                                {status}
                                                            </span>
                                                        </td>
                                                        <td className="py-3.5 pl-3 text-right align-middle">
                                                            <div className="flex gap-1.5 justify-end items-center font-sans">
                                                                <button
                                                                    onClick={() => handleCopyLink(link.id, link.checkoutUrl)}
                                                                    className="h-7 px-2.5 rounded-lg bg-[#D4E3E8] hover:bg-[#c6d8de] dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-[#082824] dark:text-white text-[10px] font-bold transition-all flex items-center gap-1 shrink-0"
                                                                    title={linkCopyFeedback[link.id] ? "Copied!" : "Copy Link"}
                                                                >
                                                                    {linkCopyFeedback[link.id] ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                                                    <span className="hidden sm:inline">{linkCopyFeedback[link.id] ? "Copied!" : "Copy Link"}</span>
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        const url = getPublicCheckoutUrl(link.id, link.checkoutUrl);
                                                                        setActiveQrCodeLink(url);
                                                                        setActiveQrCodeTitle(link.title);
                                                                    }}
                                                                    className="h-7 w-7 rounded-lg bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-black/80 dark:text-white/80 transition-all flex items-center justify-center shrink-0"
                                                                    title="Show QR Code"
                                                                >
                                                                    <QrCode className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        setExpandedLinkId(expandedLinkId === link.id ? null : link.id);
                                                                    }}
                                                                    className={`h-7 w-7 rounded-lg border transition-all flex items-center justify-center shrink-0 ${
                                                                        expandedLinkId === link.id
                                                                            ? "bg-[#D4E3E8] dark:bg-white/20 border-black/20 dark:border-white/20 text-[#082824] dark:text-white"
                                                                            : "bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-black/80 dark:text-white/80"
                                                                    }`}
                                                                    title="Show Payments Stats"
                                                                >
                                                                    <BarChart3 className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    onClick={() => handleToggleLinkActive(link.id, link.active)}
                                                                    className={`h-7 px-2.5 rounded-lg border text-[10px] font-bold transition-all flex items-center gap-1 shrink-0 ${
                                                                        link.active
                                                                            ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/20 dark:border-amber-400/30 text-amber-700 dark:text-amber-300"
                                                                            : "bg-[#D4E3E8] hover:bg-[#c6d8de] dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-[#082824] dark:text-white"
                                                                    }`}
                                                                    title={link.active ? "Deactivate" : "Activate"}
                                                                >
                                                                    {link.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                                                    <span className="hidden sm:inline">{link.active ? "Deactivate" : "Activate"}</span>
                                                                </button>
                                                                <button
                                                                    onClick={() => handleDeleteLink(link.id)}
                                                                    className="h-7 w-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-600 dark:text-red-400 transition-all flex items-center justify-center shrink-0"
                                                                    title="Delete Link"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                    {expandedLinkId === link.id && (
                                                        <tr className="bg-black/[0.01]">
                                                            <td colSpan={6} className="py-4 px-6 border-l-2 border-[#8AB4DB] bg-white rounded-r-2xl">
                                                                <div className="space-y-3 font-sans">
                                                                    <div className="flex justify-between items-center">
                                                                        <span className="text-black font-semibold text-xs">Link Stats & Payments</span>
                                                                        <span className="text-[10px] text-black/50">Total Payments: {link.payments?.length || 0}</span>
                                                                    </div>
                                                                    <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-[minmax(0,1fr)_auto] gap-3 items-start border border-black/10 rounded-xl bg-black/[0.02] p-3">
                                                                        <div className="space-y-1">
                                                                            <div className="text-[10px] text-black/50 font-semibold">Link Rules</div>
                                                                            <div className="text-[11px] text-black/70">
                                                                                {link.max_uses != null ? `Uses ${link.use_count || 0}/${link.max_uses}` : "Unlimited uses"}
                                                                                {" · "}
                                                                                {link.expires_at ? `Expires ${new Date(link.expires_at).toLocaleString()}` : "No automatic expiry"}
                                                                            </div>
                                                                        </div>
                                                                        <div className="grid grid-cols-3 gap-2">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleUpdateLinkRules(link.id, 1440, "1")}
                                                                                className="px-3 py-2 rounded-lg border border-black/10 bg-[#D4E3E8] text-[#082824] text-[9px] font-semibold hover:bg-[#D4E3E8]/80 transition-colors"
                                                                            >
                                                                                One-Time
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleUpdateLinkRules(link.id, 7 * 24 * 60, null)}
                                                                                className="px-3 py-2 rounded-lg border border-black/10 bg-black/5 text-black/70 text-[9px] font-semibold hover:bg-black/10 hover:text-black transition-colors"
                                                                            >
                                                                                7D Reuse
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleUpdateLinkRules(link.id, 0, null)}
                                                                                className="px-3 py-2 rounded-lg border border-black/10 bg-black/5 text-black/70 text-[9px] font-semibold hover:bg-black/10 hover:text-black transition-colors"
                                                                            >
                                                                                No Expiry
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    {!link.payments || link.payments.length === 0 ? (
                                                                        <div className="py-4 text-center text-[11px] text-black/40 border border-dashed border-black/10 rounded-xl">
                                                                            No payments recorded for this checkout link yet.
                                                                        </div>
                                                                    ) : (
                                                                        <div className="overflow-x-auto border border-black/10 rounded-xl bg-white">
                                                                            <table className="w-full text-left border-collapse text-[10px]">
                                                                                <thead>
                                                                                    <tr className="border-b border-black/10 bg-black/[0.02] text-[9px] text-black/50 font-semibold">
                                                                                        <th className="py-2.5 px-3">Payment</th>
                                                                                        <th className="py-2.5 px-3">Tx Hash</th>
                                                                                        <th className="py-2.5 px-3">Date</th>
                                                                                        <th className="py-2.5 px-3 text-right">Amount</th>
                                                                                    </tr>
                                                                                </thead>
                                                                                <tbody className="divide-y divide-black/10 font-mono text-black/70">
                                                                                    {link.payments.map((p: any) => (
                                                                                        <tr key={p.id} className="hover:bg-black/[0.02] transition-colors">
                                                                                            {/* Was the payer's alias or wallet. The API no longer sends either — a
                                                                                                merchant gets the amount and their own settlement, not who paid. */}
                                                                                            <td className="py-2 px-3 text-[#082824]">
                                                                                                {p.id ? `#${String(p.id).slice(0, 8)}` : "-"}
                                                                                            </td>
                                                                                            <td className="py-2 px-3 text-black/50 hover:text-[#082824] transition-colors">
                                                                                                {p.tx_hash ? (
                                                                                                    <a 
                                                                                                        href={`${activeArcChain.blockExplorers.default.url}/tx/${p.tx_hash}`}
                                                                                                        target="_blank" 
                                                                                                        rel="noopener noreferrer"
                                                                                                    >
                                                                                                        {p.tx_hash.slice(0, 10)}...{p.tx_hash.slice(-8)}
                                                                                                    </a>
                                                                                                ) : "-"}
                                                                                            </td>
                                                                                            <td className="py-2 px-3 text-black/50">
                                                                                                {p.created_at ? new Date(p.created_at).toLocaleString() : "-"}
                                                                                            </td>
                                                                                            <td className="py-2 px-3 text-right text-black font-sans font-semibold">
                                                                                                ${(Number(p.amount_usdc) / 1000000).toFixed(2)}
                                                                                            </td>
                                                                                        </tr>
                                                                                    ))}
                                                                                </tbody>
                                                                            </table>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        });
                                    })()}
                                </tbody>
                            </table>
                        </div>

                        {(() => {
                            const linksPageSize = 5;
                            const totalPages = Math.ceil(paymentLinks.length / linksPageSize);
                            if (totalPages <= 1) return null;
                            return (
                                <div className="flex items-center justify-between pt-4 mt-2 border-t border-white/5 font-sans">
                                    <span className="text-[10px] text-white/40 uppercase font-bold tracking-wider">
                                        Page {linksPage + 1} of {totalPages}
                                    </span>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            disabled={linksPage === 0}
                                            onClick={() => setLinksPage((p) => Math.max(0, p - 1))}
                                            className="px-3 py-1.5 bg-white/5 hover:bg-white/10 disabled:opacity-30 border border-white/10 text-white rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all"
                                        >
                                            Prev
                                        </button>
                                        <button
                                            type="button"
                                            disabled={linksPage >= totalPages - 1}
                                            onClick={() => setLinksPage((p) => Math.min(totalPages - 1, p + 1))}
                                            className="px-3 py-1.5 bg-white/5 hover:bg-white/10 disabled:opacity-30 border border-white/10 text-white rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all"
                                        >
                                            Next
                                        </button>
                                    </div>
                                </div>
                            );
                        })()}
                    </>
                    )}
                    </div>
                </div>
            </div>
        );
    };

    const renderPlansTab = () => {
        const activePlans = merchantPlans.filter((plan) => plan.active);
        const inactivePlans = merchantPlans.filter((plan) => !plan.active);
        /* The most recent promotion per plan (active first) drives the row's promo panel. */
        const promotionsByPlan = new Map<string, PlanPromotion>();
        for (const promo of planPromotions) {
            const existing = promotionsByPlan.get(promo.planId);
            if (!existing || (promo.active && !existing.active)) {
                promotionsByPlan.set(promo.planId, promo);
            }
        }

        return (
            <div className="space-y-8">
                <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6">
                    <div className="flex flex-col gap-3 @[640px]/merchant:flex-row @[640px]/merchant:items-start @[640px]/merchant:justify-between">
                        <div>
                            <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2 flex items-center gap-2.5">
                                <Sliders className="w-5 h-5 text-[#082824]" />
                                Create Subscription Plan
                            </h2>
                            <p className="text-sm sm:text-base text-black/70 font-sans leading-relaxed">
                                Publish named recurring USDC plans. Share each plan&apos;s subscribe link with customers, with no website needed.
                                The same plans power your API keys and webhooks later, so you scale without rebuilding.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={fetchMerchantPlans}
                            disabled={isPlansLoading}
                            className="rounded-full border border-black/10 bg-black/5 px-5 py-2.5 text-xs sm:text-sm font-bold text-black/80 transition hover:border-black/20 hover:text-black disabled:opacity-50 shrink-0"
                        >
                            {isPlansLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Refresh"}
                        </button>
                    </div>

                    <form onSubmit={handleCreatePlan} className="space-y-5 font-sans text-sm sm:text-base">
                        <div className="grid gap-4 @[800px]/merchant:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)] @[800px]/merchant:items-end">
                            <div className="space-y-1.5">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Plan Name</label>
                                <input
                                    type="text"
                                    value={planName}
                                    onChange={(event) => setPlanName(event.target.value)}
                                    placeholder="Pro API Access"
                                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">USDC Amount</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    value={planAmountUsdc}
                                    onChange={(event) => setPlanAmountUsdc(event.target.value)}
                                    placeholder="29.00"
                                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">Period Days</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="366"
                                    value={planPeriodDays}
                                    onChange={(event) => setPlanPeriodDays(event.target.value)}
                                    className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">
                                    Description <span className="font-normal text-black/50">(optional, shown to subscribers)</span>
                                </label>
                                <span className={`text-xs font-bold ${planDescription.length >= PLAN_DESCRIPTION_MAX ? "text-amber-500" : "text-black/50"}`}>
                                    {planDescription.length}/{PLAN_DESCRIPTION_MAX}
                                </span>
                            </div>
                            <textarea
                                value={planDescription}
                                onChange={(event) => setPlanDescription(event.target.value.slice(0, PLAN_DESCRIPTION_MAX))}
                                rows={3}
                                maxLength={PLAN_DESCRIPTION_MAX}
                                placeholder="What's included (features, usage limits, support level, billing terms…)"
                                className="w-full resize-none rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-[#082824] font-bold text-xs sm:text-sm tracking-wide">
                                Details Link <span className="font-normal text-black/50">(optional, &ldquo;view more&rdquo;)</span>
                            </label>
                            <input
                                type="url"
                                inputMode="url"
                                value={planDetailsUrl}
                                onChange={(event) => setPlanDetailsUrl(event.target.value)}
                                placeholder="https://yoursite.com/plans/pro"
                                className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-black text-sm sm:text-base transition-colors focus:border-[#8AB4DB] focus:outline-none"
                            />
                        </div>

                        <div className="flex justify-end pt-2">
                            <button
                                type="submit"
                                disabled={isPlansLoading}
                                className="rounded-full bg-[#000000] px-8 py-3.5 text-sm sm:text-base font-bold text-white transition hover:bg-black/85 disabled:opacity-50 shadow-sm"
                            >
                                {isPlansLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Create"}
                            </button>
                        </div>
                    </form>

                    {planError && <p className="text-xs sm:text-sm font-bold text-red-500">{planError}</p>}
                    {planSuccess && <p className="text-xs sm:text-sm font-bold text-emerald-600">{planSuccess}</p>}
                </div>

                <div className="grid gap-5 @[640px]/merchant:grid-cols-2">
                    <div className="rounded-[34px] min-w-0 overflow-hidden border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm sm:text-base font-bold text-[#082824]">Active Plans</h3>
                            <span className="rounded-full border border-black/10 bg-[#D4E3E8] px-3.5 py-1 text-xs font-bold text-[#082824]">{activePlans.length}</span>
                        </div>
                        {activePlans.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-black/10 p-6 sm:p-8 text-center text-xs sm:text-sm text-black/50">
                                No active plans yet. Create one above to get a shareable subscribe link.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {activePlans.map((plan) => (
                                    <MerchantPlanRow
                                        key={plan.id}
                                        plan={plan}
                                        busy={isPlansLoading}
                                        onToggle={handleTogglePlanActive}
                                        promotion={promotionsByPlan.get(plan.id) ?? null}
                                        onPromotionsChanged={fetchMerchantPlans}
                                        onShowQr={(url, title) => {
                                            setActiveQrCodeLink(url);
                                            setActiveQrCodeTitle(title);
                                        }}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="rounded-[34px] min-w-0 overflow-hidden border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm sm:text-base font-bold text-[#082824]">Inactive Plans</h3>
                            <span className="rounded-full border border-black/10 bg-black/5 px-3.5 py-1 text-xs font-bold text-black/70">{inactivePlans.length}</span>
                        </div>
                        {inactivePlans.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-white/10 p-6 sm:p-8 text-center text-xs text-white/40">
                                Deactivated plans stay here for auditability.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {inactivePlans.map((plan) => (
                                    <MerchantPlanRow
                                        key={plan.id}
                                        plan={plan}
                                        busy={isPlansLoading}
                                        onToggle={handleTogglePlanActive}
                                        promotion={promotionsByPlan.get(plan.id) ?? null}
                                        onPromotionsChanged={fetchMerchantPlans}
                                        onShowQr={(url, title) => {
                                            setActiveQrCodeLink(url);
                                            setActiveQrCodeTitle(title);
                                        }}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    const renderSettingsTab = () => {
        if (!userSettings) {
            return (
                <div role="status" aria-label="Loading merchant settings" className="w-full min-w-0 max-w-5xl space-y-8 font-sans text-black">
                    <span className="sr-only">Loading merchant settings…</span>
                    <div className="space-y-2">
                        <Skeleton className="h-7 sm:h-8 w-60 max-w-full rounded-xl" />
                        <Skeleton className="h-4 w-80 max-w-full rounded-full" />
                    </div>
                    <div className="border border-black/10 bg-[#FFFFF0] rounded-[34px] p-4 space-y-2 shadow-sm">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                            <div key={i} className="p-4 rounded-2xl flex items-center justify-between gap-3 subscript-skeleton">
                                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                                    <div className="w-11 h-11 shrink-0 rounded-2xl bg-[#082824]/10" />
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="h-4 w-36 max-w-full rounded-full bg-[#082824]/20" />
                                        <div className="h-3 w-56 max-w-full rounded-full bg-black/10" />
                                    </div>
                                </div>
                                <div className="w-5 h-5 shrink-0 rounded-full bg-black/10" />
                            </div>
                        ))}
                    </div>
                </div>
            );
        }

        const renderBusinessIdentityCard = () => (
            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4 shadow-sm">
                <div>
                    <h3 className="text-sm font-semibold text-black">Business identity</h3>
                    <p className="mt-1 text-xs text-black/55">Keep track of the three names attached to this merchant account.</p>
                </div>
                <div className="grid grid-cols-1 gap-3 @[860px]/merchant:grid-cols-3">
                    <div className="min-w-0 rounded-2xl border border-black/10 bg-[#D4E3E8] p-4 flex flex-col justify-between">
                        <div>
                            <p className="text-[9px] uppercase tracking-wider font-semibold text-black/60">Merchant ID</p>
                            <p className="mt-1 truncate font-mono text-sm font-bold text-[#082824]">{userSettings?.merchantId || "—"}</p>
                            <p className="mt-2 text-[10px] leading-relaxed text-black/55">Permanent internal account identity. Do not share it with customers.</p>
                        </div>
                        {userSettings?.merchantId && (
                            <button type="button" onClick={() => handleCopy(userSettings.merchantId, "Merchant ID")} className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#082824] hover:opacity-70">
                                {copiedText === "Merchant ID" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiedText === "Merchant ID" ? "Copied" : "Copy"}
                            </button>
                        )}
                    </div>
                    <div className="min-w-0 rounded-2xl border border-black/10 bg-white p-4 flex flex-col justify-between">
                        <div>
                            <p className="text-[9px] uppercase tracking-wider font-semibold text-black/60">Commit name</p>
                            <p className="mt-1 truncate font-mono text-sm font-bold text-[#082824]">{userSettings?.commitSlug || "—"}</p>
                            <p className="mt-2 text-[10px] leading-relaxed text-black/55">Permanent public name used in your Vault Commit link.</p>
                        </div>
                        {userSettings?.commitSlug && (
                            <div className="mt-3 flex items-center gap-3">
                                <button type="button" onClick={() => handleCopy(userSettings.commitSlug, "Commit name")} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#082824] hover:opacity-70">
                                    {copiedText === "Commit name" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiedText === "Commit name" ? "Copied" : "Copy"}
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="min-w-0 rounded-2xl border border-black/10 bg-white p-4 flex flex-col justify-between">
                        <div>
                            <p className="text-[9px] uppercase tracking-wider font-semibold text-black/60">Display name</p>
                            <p className="mt-1 truncate text-sm font-bold text-[#082824]">{userSettings?.displayName || "Not set"}</p>
                            <p className="mt-2 text-[10px] leading-relaxed text-black/55">Customer-facing business name shown on checkout and receipts.</p>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setShowCheckoutPreview(true)}
                                className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#2775CA] hover:underline"
                            >
                                <Eye className="h-3 w-3" />
                                <span>Preview checkout & subscriptions</span>
                            </button>
                            <span className="text-black/25 text-xs">·</span>
                            <a href="mailto:support@subscriptonarc.com" className="inline-flex text-[10px] font-semibold text-[#6f9bc4] underline underline-offset-2 hover:text-[#082824]">Request correction</a>
                        </div>
                    </div>
                </div>
            </div>
        );

        const renderBackHeader = (title: string, subtitle?: string) => (
            <div className="flex flex-col gap-1 mb-6">
                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setMerchantSubView("menu")}
                        className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-[#082824] hover:bg-black/5 transition shadow-sm"
                    >
                        <ChevronLeft className="h-4 w-4" /> Back to Settings
                    </button>
                    <h2 className="text-lg font-bold text-[#082824] uppercase tracking-wider">{title}</h2>
                </div>
                {subtitle && <p className="text-xs sm:text-sm text-black/60 mt-1 ml-1">{subtitle}</p>}
            </div>
        );

        return (
            <div className="w-full max-w-5xl space-y-8 font-sans text-black">
                {/* 1. MAIN SETTINGS MENU HUB */}
                {merchantSubView === "menu" && (
                    <div className="space-y-6">
                        <div className="flex items-start gap-3">
                            <span className="mt-0.5 rounded-xl bg-[#082824]/10 p-2 text-[#082824]" aria-hidden="true">
                                <Settings className="h-5 w-5" />
                            </span>
                            <div>
                                <h1 className="text-xl font-bold text-[#082824] sm:text-2xl">Merchant Settings</h1>
                                <a href="/dashboard/transaction-pin" className="mt-2 inline-block text-sm font-bold text-[#2775CA]">Manage transaction PIN</a>
                                <p className="text-sm sm:text-base text-black/70 mt-1">Manage your business profile, merchant identity, payments and payouts, webhooks, advanced controls, and account safety.</p>
                            </div>
                        </div>

                        {renderBusinessIdentityCard()}

                        {/* Settings Menu Options List */}
                        <div className="border border-black/10 bg-[#FFFFF0] rounded-[34px] p-4 space-y-2 shadow-sm">
                            {isAdmin && (
                                <a
                                    href={getAdminUrl("/admin")}
                                    className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                                >
                                    <div className="flex items-center gap-3.5">
                                        <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-600">
                                            <Shield className="h-5 w-5" />
                                        </div>
                                        <div>
                                            <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Admin Console</span>
                                            <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Platform controls, analytics and moderation</span>
                                        </div>
                                    </div>
                                    <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                                </a>
                            )}

                            {/* Profile & Branding */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("profile")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <User className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Profile &amp; Branding</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Logo, display name, commit name, merchant ID, payout destination, and cancellation feedback</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Appearance & Theme */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("appearance")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <ThemePicker className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Appearance &amp; Theme</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Switch between Light, Dark, and System mode</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* KYC Verification & Plan */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("kyc")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <KycVerificationPendingIcon className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">KYC Verification &amp; Tier</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Business trust badge and verification status</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Failed-Renewal Policy (Dunning) */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("dunning")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <ArrowRightLeft className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Failed-Renewal Policy</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Configure automated retry attempts (dunning)</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Transactions & Receipt History */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("transactions")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <TransactionLogs className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Transaction Logs</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Filter and search payment receipt records</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Notifications & Alerts */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("notifications")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <Bell className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Notifications &amp; Alerts</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Push, email, and payout alert preferences</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Security & Backup */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("security")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <Lock className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Security &amp; Wallet Recovery</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">MPC custody and multi-sig controls</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Advanced Settings stays inside Merchant Settings. The internal view
                                reuses the existing controls instead of maintaining a second copy. */}
                            <button
                                type="button"
                                onClick={openMerchantAdvancedSettings}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <Settings className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Advanced Settings</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Payout routing, Arc confidentiality, governed access, and keeper operations</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>

                            {/* Help & Support */}
                            <button
                                type="button"
                                onClick={() => setMerchantSubView("support")}
                                className="w-full text-left p-4 hover:bg-black/[0.03] rounded-2xl flex items-center justify-between transition-all group"
                            >
                                <div className="flex items-center gap-3.5">
                                    <div className="p-3 rounded-2xl bg-black/5 text-[#082824] group-hover:bg-[#082824] group-hover:text-white transition-all">
                                        <HelpCircle className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <span className="block text-sm sm:text-base font-bold text-[#082824] tracking-wide">Help &amp; Support</span>
                                        <span className="block text-xs sm:text-sm text-black/60 mt-0.5">Integration docs, contact team, compliance</span>
                                    </div>
                                </div>
                                <ChevronRight className="h-5 w-5 text-black/30 group-hover:text-black/70 group-hover:translate-x-0.5 transition-all" />
                            </button>
                        </div>
                    </div>
                )}

                {/* 2. APPEARANCE & THEME SUBVIEW */}
                {merchantSubView === "appearance" && (
                    <div className="space-y-6">
                        {renderBackHeader("Appearance & Theme", "Customize how your merchant portal looks.")}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 space-y-6 shadow-sm">
                            <div>
                                <h3 className="text-base font-bold text-[#082824]">Dashboard Theme</h3>
                                <p className="text-xs text-black/60 mt-1">
                                    Choose your preferred color theme for the SubScript merchant dashboard.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 @[720px]/merchant:grid-cols-3 gap-3.5">
                                {[
                                    {
                                        id: "light" as const,
                                        title: "Light Mode",
                                        previewBg: "bg-[#FFFFF0] border-black/20 text-[#082824]",
                                        badge: "bg-[#D4E3E8] text-[#082824]",
                                    },
                                    {
                                        id: "dark" as const,
                                        title: "Dark Mode",
                                        previewBg: "bg-[#082824] border-white/20 text-white",
                                        badge: "bg-[#8AB4DB] text-[#082824]",
                                    },
                                    {
                                        id: "system" as const,
                                        title: "System Default",
                                        previewBg: "bg-slate-100 border-slate-300 text-slate-900",
                                        badge: "bg-slate-200 text-slate-800",
                                    },
                                ].map((t) => {
                                    const isSelected = theme === t.id;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setTheme(t.id)}
                                            className={`flex flex-col justify-between p-4 rounded-2xl border text-left transition-all relative ${
                                                isSelected
                                                    ? "border-[#082824] ring-2 ring-[#082824]/20 shadow-md bg-black/[0.02]"
                                                    : "border-black/10 hover:border-black/25 bg-white"
                                            }`}
                                        >
                                            <div className="space-y-2">
                                                <div data-theme-preview="true" className={`h-16 w-full rounded-xl border p-2.5 flex flex-col justify-between ${t.previewBg}`}>
                                                    <div className="flex items-center justify-between">
                                                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${t.badge}`}>
                                                            {t.title}
                                                        </span>
                                                        {isSelected && <Check className="h-4 w-4 text-emerald-600" />}
                                                    </div>
                                                    <div className="h-2 w-16 rounded-full bg-current opacity-30" />
                                                </div>
                                                <div className="pt-1">
                                                    <p className="font-bold text-xs text-black">{t.title}</p>
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}

                {/* 3. PROFILE & BRANDING SUBVIEW */}
                {merchantSubView === "profile" && (
                    <div className="space-y-6">
                        {renderBackHeader("Profile & Branding", "Manage your merchant logo, identity, and cancellation feedback question.")}

                        {renderBusinessIdentityCard()}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                            <div className="flex flex-col @[640px]/merchant:flex-row items-start @[640px]/merchant:items-center gap-6 pb-6 border-b border-black/10">
                                <div className="relative group shrink-0">
                                    <div className="w-20 h-20 rounded-full border border-black/15 overflow-hidden bg-[#D4E3E8] flex items-center justify-center text-[#082824] relative">
                                        {userSettings?.profilePic ? (
                                            <img src={userSettings?.profilePic} alt="Merchant Avatar" className="w-full h-full object-cover" />
                                        ) : (
                                            <User className="w-8 h-8 text-[#082824]" />
                                        )}
                                        {uploadingPic && (
                                            <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                                                <Loader2 className="w-5 h-5 animate-spin text-[#082824]" />
                                            </div>
                                        )}
                                    </div>
                                    <label className="absolute -bottom-1 -right-1 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] p-1.5 rounded-full cursor-pointer shadow-sm hover:scale-105 active:scale-95 transition-all">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                                        <input type="file" accept="image/*" onChange={handleProfilePicUpload} disabled={uploadingPic} className="hidden" />
                                    </label>
                                </div>

                                <div className="min-w-0 flex-1 space-y-1">
                                    <h3 className="text-sm font-semibold text-black">Merchant Profile Photo</h3>
                                    <p className="text-[10px] text-black/60 leading-relaxed font-sans max-w-sm">
                                        Upload a brand logo or profile picture. JPG/PNG, maximum 2MB size limit.
                                    </p>
                                    {uploadError && <p className="text-[10px] text-red-500 mt-1 font-sans">{uploadError}</p>}
                                </div>
                            </div>

                            {/* Payout Destination */}
                            <div className="space-y-4 pt-2">
                                <h3 className="text-xs font-semibold text-black flex items-center gap-2">
                                    <Wallet className="w-4 h-4 text-[#082824]" /> Payout Destination Address
                                </h3>
                                <div className="flex gap-2">
                                    <input
                                        id="payout-destination-input"
                                        type="text"
                                        aria-label="Payout destination address"
                                        value={payoutDestinationDraft}
                                        placeholder="0x..."
                                        onChange={(e) => { setPayoutDestinationDraft(e.target.value); setPayoutDestinationError(null); }}
                                        className="min-w-0 flex-1 bg-white border border-black/15 rounded-xl px-4 py-2.5 text-black text-xs focus:outline-none focus:border-[#8AB4DB] font-mono"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleUpdatePayoutDestination(payoutDestinationDraft)}
                                        disabled={savingSettingsField === "payoutDestination" || payoutDestinationDraft.trim() === (userSettings?.payoutDestination || "")}
                                        className="rounded-full bg-[#8AB4DB] hover:bg-[#7aa7d0] px-5 py-2.5 text-xs font-semibold text-[#082824] disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        {savingSettingsField === "payoutDestination" ? "Saving…" : "Save Destination"}
                                    </button>
                                </div>
                                {payoutDestinationError && <p className="text-[10px] text-red-500" role="alert">{payoutDestinationError}</p>}
                            </div>

                            {/* Cancellation Feedback Question */}
                            <div className="space-y-3 pt-4 border-t border-black/10">
                                <h3 className="text-xs font-semibold text-black flex items-center gap-2">
                                    <MessageSquare className="w-4 h-4 text-[#082824]" /> Cancellation Feedback Question
                                </h3>
                                <p className="text-[11px] text-black/60">
                                    Ask cancelling customers your own question to understand why they left. Leave blank to use the default message.
                                </p>
                                <textarea
                                    value={churnQuestionDraft}
                                    onChange={(e) => setChurnQuestionDraft(e.target.value)}
                                    maxLength={280}
                                    rows={3}
                                    placeholder="e.g. What could we have done to keep you subscribed?"
                                    className="w-full resize-none rounded-2xl border border-black/15 bg-white px-4 py-3 text-xs text-black placeholder:text-black/30 focus:border-[#8AB4DB] focus:outline-none"
                                />
                                <div className="flex items-center justify-between">
                                    <span className="text-[9px] text-black/40">{churnQuestionDraft.length}/280</span>
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateChurnSurveyQuestion(churnQuestionDraft)}
                                        disabled={savingSettingsField === "churnSurveyQuestion" || (churnQuestionDraft.trim() === (userSettings?.churnSurveyQuestion || ""))}
                                        className="px-5 py-2 text-xs font-semibold rounded-full bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                                    >
                                        {savingSettingsField === "churnSurveyQuestion" ? "Saving..." : "Save Question"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* 5. KYC & PLAN SUBVIEW */}
                {merchantSubView === "kyc" && (
                    <div className="space-y-6">
                        {renderBackHeader("KYC Verification & Tier", "Identity verification and platform trust badges.")}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                            <div className="p-4 rounded-2xl border border-[#2775CA]/25 bg-[#2775CA]/5 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-black">KYC Access Tier</h4>
                                    <span className="rounded bg-[#2775CA]/10 px-2 py-1 text-[9px] font-bold text-[#2775CA]">
                                        Tier {merchantTier}
                                    </span>
                                </div>
                                <ul className="space-y-1 text-[10px] text-black/70 leading-relaxed font-sans">
                                    {merchantTier >= 1 ? (
                                        <>
                                            <li className="flex items-center gap-1 text-emerald-700">✓ Tier 1 transaction access is active</li>
                                            <li className="flex items-center gap-1 text-emerald-700">✓ Email-backed or embedded MPC wallet verified</li>
                                            <li className="flex items-center gap-1 text-emerald-700">
                                                {merchantTier >= 2 ? "✓ Tier 2 enhanced identity verification complete" : "• Complete enhanced identity verification for Tier 2"}
                                            </li>
                                        </>
                                    ) : (
                                        <>
                                            <li className="flex items-center gap-1 text-amber-700">• Tier 0 accounts cannot make transactions</li>
                                            <li className="flex items-center gap-1 text-amber-700">• Link and verify an email to activate Tier 1</li>
                                        </>
                                    )}
                                </ul>
                            </div>
                            {/* Identity Verification (KYC/KYB) */}
                            <KycVerificationPanel />
                        </div>
                    </div>
                )}

                {/* 6. DUNNING / FAILED-RENEWAL POLICY SUBVIEW */}
                {merchantSubView === "dunning" && (
                    <div className="space-y-6">
                        {renderBackHeader("Failed-Renewal Policy", "Manage automatic keeper retries and customer grace periods.")}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4 shadow-sm">
                            <div>
                                <h2 className="text-sm font-semibold text-black mb-2 flex items-center gap-2">
                                    <ArrowRightLeft className="w-4 h-4 text-[#082824]" />
                                    Keeper Retry Settings (Dunning)
                                </h2>
                                <p className="text-[11px] text-black/60 font-sans">
                                    When a customer&apos;s renewal fails (insufficient balance), the keeper retries roughly
                                    once a day. Choose how many attempts to make before the subscription is stopped and the
                                    customer is notified. More attempts ≈ more days of grace.
                                </p>
                            </div>
                            <div className="flex flex-col @[640px]/merchant:flex-row gap-3 @[640px]/merchant:items-center font-sans">
                                <input
                                    type="number"
                                    min="1"
                                    max="10"
                                    step="1"
                                    value={dunningMaxFailures}
                                    onChange={(e) => setDunningMaxFailures(e.target.value)}
                                    className="w-full sm:w-32 bg-white border border-black/15 rounded-xl px-4 py-3 text-black text-xs focus:outline-none focus:border-[#8AB4DB] transition-colors"
                                />
                                <button
                                    type="button"
                                    onClick={handleSaveDunning}
                                    disabled={dunningSaving}
                                    className="w-full sm:w-auto shrink-0 px-6 py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] disabled:opacity-50 text-[#082824] text-xs font-semibold rounded-full transition-all flex items-center justify-center gap-2"
                                >
                                    {dunningSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                                    Save Policy
                                </button>
                                {dunningMessage && (
                                    <span className="text-[10px] text-black/60">{dunningMessage}</span>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* 7. TRANSACTIONS & RECEIPTS SUBVIEW */}
                {merchantSubView === "transactions" && (
                    <div className="space-y-6">
                        {renderBackHeader("Transaction Logs", "Search, filter, and review settlement receipt logs.")}

                        {(() => {
                            const filteredSettingsTx = settingsTransactions.filter((tx) => {
                                if (settingsTxSearch.trim()) {
                                    const q = settingsTxSearch.trim().toLowerCase();
                                    const matchId = (tx.receiptId || "").toLowerCase().includes(q);
                                    const matchHash = (tx.txHash || "").toLowerCase().includes(q);
                                    const matchMemo = (tx.memoNote || "").toLowerCase().includes(q);
                                    /* Counterparty name and payer address are intentionally not
                                       searchable here. The table never displays them, and matching
                                       on them would let a merchant confirm whether a specific
                                       address or alias had paid them. */
                                    if (!matchId && !matchHash && !matchMemo) {
                                        return false;
                                    }
                                }

                                if (settingsTxCategory !== "all") {
                                    const memo = (tx.memoNote || "").toLowerCase();
                                    const isSub = memo.includes("sub") || memo.includes("plan") || memo.includes("recurring") || !!tx.paymentLinkId;
                                    const isTransfer = memo.includes("transfer") || memo.includes("peer");
                                    const isWithdrawal = memo.includes("withdraw") || memo.includes("balance to wallet");
                                    const isOneTime = !isSub && !isTransfer && !isWithdrawal;

                                    if (settingsTxCategory === "subscriptions") {
                                        if (!isSub) return false;
                                    } else if (settingsTxCategory === "one-time") {
                                        if (!isOneTime) return false;
                                    } else if (settingsTxCategory === "transfers") {
                                        if (!isTransfer) return false;
                                    } else if (settingsTxCategory === "withdrawals") {
                                        if (!isWithdrawal) return false;
                                    } else if (settingsTxCategory === "sent") {
                                        const isOutgoing = tx.payerAddress.toLowerCase() === address.toLowerCase();
                                        if (!isOutgoing) return false;
                                    } else if (settingsTxCategory === "received") {
                                        const isOutgoing = tx.payerAddress.toLowerCase() === address.toLowerCase();
                                        if (isOutgoing) return false;
                                    }
                                }

                                if (settingsTxStatus !== "all") {
                                    if (String(tx.status || "").toUpperCase() !== settingsTxStatus.toUpperCase()) {
                                        return false;
                                    }
                                }

                                if (settingsTxDatePreset !== "all" || settingsTxStartDate || settingsTxEndDate) {
                                    const txDate = new Date(tx.createdAt).getTime();
                                    const now = Date.now();

                                    if (settingsTxDatePreset === "today") {
                                        const todayStart = new Date();
                                        todayStart.setHours(0, 0, 0, 0);
                                        if (txDate < todayStart.getTime()) return false;
                                    } else if (settingsTxDatePreset === "7days") {
                                        if (txDate < now - 7 * 24 * 60 * 60 * 1000) return false;
                                    } else if (settingsTxDatePreset === "30days") {
                                        if (txDate < now - 30 * 24 * 60 * 60 * 1000) return false;
                                    } else if (settingsTxDatePreset === "custom") {
                                        if (settingsTxStartDate) {
                                            const startMs = new Date(settingsTxStartDate).getTime();
                                            if (!isNaN(startMs) && txDate < startMs) return false;
                                        }
                                        if (settingsTxEndDate) {
                                            const endMs = new Date(settingsTxEndDate).setHours(23, 59, 59, 999);
                                            if (!isNaN(endMs) && txDate > endMs) return false;
                                        }
                                    }
                                }

                                return true;
                            });

                            return (
                                <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                                    <div className="space-y-4">
                                        <div className="relative">
                                            <input
                                                type="text"
                                                value={settingsTxSearch}
                                                onChange={(e) => setSettingsTxSearch(e.target.value)}
                                                placeholder="Search by receipt ID, hash, or wallet address..."
                                                className="w-full bg-white border border-black/15 rounded-xl pl-9 pr-4 py-2.5 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                            />
                                            <Search className="w-4 h-4 text-black/40 absolute left-3 top-3" />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <select
                                                value={settingsTxCategory}
                                                onChange={(e) => setSettingsTxCategory(e.target.value)}
                                                className="bg-white border border-black/15 rounded-xl px-3 py-1.5 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                            >
                                                <option value="all">All Types</option>
                                                <option value="subscriptions">Subscriptions</option>
                                                <option value="one-time">One-Time</option>
                                                <option value="transfers">Transfers</option>
                                                <option value="withdrawals">Withdrawals</option>
                                            </select>

                                            <select
                                                value={settingsTxStatus}
                                                onChange={(e) => setSettingsTxStatus(e.target.value)}
                                                className="bg-white border border-black/15 rounded-xl px-3 py-1.5 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                            >
                                                <option value="all">All Statuses</option>
                                                <option value="COMPLETED">Completed</option>
                                                <option value="PENDING">Pending</option>
                                                <option value="FAILED">Failed</option>
                                            </select>

                                            <select
                                                value={settingsTxDatePreset}
                                                onChange={(e) => setSettingsTxDatePreset(e.target.value)}
                                                className="bg-white border border-black/15 rounded-xl px-3 py-1.5 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                            >
                                                <option value="all">All Time</option>
                                                <option value="today">Today</option>
                                                <option value="7days">Last 7 Days</option>
                                                <option value="30days">Last 30 Days</option>
                                                <option value="custom">Custom Date</option>
                                            </select>

                                            {(settingsTxCategory !== "all" || settingsTxStatus !== "all" || settingsTxDatePreset !== "all" || settingsTxSearch) && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSettingsTxSearch("");
                                                        setSettingsTxCategory("all");
                                                        setSettingsTxStatus("all");
                                                        setSettingsTxDatePreset("all");
                                                        setSettingsTxStartDate("");
                                                        setSettingsTxEndDate("");
                                                    }}
                                                    className="px-3 py-1.5 rounded-full bg-black/5 hover:bg-black/10 text-[11px] font-semibold text-black/80 transition-all"
                                                >
                                                    Reset Filters
                                                </button>
                                            )}
                                        </div>

                                        {settingsTxDatePreset === "custom" && (
                                            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-black/70">
                                                <div className="flex items-center gap-1.5">
                                                    <span>From:</span>
                                                    <input
                                                        type="date"
                                                        value={settingsTxStartDate}
                                                        onChange={(e) => setSettingsTxStartDate(e.target.value)}
                                                        className="bg-white border border-black/15 rounded-xl px-2.5 py-1 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                                    />
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <span>To:</span>
                                                    <input
                                                        type="date"
                                                        value={settingsTxEndDate}
                                                        onChange={(e) => setSettingsTxEndDate(e.target.value)}
                                                        className="bg-white border border-black/15 rounded-xl px-2.5 py-1 text-xs text-black focus:outline-none focus:border-[#8AB4DB]"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left font-sans text-xs">
                                            <thead>
                                                <tr className="border-b border-black/10 text-black/50 uppercase text-[9px] tracking-wider font-semibold">
                                                    <th className="pb-3">Receipt ID</th>
                                                    <th className="pb-3">Date &amp; Time</th>
                                                    <th className="pb-3">Type</th>
                                                    <th className="pb-3">Amount</th>
                                                    <th className="pb-3">Status</th>
                                                    <th className="pb-3 text-right">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {filteredSettingsTx.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={6} className="text-center py-6 text-black/40">
                                                            No transaction logs match your active filters.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    filteredSettingsTx.map((tx) => {
                                                        const isOutgoing = tx.payerAddress.toLowerCase() === address.toLowerCase();
                                                        return (
                                                            <tr key={tx.receiptId} className="border-b border-black/10 hover:bg-black/[0.01] transition-all">
                                                                <td className="py-4 font-mono font-semibold text-black/80">{tx.receiptId.slice(0, 8)}...</td>
                                                                <td className="py-4 text-black/60">{new Date(tx.createdAt).toLocaleString()}</td>
                                                                <td className="py-4">
                                                                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase tracking-wider ${isOutgoing ? "bg-red-500/10 text-red-700" : "bg-emerald-500/10 text-emerald-700"}`}>
                                                                        {isOutgoing ? "Debit" : "Credit"}
                                                                    </span>
                                                                </td>
                                                                <td className="py-4 font-mono font-bold text-[#082824]">
                                                                    ${(Number(tx.amountUsdc) / 1_000_000).toFixed(2)}
                                                                </td>
                                                                <td className="py-4">
                                                                    <FinancialStatusBadge status={tx.status} />
                                                                </td>
                                                                <td className="py-4 text-right">
                                                                    <div className="inline-flex items-center gap-3">
                                                                        <a
                                                                            href={`/receipt/${tx.receiptId}?invite=1`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="text-black/60 hover:text-[#082824] hover:underline inline-flex items-center gap-1"
                                                                            title="Grant another address permission to view this private receipt"
                                                                        >
                                                                            Grant access
                                                                        </a>
                                                                        <a
                                                                            href={`${activeArcChain.blockExplorers.default.url}/tx/${tx.txHash}`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="text-[#082824] hover:underline inline-flex items-center gap-1 font-semibold"
                                                                        >
                                                                            Tx <ExternalLink className="w-3 h-3" />
                                                                        </a>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                )}

                {/* 8. NOTIFICATIONS & ALERTS SUBVIEW */}
                {merchantSubView === "notifications" && (
                    <div className="space-y-6">
                        {renderBackHeader("Notifications & Alerts", "Configure delivery channels and webhook preferences.")}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                            <div className="space-y-4 font-sans text-xs">
                                <div className="flex items-center justify-between opacity-50 select-none cursor-not-allowed">
                                    <div className="space-y-0.5">
                                        <p className="text-black font-semibold flex items-center gap-1.5">Push Notifications <span className="text-[8px] bg-black/5 text-black/60 px-1.5 py-0.5 rounded font-bold uppercase">Soon</span></p>
                                        <p className="text-[10px] text-black/50">Merchant inbox alerts are not live yet</p>
                                    </div>
                                    <button
                                        onClick={() => {}}
                                        disabled={true}
                                        className="relative inline-flex h-6 w-11 shrink-0 cursor-not-allowed rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out bg-black/10 opacity-50"
                                    >
                                        <span className="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black/30 shadow translate-x-0" />
                                    </button>
                                </div>

                                <div className="flex items-center justify-between opacity-50 select-none cursor-not-allowed">
                                    <div className="space-y-0.5">
                                        <p className="text-black font-semibold flex items-center gap-1.5">Email Alerts <span className="text-[8px] bg-black/5 text-black/60 px-1.5 py-0.5 rounded font-bold uppercase">Soon</span></p>
                                        <p className="text-[10px] text-black/50">Get payout summaries by email</p>
                                    </div>
                                    <button
                                        onClick={() => {}}
                                        disabled={true}
                                        className="relative inline-flex h-6 w-11 shrink-0 cursor-not-allowed rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out bg-black/10 opacity-50"
                                    >
                                        <span className="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black/30 shadow translate-x-0" />
                                    </button>
                                </div>

                                <div className="flex items-center justify-between opacity-50 select-none cursor-not-allowed">
                                    <div className="space-y-0.5">
                                        <p className="text-black font-semibold flex items-center gap-1.5">Payout Alerts <span className="text-[8px] bg-black/5 text-black/60 px-1.5 py-0.5 rounded font-bold uppercase">Soon</span></p>
                                        <p className="text-[10px] text-black/50">You&apos;ll get payout alerts in your inbox once payments start coming in</p>
                                    </div>
                                    <button
                                        onClick={() => {}}
                                        disabled={true}
                                        className="relative inline-flex h-6 w-11 shrink-0 cursor-not-allowed rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out bg-black/10 opacity-50"
                                    >
                                        <span className="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black/30 shadow translate-x-0" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* 9. SECURITY & BACKUP SUBVIEW */}
                {merchantSubView === "security" && (
                    <div className="space-y-6">
                        {renderBackHeader("Security & Wallet Recovery", "MPC custody and multi-sig authorization.")}

                        <div className="space-y-6">
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black shadow-sm">
                                <div className="flex flex-col gap-3 @[640px]/merchant:flex-row @[640px]/merchant:items-start @[640px]/merchant:justify-between">
                                    <div>
                                        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-black">
                                            <Lock className="h-4 w-4 text-[#082824]" />
                                            MPC Security
                                        </h2>
                                        <p className="max-w-xl font-sans text-[11px] leading-relaxed text-black/65">
                                            Embedded merchant wallets are secured with distributed MPC custody. Raw private keys are
                                            never viewable, copyable, downloadable, or extractable from SubScript. External wallets
                                            remain self-custodied by their owners.
                                        </p>
                                    </div>
                                    <span className="self-start rounded-full border border-emerald-700/20 bg-emerald-100 px-3 py-1 text-[9px] font-semibold text-emerald-900">
                                        Non-extractable
                                    </span>
                                </div>
                            </div>

                            {/* Security Toggles */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4 shadow-sm">
                                <div>
                                    <h2 className="text-sm font-semibold text-black mb-2 flex items-center gap-2">
                                        <Lock className="w-4 h-4 text-[#082824]" />
                                        Advanced Security
                                    </h2>
                                    <p className="text-[11px] text-black/60 font-sans">
                                        Configure multi-sig and secondary confirmation controls.
                                    </p>
                                </div>

                                <div className="space-y-4 font-sans text-xs">
                                    <div className="flex items-center justify-between opacity-50 select-none cursor-not-allowed">
                                        <div className="space-y-0.5">
                                            <p className="text-black font-semibold flex items-center gap-1.5">Multi-Sig Payout Verification <span className="text-[8px] bg-black/5 text-black/60 px-1.5 py-0.5 rounded font-bold uppercase">Soon</span></p>
                                            <p className="text-[10px] text-black/50">Require secondary signature verification for payouts</p>
                                        </div>
                                        <button
                                            onClick={() => {}}
                                            disabled={true}
                                            className="relative inline-flex h-6 w-11 shrink-0 cursor-not-allowed rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out bg-black/10 opacity-50"
                                        >
                                            <span className="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black/30 shadow translate-x-0" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* 10. HELP & SUPPORT SUBVIEW */}
                {merchantSubView === "support" && (
                    <div className="space-y-6">
                        {renderBackHeader("Help & Support", "Get help with integrations, smart contracts, and billing.")}

                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                            <div>
                                <h2 className="text-sm font-semibold text-black mb-2 flex items-center gap-2">
                                    <HelpCircle className="w-4 h-4 text-[#082824]" />
                                    SubScript Merchant Support
                                </h2>
                                <p className="text-[11px] text-black/60 font-sans">
                                    Integration help, activation issues, billing questions, or security disclosures. Real
                                    humans read every message.
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 @[1080px]/merchant:grid-cols-4 font-sans text-xs">
                                <button
                                    type="button"
                                    onClick={() => setSupportChatOpen(true)}
                                    className="flex flex-col justify-between rounded-2xl border border-[#082824] bg-[#082824] px-4 py-3 text-left transition hover:bg-[#0c3933] shadow-sm text-white group"
                                >
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-emerald-300">Live Support</span>
                                    <span className="mt-1 block font-bold text-xs text-white">Start Support Chat &rarr;</span>
                                </button>
                                <a
                                    href="mailto:support@subscriptonarc.com"
                                    className="rounded-2xl border border-black/10 bg-[#D4E3E8]/40 px-4 py-3 transition hover:bg-[#D4E3E8]"
                                >
                                    <span className="block text-[9px] font-semibold uppercase tracking-wider text-black/50">General support</span>
                                    <span className="mt-1 block break-all font-mono text-[10px] font-bold text-[#082824]">support@subscriptonarc.com</span>
                                </a>
                                <a
                                    href="mailto:compliance@subscriptonarc.com"
                                    className="rounded-2xl border border-black/10 bg-[#D4E3E8]/40 px-4 py-3 transition hover:bg-[#D4E3E8]"
                                >
                                    <span className="block text-[9px] font-semibold uppercase tracking-wider text-black/50">Billing &amp; Compliance</span>
                                    <span className="mt-1 block break-all font-mono text-[10px] font-bold text-[#082824]">compliance@subscriptonarc.com</span>
                                </a>
                                <a
                                    href="/support"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-center rounded-2xl border border-black/10 bg-white px-4 py-3 text-center text-[11px] font-semibold text-black transition hover:bg-black/5"
                                >
                                    Open Help Center
                                </a>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const renderView = () => {
        if (isConnected && address && !sessionWallet && !embeddedWallet) {
            return (
                <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-center max-w-md mx-auto space-y-6 py-12 shadow-xl text-black font-sans mt-12">
                    <Shield className="w-10 h-10 mx-auto text-[#082824]" />
                    <h2 className="text-lg font-semibold text-black">Verify Wallet Ownership</h2>
                    <p className="text-xs text-black/60 leading-relaxed max-w-xs mx-auto">
                        To protect your account configurations, stats, and settings, please sign a secure message using your connected wallet.
                    </p>
                    <button
                        onClick={handleBackendLogin}
                        disabled={isLoggingIn}
                        className="w-full py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                    >
                        {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin text-[#082824]" /> : <Shield className="w-4 h-4" />}
                        Authenticate Developer Portal
                    </button>
                </div>
            );
        }

        // Developer tools use the same Tier 1 KYC boundary as every other merchant transaction surface.



        const renderCommitTab = () => {
            return (
                <div className="space-y-8 font-sans">
                    {/* Vault Config Form and Claim Settlement */}
                    <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                        <div className="flex flex-col gap-3 @[640px]/merchant:flex-row @[640px]/merchant:items-start @[640px]/merchant:justify-between">
                            <div>
                                <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2 flex items-center gap-2.5">
                                    <ShieldCheck className="w-5 h-5 text-[#082824]" />
                                    Customer Deposits
                                </h2>
                                <p className="text-sm sm:text-base text-black/70 font-sans leading-relaxed">
                                    Manage customer deposits, withdraw earnings, and check balances.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    fetchVaultOps();
                                    fetchVaults();
                                }}
                                disabled={isVaultOpsLoading || isVaultsLoading}
                                className="rounded-full border border-black/10 bg-black/5 hover:bg-black/10 px-5 py-2.5 text-xs sm:text-sm font-bold text-[#082824] transition-all flex items-center gap-2 shadow-sm disabled:opacity-50"
                            >
                                <RefreshCw className={`w-4 h-4 ${(isVaultOpsLoading || isVaultsLoading) ? "animate-spin" : ""}`} />
                                Refresh
                            </button>
                        </div>

                        <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-2 gap-6">
                            {/* Claim Settled Funds card */}
                            <div className="rounded-[28px] border border-black/10 bg-[#D4E3E8] p-6 flex flex-col justify-between gap-4">
                                <div>
                                    <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#082824]/70">Ready to Withdraw</p>
                                    <p className="text-3xl sm:text-4xl font-black text-[#082824] mt-2">${formatUsdcMicros(claimableAmount)}</p>
                                    <p className="text-xs text-[#082824]/70 mt-1">
                                        Earnings become available to withdraw after each billing cycle completes.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleClaimVaultFunds}
                                    disabled={isClaimingVault || isVaultOpsLoading || microsToNumber(claimableAmount) <= 0}
                                    className="w-full py-3.5 bg-[#000000] hover:bg-black/85 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm"
                                >
                                    {isClaimingVault ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4 text-white" />}
                                    Withdraw Earnings
                                </button>
                            </div>

                            {/* Usage Test Key */}
                            <div className="rounded-[28px] border border-black/10 bg-white p-6 space-y-4">
                                <div>
                                    <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#082824]">API Key for Testing</p>
                                    <p className="text-xs text-black/60 mt-1">
                                        Paste your secret API key here to test sending usage charges.
                                    </p>
                                </div>
                                <label className="block space-y-1.5">
                                    <span className="text-xs sm:text-sm font-bold text-[#082824]">Secret key</span>
                                    <input
                                        type="password"
                                        value={usageSecretKey}
                                        onChange={(e) => setUsageSecretKey(e.target.value)}
                                        autoComplete="off"
                                        className="w-full bg-[#FFFFF0] border border-black/15 rounded-2xl px-4 py-3 text-black focus:outline-none focus:border-[#8AB4DB] transition text-sm sm:text-base font-mono"
                                        placeholder="sk_test_..."
                                    />
                                </label>
                                <p className="text-xs text-black/50">
                                    Keys are only shown once when created. This test field is not saved to the server.
                                </p>
                            </div>
                        </div>

                        {vaultOpsStatus && (
                            <p className={`text-xs sm:text-sm font-bold tracking-wide ${
                                vaultOpsStatus.type === "success" ? "text-emerald-700" : "text-red-600"
                            }`}>
                                {vaultOpsStatus.text}
                            </p>
                        )}
                    </div>

                    {/* Customer Vaults list */}
                    <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-6 shadow-sm">
                        <div>
                            <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2">Active Customer Deposits</h2>
                            <p className="text-sm sm:text-base text-black/70 font-sans leading-relaxed">
                                Live view of customer deposits and current usage. Rows are identified by
                                reference, or by the email a customer gave you at checkout — their wallet
                                stays private.
                            </p>
                        </div>

                        {isVaultsLoading ? (
                            <div role="status" aria-label="Loading customer escrows" className="space-y-3 animate-pulse motion-reduce:animate-none">
                                <span className="sr-only">Loading customer escrows…</span>
                                {Array.from({ length: 2 }).map((_, i) => (
                                    <div key={i} className="rounded-2xl border border-black/10 bg-black/5 p-5 space-y-3">
                                        <div className="flex justify-between items-center">
                                            <div className="h-5 w-36 rounded bg-black/15" />
                                            <div className="h-5 w-16 rounded bg-black/10" />
                                        </div>
                                        <div className="h-2.5 w-full rounded-full bg-black/10" />
                                        <div className="flex justify-between">
                                            <div className="h-4 w-20 rounded bg-black/10" />
                                            <div className="h-4 w-24 rounded bg-black/15" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : vaultsError ? (
                            <div className="flex h-28 flex-col items-center justify-center rounded-2xl border border-dashed border-red-500/20 bg-red-500/[0.03] text-center p-4">
                                <p className="text-sm font-bold text-red-600">{vaultsError}</p>
                            </div>
                        ) : vaults.length === 0 ? (
                            <div className="flex h-28 flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 bg-black/[0.02] text-center p-4">
                                <p className="text-sm text-black/60">No customer deposits yet. When customers deposit funds, they&apos;ll appear here.</p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 gap-4">
                                    {vaults.map((vault) => (
                                        <LocalCustomerVaultRow
                                            key={vault.id}
                                            vault={vault}
                                            apiKey={usageSecretKey.trim() || selectedApiKey}
                                            onRefresh={fetchVaults}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            );
        };

        switch (activeTab) {
            case "offramp":
                return (
                    <div className="liquid-glass border border-white/5 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
                        <div className="space-y-2">
                            <h2 className="text-lg font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-2">
                                <ArrowRightLeft className={`w-5 h-5 ${primaryColorText}`} />
                                Fiat off-ramp
                            </h2>
                            <p className="text-xs text-white/50 font-sans leading-relaxed">
                                Bank settlement routing is not yet available. No bank account is connected and changing controls here will never move or allocate funds.
                            </p>
                        </div>
                        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] p-5 flex items-start gap-4">
                            <div className="p-2 rounded-xl flex-shrink-0 border bg-amber-400/10 border-amber-400/20 text-amber-300">
                                <AlertTriangle className="w-5 h-5" />
                            </div>
                            <div className="space-y-1">
                                <p className="text-xs font-bold text-white uppercase tracking-wider">Coming soon</p>
                                <p className="text-[10px] text-white/50 leading-relaxed font-sans">
                                    When this launches, you will review the verified bank destination, conversion quote, fees, settlement timing, and allocation before explicitly confirming any change.
                                </p>
                            </div>
                        </div>
                    </div>
                );

            case "settings":
                return renderSettingsTab();
 
             case "payment-links":
                return (
                    <div className="space-y-6" {...paymentSubTabsSwipe}>
                        <div className="flex flex-wrap items-center gap-2 border-b border-black/10 pb-3">
                            <button
                                type="button"
                                onClick={() => setSubTab("subscriptions")}
                                className={`rounded-full px-4 py-2 text-xs font-bold transition-all ${
                                    subTab === "subscriptions"
                                        ? "bg-[#082824] text-white shadow-sm"
                                        : "bg-black/5 text-black/60 hover:bg-black/10"
                                }`}
                            >
                                Plans
                            </button>
                            <button
                                type="button"
                                onClick={() => setSubTab("one-time")}
                                className={`rounded-full px-4 py-2 text-xs font-bold transition-all ${
                                    subTab === "one-time"
                                        ? "bg-[#082824] text-white shadow-sm"
                                        : "bg-black/5 text-black/60 hover:bg-black/10"
                                }`}
                            >
                                One-Time Links
                            </button>
                            <button
                                type="button"
                                onClick={() => setSubTab("commit")}
                                className={`rounded-full px-4 py-2 text-xs font-bold transition-all ${
                                    subTab === "commit"
                                        ? "bg-[#082824] text-white shadow-sm"
                                        : "bg-black/5 text-black/60 hover:bg-black/10"
                                }`}
                            >
                                Vault
                            </button>
                        </div>
                        <motion.div
                            key={subTab}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18, ease: "easeOut" }}
                            className="w-full"
                        >
                            {subTab === "subscriptions" && renderPlansTab()}
                            {subTab === "one-time" && renderPaymentLinksTab()}
                            {subTab === "commit" && renderCommitTab()}
                        </motion.div>
                    </div>
                );

            case "plans":
                return renderPlansTab();

            case "payroll":
                return <PayrollContent embedded />;

            case "overview":
                return (
                    <MerchantOverview
                        walletBalance={walletBalance}
                        vaultBalance={vaultBalance}
                        projected30DaySettlement={projected30DaySettlement}
                        ledgers={ledgers}
                        balanceVisible={balanceVisible}
                        isRefreshingBalances={isRefreshingBalances}
                        isLoadingContract={isLoadingContract}
                        theme={resolvedTheme}
                        onToggleBalance={() => setBalanceVisible((visible) => !visible)}
                        onRefresh={handleManualRefreshBalances}
                        onSend={() => setIsSendWalletOpen(true)}
                        onReceive={() => setIsReceiveModalOpen(true)}
                        onWithdraw={() => setIsWithdrawOpen(true)}
                        onScanQr={() => setIsQrScannerOpen(true)}
                        onViewPlans={() => { setActiveTab("payment-links"); setSubTab("subscriptions"); }}
                    />
                );

            case "advanced": {
                if (isConnected && address && !sessionWallet && !embeddedWallet) {
                    return (
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-center max-w-md mx-auto space-y-6 py-12 shadow-sm text-black font-sans">
                            <Shield className="w-10 h-10 mx-auto text-[#082824]" />
                            <h2 className="text-lg font-semibold text-black">Verify Wallet Ownership</h2>
                            <p className="text-xs text-black/60 leading-relaxed max-w-xs mx-auto">
                                To manage advanced settings and security configurations, please sign a secure message using your connected wallet.
                            </p>
                            <button
                                onClick={handleBackendLogin}
                                disabled={isLoggingIn}
                                className="w-full py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                            >
                                {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin text-[#082824]" /> : <Shield className="w-4 h-4" />}
                                Authenticate Developer Portal
                            </button>
                        </div>
                    );
                }

                return (
                    <div className="space-y-8 text-black">
                        <button
                            type="button"
                            onClick={closeMerchantAdvancedSettings}
                            className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#FFFFF0] px-4 py-2 text-xs font-bold text-[#082824] shadow-sm transition hover:bg-black/5"
                        >
                            <ChevronLeft className="h-4 w-4" /> Back to Merchant Settings
                        </button>
                        {/* Advanced Settings Header Card */}
                        <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 shadow-sm">
                            <div className="flex items-start gap-4">
                                <div className="p-3 rounded-2xl bg-[#082824]/5 dark:bg-white/10 text-[#082824] dark:text-white border border-black/10 dark:border-white/10">
                                    <Settings className="w-8 h-8" />
                                </div>
                                <div className="flex-1">
                                    <div className="flex flex-wrap items-center gap-3 mb-1">
                                        <h2 className="text-xl font-bold text-[#082824] dark:text-white tracking-tight">
                                            Advanced Settings
                                        </h2>
                                        <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-500/30">
                                            Enabled
                                        </span>
                                    </div>
                                    <p className="text-xs text-black/60 dark:text-white/60 leading-relaxed font-sans">
                                        Manage cold-storage payout rerouting, Arc confidentiality &amp; governed view keys, and protocol keeper execution.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-6">
                            {/* Payout Rerouting Controls */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 shadow-sm space-y-6">
                                <h3 className="text-sm font-semibold text-black flex items-center gap-2">
                                    <ArrowRightLeft className="w-4 h-4 text-[#082824]" />
                                    Fund Rerouting
                                </h3>

                                {/* Current Destination */}
                                <div className="bg-[#D4E3E8]/40 border border-black/10 rounded-2xl p-5">
                                    <p className="text-[10px] text-black/50 uppercase font-bold tracking-widest mb-2">Current Payout Destination</p>
                                    {payoutDestination ? (
                                        <div className="flex items-center gap-3">
                                            <code className="text-sm font-mono text-[#082824] break-all font-semibold">{payoutDestination}</code>
                                            <button
                                                onClick={() => handleCopy(payoutDestination, "Payout Destination")}
                                                className="p-1.5 text-black/40 hover:text-black rounded-lg hover:bg-black/5 transition-all flex-shrink-0"
                                            >
                                                {copiedText === "Payout Destination" ? <Check className="w-3.5 h-3.5 text-[#082824]" /> : <Copy className="w-3.5 h-3.5" />}
                                            </button>
                                        </div>
                                    ) : (
                                        <p className="text-sm text-black/60">Default: funds route to your connected wallet ({address?.slice(0, 6)}...{address?.slice(-4)})</p>
                                    )}
                                </div>

                                {/* Set New Destination */}
                                <div>
                                    <label className="text-[10px] text-black/60 font-semibold uppercase tracking-widest block mb-2">
                                        New Destination Address
                                    </label>
                                    <div className="flex flex-col gap-3 @[640px]/merchant:flex-row">
                                        <input
                                            type="text"
                                            value={rerouteAddress}
                                            onChange={(e) => setRerouteAddress(e.target.value)}
                                            placeholder="0x... cold storage, multisig, or ledger address"
                                            className="min-w-0 w-full flex-1 bg-white border border-black/15 rounded-xl px-4 py-3 text-xs font-mono text-black focus:outline-none focus:border-[#8AB4DB] transition-colors placeholder:text-black/30"
                                        />
                                        <button
                                            onClick={handleReroute}
                                            disabled={isRerouting || !rerouteAddress}
                                            className="w-full sm:w-auto shrink-0 px-6 py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] font-semibold rounded-full text-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                        >
                                            {isRerouting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRightLeft className="w-3.5 h-3.5" />}
                                            Reroute
                                        </button>
                                    </div>
                                    {rerouteSuccess && (
                                        <p className="text-emerald-700 text-xs mt-3 font-semibold">Payout destination updated on-chain</p>
                                    )}
                                    {advancedError && (
                                        <p className="text-red-600 text-xs mt-3 font-mono break-all">{advancedError}</p>
                                    )}
                                </div>
                            </div>

                            {/* Arc Confidentiality & Governed Access settings card */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 shadow-sm space-y-6">
                                <h3 className="text-sm font-semibold text-black flex items-center gap-2">
                                    <Shield className="w-4 h-4 text-[#082824]" />
                                    Arc Confidentiality
                                </h3>

                                {/* Operational switch for Shielded Batch Payouts */}
                                <div className="flex items-start justify-between gap-3 bg-[#D4E3E8]/40 border border-black/10 rounded-2xl p-5">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <h4 className="text-xs font-semibold text-black">Confidential Batch Payouts — Preview</h4>
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                                Not available yet
                                            </span>
                                        </div>
                                        <p className="text-[10px] text-black/60 leading-normal max-w-md font-sans">
                                            SubScript is preparing privacy-enhanced batch payout tooling. Arc USDC transfers remain publicly visible on-chain.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <button
                                            type="button"
                                            disabled
                                            aria-disabled="true"
                                            className="w-11 h-6 rounded-full p-1 bg-black/20 cursor-not-allowed opacity-60"
                                        >
                                            <div className="w-4 h-4 rounded-full bg-white transition-all duration-300 transform translate-x-0" />
                                        </button>
                                    </div>
                                </div>

                                {/* Governed Access panel containing a generation button for the View Key */}
                                <div className="bg-[#D4E3E8]/40 border border-black/10 rounded-2xl p-5 space-y-4">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <h4 className="text-xs font-semibold text-black">Governed View Key</h4>
                                            {isViewKeyRegistered ? (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                    Active &amp; Registered
                                                </span>
                                            ) : (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300">
                                                    Ready to Register
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[10px] text-black/60 leading-normal font-sans">
                                            {isViewKeyRegistered
                                                ? "Your Governed View Key is registered on-chain via commit-reveal. Your batch payout history is indexed under this key."
                                                : "Generate and register a 32-byte Governed View Key. Commit-reveal prevents front-running and indexes your payout history on-chain."}
                                        </p>
                                    </div>

                                    <div className="flex flex-col @[640px]/merchant:flex-row gap-3">
                                        <div className="relative min-w-0 flex-1">
                                            <input
                                                type={showViewKey ? "text" : "password"}
                                                value={viewKey}
                                                onChange={(e) => {
                                                    setViewKey(e.target.value.trim());
                                                    setIsViewKeyRegistered(false);
                                                }}
                                                placeholder="Click 'Generate Key' or paste a 32-byte hex key (0x...)"
                                                className="w-full bg-white/70 border border-black/15 rounded-xl pl-4 pr-20 py-3 text-xs font-mono text-black focus:outline-none placeholder:text-black/40"
                                            />
                                            {viewKey && (
                                                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowViewKey(!showViewKey)}
                                                        className="p-1.5 text-black/40 hover:text-black/80 transition"
                                                        title={showViewKey ? "Hide Key" : "Show Key"}
                                                    >
                                                        {showViewKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handleCopyViewKey}
                                                        className="p-1.5 text-black/40 hover:text-black/80 transition"
                                                        title="Copy Key"
                                                    >
                                                        {copiedViewKey ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleGenerateViewKey}
                                                disabled={isSavingConfidentiality}
                                                className="px-5 py-3 border text-xs font-semibold rounded-full transition-all flex items-center gap-2 bg-white border-black/15 text-[#082824] hover:bg-black/5"
                                            >
                                                <Key className="w-3.5 h-3.5" />
                                                Generate Key
                                            </button>
                                        </div>
                                    </div>

                                    {viewKey && !isViewKeyRegistered && (
                                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                            <span className="text-[10px] text-amber-800 font-semibold flex items-center gap-1">
                                                <AlertTriangle className="w-3 h-3" /> Key generated but not registered on-chain
                                            </span>
                                            <button
                                                onClick={handleSaveConfidentiality}
                                                disabled={isSavingConfidentiality}
                                                className="px-5 py-2.5 font-semibold rounded-full text-xs transition-all flex items-center gap-2 bg-[#8AB4DB] text-[#082824] hover:bg-[#7aa7d0]"
                                            >
                                                {isSavingConfidentiality ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                                Register Key On-Chain
                                            </button>
                                        </div>
                                    )}

                                    {isViewKeyRegistered && (
                                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                            <span className="text-[10px] text-emerald-800 font-semibold flex items-center gap-1">
                                                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> View Key is active and registered
                                            </span>
                                            <button
                                                onClick={handleSaveConfidentiality}
                                                disabled={isSavingConfidentiality}
                                                className="px-4 py-2 font-semibold rounded-full text-xs transition-all flex items-center gap-2 bg-white border border-black/15 hover:bg-black/5 text-black"
                                            >
                                                {isSavingConfidentiality ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                                                Update Settings
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Manual Keeper Execution Control */}
                            <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 shadow-sm space-y-6">
                                <h3 className="text-sm font-semibold text-[#082824] dark:text-white flex items-center gap-2">
                                    <Activity className="w-4 h-4 text-[#082824] dark:text-emerald-400" />
                                    Keeper Force Execution
                                </h3>
                                <p className="text-xs text-black/60 dark:text-white/60 leading-relaxed font-sans">
                                    Force the SubScript protocol keepers to check and execute any due subscription payments for your wallet immediately on-chain, bypassing the standard scheduler loop.
                                </p>
                                <div className="flex flex-col @[640px]/merchant:flex-row items-stretch @[640px]/merchant:items-center justify-between gap-4 bg-[#D4E3E8]/40 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 rounded-2xl p-5">
                                    <div>
                                        <p className="text-[10px] text-black/50 dark:text-white/50 uppercase font-bold tracking-widest leading-none mb-1">Status</p>
                                        <p className="text-xs font-semibold text-black/80 dark:text-white/80">Schedule: Idle (60s cycles)</p>
                                    </div>
                                    <button
                                        onClick={handleTriggerKeeper}
                                        disabled={isTriggeringKeeper}
                                        className="px-6 py-3 bg-[#8AB4DB] text-[#082824] font-semibold rounded-full text-xs hover:bg-[#7aa7d0] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                    >
                                        {isTriggeringKeeper ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                                        Run Keepers
                                    </button>
                                </div>
                                {keeperStatus && (
                                    <p className="text-emerald-700 dark:text-emerald-400 text-xs font-semibold">{keeperStatus}</p>
                                )}
                                {keeperError && (
                                    <p className="text-red-600 dark:text-red-400 text-xs font-mono break-all">{keeperError}</p>
                                )}
                            </div>

                            {/* Advanced Features Overview */}
                            <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-2 gap-5">
                                {[
                                    { icon: ArrowRightLeft, title: "Fund Rerouting", desc: "Route subscription funds to cold storage, multisig, or custom wallets.", active: true },
                                    { icon: Activity, title: "Priority Execution", desc: "Keeper bots prioritize your subscription renewals in the execution queue.", active: true },
                                    { icon: Webhook, title: "Advanced Webhooks", desc: "Full webhook event stream with payload inspection and replay capability.", active: true },
                                    { icon: Key, title: "Full API Access", desc: "Publishable and secret API keys for backend SDK integration.", active: true },
                                ].map((feature, idx) => (
                                    <div key={idx} className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#D4E3E8]/40 dark:bg-white/[0.04] p-5 flex items-start gap-3">
                                        <div className="p-2 bg-[#082824]/5 dark:bg-white/10 border border-black/10 dark:border-white/10 text-[#082824] dark:text-white rounded-xl flex-shrink-0">
                                            <feature.icon className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <p className="text-xs font-semibold text-black dark:text-white mb-0.5">{feature.title}</p>
                                            <p className="text-[10px] text-black/60 dark:text-white/60 leading-relaxed font-sans">{feature.desc}</p>
                                        </div>
                                        <span className="ml-auto text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-500/30 flex-shrink-0">Active</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Quick Jump Developer Portal & Merchant Operations */}
                        <div className="grid grid-cols-1 @[860px]/merchant:grid-cols-3 gap-6 pt-4">
                            {/* Merchant KYC / Verification Status */}
                            <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-semibold text-[#082824] dark:text-white flex items-center gap-2">
                                        <Shield className="w-4 h-4 text-[#082824] dark:text-emerald-400" /> Business Verification
                                    </h4>
                                    {userSettings?.verified ? (
                                        <span className="px-2.5 py-1 text-[9px] font-bold rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-500/30">Verified</span>
                                    ) : (
                                        <span className="px-2.5 py-1 text-[9px] font-bold rounded-full bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 border border-amber-500/20 dark:border-amber-400/30">Unverified</span>
                                    )}
                                </div>
                                <p className="text-xs text-black/60 dark:text-white/60 leading-relaxed font-sans">
                                    {userSettings?.verified
                                        ? "Your merchant account is verified. Checkout links will display a verified trust badge to customers."
                                        : "Complete business verification to gain verified status and remove checkout warnings."}
                                </p>
                            </div>

                            {/* Developer Portal Quick Jump */}
                            <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 shadow-sm space-y-4">
                                <h4 className="text-xs font-semibold text-[#082824] dark:text-white flex items-center gap-2">
                                    <Terminal className="w-4 h-4 text-[#082824] dark:text-sky-400" /> Developer Quick-Jump
                                </h4>
                                <p className="text-xs text-black/60 dark:text-white/60 leading-relaxed font-sans">Access backend API keys, webhooks outbox, and SDK documentation.</p>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setActiveTab("apikeys")}
                                        className="flex-1 py-2.5 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] rounded-full text-xs font-semibold transition flex items-center justify-center gap-1.5"
                                    >
                                        <Key className="w-3.5 h-3.5" /> API Keys
                                    </button>
                                    <button
                                        onClick={() => setActiveTab("webhooks")}
                                        className="flex-1 py-2.5 bg-white dark:bg-white/10 border border-black/15 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/15 text-black dark:text-white rounded-full text-xs font-semibold transition flex items-center justify-center gap-1.5"
                                    >
                                        <Webhook className="w-3.5 h-3.5 text-[#082824] dark:text-white" /> Webhooks
                                    </button>
                                </div>
                            </div>

                            {/* Notification Preferences */}
                            <div className="rounded-[34px] border border-black/10 dark:border-white/10 bg-[#FFFFF0] dark:bg-[#1f2023] p-4 sm:p-6 shadow-sm space-y-4">
                                <h4 className="text-xs font-semibold text-[#082824] dark:text-white flex items-center gap-2">
                                    <Bell className="w-4 h-4 text-[#082824] dark:text-amber-400" /> Notification Toggles
                                </h4>
                                <div className="space-y-2 text-xs text-black/70 dark:text-white/70 font-sans">
                                    <label className="flex items-center justify-between p-2 rounded-xl bg-[#D4E3E8]/40 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 cursor-pointer">
                                        <span>Email Notifications &amp; Receipts</span>
                                        <input
                                            type="checkbox"
                                            checked={userSettings?.emailEnabled !== false}
                                            onChange={() => handleToggleSetting("emailEnabled", userSettings?.emailEnabled !== false)}
                                            disabled={savingSettingsField === "emailEnabled"}
                                            className="accent-[#082824] dark:accent-[#2775CA] w-4 h-4 cursor-pointer"
                                        />
                                    </label>
                                    <label className="flex items-center justify-between p-2 rounded-xl bg-[#D4E3E8]/40 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 cursor-pointer">
                                        <span>New Subscriptions</span>
                                        <input type="checkbox" defaultChecked className="accent-[#082824] dark:accent-[#2775CA] w-4 h-4" />
                                    </label>
                                    <label className="flex items-center justify-between p-2 rounded-xl bg-[#D4E3E8]/40 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 cursor-pointer">
                                        <span>Successful Payments</span>
                                        <input type="checkbox" defaultChecked className="accent-[#082824] dark:accent-[#2775CA] w-4 h-4" />
                                    </label>
                                    <label className="flex items-center justify-between p-2 rounded-xl bg-[#D4E3E8]/40 dark:bg-white/[0.04] border border-black/10 dark:border-white/10 cursor-pointer">
                                        <span>Failed Renewals</span>
                                        <input type="checkbox" defaultChecked className="accent-[#082824] dark:accent-[#2775CA] w-4 h-4" />
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            }

            case "apikeys": {
                if (isConnected && address && !sessionWallet && !embeddedWallet) {
                    return (
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-center max-w-md mx-auto space-y-6 py-12 shadow-sm text-black font-sans">
                            <Shield className="w-10 h-10 mx-auto text-[#082824]" />
                            <h2 className="text-xl font-bold text-[#082824]">Verify Wallet Ownership</h2>
                            <p className="text-xs sm:text-sm text-black/60 leading-relaxed max-w-xs mx-auto">
                                To protect your API credentials and webhook endpoints, please sign a secure message using your connected wallet.
                            </p>
                            <button
                                onClick={handleBackendLogin}
                                disabled={isLoggingIn}
                                className="w-full py-3.5 bg-[#000000] hover:bg-black/85 text-white rounded-full text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm"
                            >
                                {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Shield className="w-4 h-4" />}
                                Authenticate Developer Portal
                            </button>
                        </div>
                    );
                }

                const activeKey = apiKeys.find(k => !k.revoked) || null;
                const activePublishableKey = activeKey ? activeKey.publishableKey : "";
                const activeSecretKey = activeKey ? activeKey.secretKeyPlain : "";
                const activeSecretAvailable = Boolean(activeKey?.secretKeyAvailable && activeSecretKey);
                const activeKeyMode = (activeKey?.mode || (activePublishableKey.startsWith("pk_live_") ? "LIVE" : "TEST")).toUpperCase();

                return (
                    <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-8 shadow-sm font-sans">
                        <div className="flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-start justify-between gap-4">
                            <div>
                                <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2 flex items-center gap-2.5">
                                    <Key className="w-5 h-5 text-[#082824]" />
                                    API Credentials
                                </h2>
                                <p className="text-sm sm:text-base text-black/70 font-sans leading-relaxed">
                                    Use these keys to authenticate your backend with the SubScript SDK.
                                    API credentials are secure and persisted in the database.
                                </p>
                            </div>
                        </div>

                        {apiKeySetupStatus && (
                            <p role="status" className="rounded-2xl border border-black/10 bg-black/[0.03] px-4 py-3 text-xs sm:text-sm leading-relaxed text-black/70 font-sans">
                                {apiKeySetupStatus}
                            </p>
                        )}

                        {isKeysLoading ? (
                            <div className="space-y-6 font-sans">
                                <div className="bg-[#D4E3E8]/50 border border-black/10 rounded-[28px] p-6 space-y-3 subscript-skeleton">
                                    <div className="h-4 w-32 rounded-full bg-[#082824]/20" />
                                    <div className="h-12 w-full rounded-2xl bg-white" />
                                </div>
                                <div className="bg-[#D4E3E8]/50 border border-black/10 rounded-[28px] p-6 space-y-3 subscript-skeleton">
                                    <div className="flex items-center gap-2">
                                        <div className="h-4 w-24 rounded-full bg-[#082824]/20" />
                                        <div className="h-5 w-14 rounded-full bg-yellow-500/20" />
                                    </div>
                                    <div className="h-12 w-full rounded-2xl bg-white" />
                                    <div className="h-3.5 w-72 rounded-full bg-black/10" />
                                </div>
                            </div>
                        ) : !activeKey ? (
                            <div className="border border-black/10 rounded-3xl p-6 sm:p-8 text-center bg-black/[0.02] space-y-5 font-sans">
                                <Key className="w-10 h-10 mx-auto text-[#082824]/40" />
                                <div className="space-y-1">
                                    <p className="text-base sm:text-lg font-bold text-[#082824]">No Active API Credentials</p>
                                    <p className="text-xs sm:text-sm text-black/60 leading-relaxed max-w-md mx-auto">
                                        Generate credentials and optionally register the webhook receiver that belongs to this integration.
                                    </p>
                                </div>
                                <div className="mx-auto w-full max-w-xl space-y-2 text-left">
                                    <label htmlFor="api-key-webhook-url" className="block text-xs sm:text-sm font-bold text-[#082824]">
                                        Webhook URL <span className="font-normal normal-case text-black/50">(recommended)</span>
                                    </label>
                                    <input
                                        id="api-key-webhook-url"
                                        type="url"
                                        value={apiKeyWebhookUrl}
                                        onChange={(event) => setApiKeyWebhookUrl(event.target.value)}
                                        placeholder="https://your-app.example/api/subscript/webhook"
                                        className="w-full rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-sm sm:text-base text-black outline-none transition-colors focus:border-[#8AB4DB]"
                                    />
                                    <p className="text-xs leading-relaxed text-black/50">
                                        SubScript creates the endpoint with your API key so payment and subscription events are observable immediately.
                                    </p>
                                </div>
                                <div className="space-y-3 pt-2">
                                    <div className="flex flex-col @[640px]/merchant:flex-row items-center justify-center gap-3">
                                        <button
                                            onClick={() => handleRollKeys("LIVE")}
                                            disabled={isRolling}
                                            className="w-full sm:w-auto px-8 py-3.5 bg-[#000000] hover:bg-black/85 text-white rounded-full text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-50"
                                        >
                                            {isRolling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                                            Generate Live API Key
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleRollKeys("TEST")}
                                            disabled={isRolling}
                                            className="w-full sm:w-auto px-6 py-3.5 border border-black/15 bg-white hover:bg-black/5 text-[#082824] rounded-full text-sm font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                                        >
                                            Generate test api key instead
                                        </button>
                                    </div>
                                    <p className="text-xs text-black/50 text-center">
                                        Need test tokens for sandbox testing? Claim testnet USDC at the{" "}
                                        <a
                                            href="https://faucet.circle.com/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-[#2775CA] hover:underline font-semibold inline-flex items-center gap-0.5"
                                        >
                                            Circle Faucet <ExternalLink className="w-3 h-3 inline" />
                                        </a>
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {/* Publishable Key */}
                                <div className="bg-[#D4E3E8]/50 border border-black/10 rounded-[28px] p-6 font-sans space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs sm:text-sm text-[#082824] font-bold uppercase tracking-wider font-mono">Publishable Key</span>
                                            {activeKeyMode === "LIVE" ? (
                                                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/25">
                                                    LIVE / Mainnet
                                                </span>
                                            ) : (
                                                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-800 border border-blue-500/25">
                                                    TEST / Sandbox
                                                </span>
                                            )}
                                        </div>
                                        {copiedText === "Publishable Key" && (
                                            <span className="text-xs text-[#082824] font-bold">Copied!</span>
                                        )}
                                    </div>
                                    <div className="flex items-center justify-between gap-4 bg-white rounded-2xl p-4 border border-black/10">
                                        <code className="text-xs sm:text-sm font-mono text-black/90 min-w-0 flex-1 break-all select-all font-semibold">{activePublishableKey}</code>
                                        <button 
                                            onClick={() => handleCopy(activePublishableKey, "Publishable Key")}
                                            className="p-2.5 text-black/60 hover:text-black rounded-xl hover:bg-black/5 transition-all"
                                            title="Copy Publishable Key"
                                        >
                                            <Copy className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>

                                {/* Secret Key */}
                                <div className="bg-[#D4E3E8]/50 border border-black/10 rounded-[28px] p-6 font-sans space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs sm:text-sm text-[#082824] font-bold uppercase tracking-wider font-mono">Secret Key</span>
                                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 border border-yellow-500/30">Secret</span>
                                            {activeKeyMode === "LIVE" ? (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 border border-emerald-500/25">
                                                    LIVE
                                                </span>
                                            ) : (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-800 border border-blue-500/25">
                                                    TEST
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-4">
                                            {copiedText === "Secret Key" && (
                                                <span className="text-xs text-[#082824] font-bold">Copied!</span>
                                            )}
                                            {activeSecretAvailable && (
                                                <button
                                                    onClick={() => setRevealSecret(!revealSecret)}
                                                    className="text-black/60 hover:text-black transition-colors"
                                                    title={revealSecret ? "Hide secret" : "Reveal secret"}
                                                >
                                                    {revealSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    {activeSecretAvailable ? (
                                        <>
                                            <div className="flex items-center justify-between gap-4 bg-white rounded-2xl p-4 border border-black/10 font-mono">
                                                <code className="text-xs sm:text-sm text-black/90 min-w-0 flex-1 break-all font-semibold">
                                                    {revealSecret
                                                        ? activeSecretKey
                                                        : "••••••••••••••••••••••••••••••••••••••••••••••••••••••••"
                                                    }
                                                </code>
                                                <button
                                                    onClick={() => handleCopy(activeSecretKey, "Secret Key")}
                                                    disabled={!revealSecret}
                                                    className="p-2.5 text-black/60 hover:text-black hover:bg-black/5 rounded-xl disabled:opacity-30 disabled:pointer-events-none transition-all"
                                                    title="Copy Secret Key"
                                                >
                                                    <Copy className="w-4 h-4" />
                                                </button>
                                            </div>
                                            <p className="text-xs sm:text-sm leading-relaxed text-amber-900">
                                                Copy this now. It is only readable while this page stays open; the key is stored
                                                hashed, so it cannot be shown again.
                                            </p>
                                        </>
                                    ) : (
                                        <>
                                            <div className="flex items-center gap-4 rounded-2xl border border-black/10 bg-white p-4 font-mono">
                                                <code className="break-all text-xs sm:text-sm text-black/70 font-semibold">{activeSecretKey}</code>
                                            </div>
                                            <p className="text-xs sm:text-sm leading-relaxed text-black/60">
                                                This is a fingerprint of the live key, not the key itself. It's enough to tell which one
                                                your integration should be using. The secret is stored hashed and is shown only once,
                                                when it is created. If you no longer have it, roll the key below to issue a new one.
                                            </p>
                                        </>
                                    )}
                                </div>

                                {activeKeyMode === "TEST" && (
                                    <div className="flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-center justify-between gap-2.5 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs sm:text-sm text-[#082824]">
                                        <div className="flex items-center gap-2">
                                            <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
                                            <span>Active key is in <strong>TEST / Sandbox</strong> mode (Arc Testnet).</span>
                                        </div>
                                        <a
                                            href="https://faucet.circle.com/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700 underline underline-offset-2 shrink-0"
                                        >
                                            Claim test tokens on Circle Faucet <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                    </div>
                                )}

                                {/* Roll Keys */}
                                <div className="pt-6 border-t border-black/10 flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-center justify-between gap-4 font-sans">
                                    <div>
                                        <h3 className="text-sm sm:text-base font-bold text-[#082824] mb-1">Rotation / Roll Credentials</h3>
                                        <p className="text-xs sm:text-sm text-black/60 max-w-md">
                                            Roll your API key pair instantly. Old keys are immediately invalidated for safety.
                                            {!activeSecretAvailable && " This is also how you get a readable secret if you no longer have the current one. The new key is revealed and copied once, here."}
                                        </p>
                                    </div>
                                    <div className="flex flex-col @[640px]/merchant:flex-row items-stretch @[640px]/merchant:items-center gap-2.5 shrink-0">
                                        {copiedText === "API Secret Key Rolled" && (
                                            <span className="text-xs text-[#082824] font-bold self-center">API Secret Key Rolled</span>
                                        )}
                                        <button
                                            onClick={() => handleRollKeys("LIVE")}
                                            disabled={isRolling}
                                            className={`px-5 py-2.5 bg-[#000000] hover:bg-black/85 text-white rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm ${isRolling ? "opacity-50" : ""}`}
                                            title="Roll a new production live key"
                                        >
                                            {isRolling ? <RefreshCw className="w-4 h-4 animate-spin text-white" /> : <RotateCw className="w-4 h-4 text-white" />}
                                            Roll Live Key
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleRollKeys("TEST")}
                                            disabled={isRolling}
                                            className="px-4 py-2.5 border border-black/15 bg-white hover:bg-black/5 text-[#082824] rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
                                            title="Generate a sandbox test key instead"
                                        >
                                            Generate test api key instead
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                );
            }

            case "checkout":
                return (
                    <div className="space-y-8 font-sans">
                        {/* Fastest path: the CLI (no SDK, plain REST). */}
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black shadow-sm space-y-4">
                            <div className="flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-center @[640px]/merchant:justify-between gap-4">
                                <div>
                                    <h2 className="text-lg sm:text-xl font-bold text-[#082824] flex items-center gap-2.5">
                                        <Code2 className="w-5 h-5 text-[#082824]" />
                                        Fastest integration: the CLI
                                    </h2>
                                    <p className="mt-1.5 text-xs sm:text-sm text-black/70 leading-relaxed max-w-md font-sans">
                                        One command scaffolds a checkout intent route, a signed webhook receiver, and a checkout button. SubScript is a plain REST API. There is no SDK to install.
                                    </p>
                                </div>
                                <a
                                    href="https://www.subscriptonarc.com/docs"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="shrink-0 text-xs sm:text-sm font-bold text-[#082824] hover:underline"
                                >
                                    Read the docs →
                                </a>
                            </div>
                            <div className="flex items-center gap-3 bg-[#D4E3E8]/60 border border-black/10 rounded-2xl px-5 py-3.5">
                                <code className="min-w-0 flex-1 text-xs sm:text-sm font-mono text-[#082824] font-bold break-all">npx @subscriptonarc/cli</code>
                                <button
                                    onClick={() => handleCopy("npx @subscriptonarc/cli", "CLI Command")}
                                    className="shrink-0 p-2 text-black/60 hover:text-black rounded-xl hover:bg-black/5 transition-colors"
                                    title="Copy command"
                                >
                                    {copiedText === "CLI Command" ? <Check className="w-4 h-4 text-[#082824]" /> : <Copy className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-2 gap-8 items-stretch">
                            {/* Configurator Form */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black flex flex-col justify-between shadow-sm">
                                <div>
                                    <h2 className="text-lg sm:text-xl font-bold text-[#082824] mb-6 flex items-center gap-2.5">
                                        <CheckoutPlaybook className="w-5 h-5 text-[#082824]" />
                                        Checkout Configurator
                                    </h2>
                                    <div className="space-y-4 font-sans text-xs sm:text-sm">
                                        <div>
                                            <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Subscription/Plan Name</label>
                                            <input 
                                                type="text" 
                                                aria-label="Subscription/Plan Name"
                                                value={subName} 
                                                onChange={(e) => setSubName(e.target.value)}
                                                className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Monthly cap (USDC)</label>
                                                <input 
                                                    type="text" 
                                                    value={subCap} 
                                                    onChange={(e) => setSubCap(e.target.value)}
                                                    className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Billing Interval</label>
                                                <select 
                                                    value={subInterval}
                                                    onChange={(e) => setSubInterval(e.target.value)}
                                                    className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors appearance-none"
                                                >
                                                    <option value="weekly">Weekly</option>
                                                    <option value="monthly">Monthly</option>
                                                    <option value="yearly">Yearly</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div className="pt-2">
                                            <button
                                                type="button"
                                                onClick={() => setShowCheckoutAdvanced(!showCheckoutAdvanced)}
                                                className="text-xs sm:text-sm text-black/70 hover:text-black flex items-center gap-1.5 font-bold transition-colors"
                                            >
                                                <Sliders className="w-4 h-4" />
                                                {showCheckoutAdvanced ? "Hide Advanced Options" : "Show Advanced Options"}
                                            </button>
                                        </div>

                                        {showCheckoutAdvanced && (
                                            <div className="pt-4 border-t border-black/10 space-y-4">
                                                <div>
                                                    <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Settlement Rail</label>
                                                    <select 
                                                        value={subChain}
                                                        onChange={(e) => setSubChain(e.target.value)}
                                                        className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors font-sans"
                                                    >
                                                        <option value="arc">Arc Network (Hosted checkout live)</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Wallet Connection Provider</label>
                                                    <select 
                                                        value={walletProvider}
                                                        onChange={(e) => setWalletProvider(e.target.value)}
                                                        className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors font-sans"
                                                    >
                                                        <option value="none">Not Connected (Agent will configure RainbowKit/wagmi)</option>
                                                        <option value="privy">Privy Auth (Embedded Wallets + Social Login)</option>
                                                        <option value="rainbowkit">RainbowKit (Standard Web3 Wallet Modal)</option>
                                                        <option value="web3onboard">Web3-Onboard (Enterprise Connection Modal)</option>
                                                        <option value="wagmi">wagmi Connectors (Custom wallet connect buttons)</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Backend & Database Provider</label>
                                                    <select 
                                                        value={dbProvider}
                                                        onChange={(e) => setDbProvider(e.target.value)}
                                                        className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors font-sans"
                                                    >
                                                        <option value="none">No Database (Agent will auto-detect or recommend Prisma)</option>
                                                        <option value="prisma">Prisma ORM (PostgreSQL/MySQL/SQLite)</option>
                                                        <option value="supabase">Supabase (PostgreSQL with client SDK)</option>
                                                        <option value="mongodb">MongoDB / Mongoose (NoSQL)</option>
                                                        <option value="postgresql">PostgreSQL (Raw pg client pool)</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-xs sm:text-sm font-bold text-[#082824] block mb-1.5">Session Persistence</label>
                                                    <select 
                                                        value={sessionProvider}
                                                        onChange={(e) => setSessionProvider(e.target.value)}
                                                        className="w-full bg-white border border-black/15 rounded-2xl px-4 py-3 text-black text-sm sm:text-base focus:outline-none focus:border-[#8AB4DB] transition-colors font-sans"
                                                    >
                                                        <option value="none">No Session Engine (Agent will configure HTTP Cookies/JWT)</option>
                                                        <option value="cookies">HTTP-Only Secure Cookies (Stateful session)</option>
                                                        <option value="jwt">JWT Tokens (Stateless Authorization Headers)</option>
                                                        <option value="privy">Privy User Sessions (Managed JWT / Access Token)</option>
                                                    </select>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="mt-8 pt-4 border-t border-black/10 text-xs text-black/50 font-sans">
                                    SubScript is fast, private, and reliable: Arc-native USDC gas, private burner activation, and a 1% protocol fee.
                                </div>
                            </div>

                            {/* Code output Block */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black flex flex-col justify-between space-y-4 shadow-sm">
                                <div className="space-y-1">
                                    <h3 className="text-sm sm:text-base font-bold text-[#082824]">Checkout Snippet (REST · no SDK)</h3>
                                    <p className="text-xs text-black/60 font-sans">A fetch-based checkout button + intent route. No SDK to install.</p>
                                </div>
                                <pre className="bg-[#D4E3E8]/40 p-4 rounded-2xl border border-black/10 overflow-x-auto text-xs font-mono text-[#082824] text-left flex-1">
                                    <code>{checkoutCode}</code>
                                </pre>
                                <button 
                                    onClick={() => handleCopy(checkoutCode, "Checkout Snippet")}
                                    className="w-full py-3.5 rounded-full font-bold text-sm sm:text-base transition-all duration-200 flex items-center justify-center gap-2 bg-[#000000] hover:bg-black/85 text-white shadow-sm"
                                >
                                    {copiedText === "Checkout Snippet" ? (
                                        <>
                                            <Check className="w-4 h-4" /> Snippet Copied!
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-4 h-4" /> Copy Checkout Component
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* Agent Prompt Block */}
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] text-black overflow-hidden shadow-sm">
                            <div className="border-b border-black/10 px-6 sm:px-8 py-5 bg-black/[0.01]">
                                <h3 className="text-sm sm:text-base font-bold text-[#082824]">Agent Integration Prompt</h3>
                                <p className="text-xs text-black/60 font-sans mt-0.5">Set up your subscription options and grab the integration prompt for your AI agent.</p>
                            </div>
                            <div className="p-6 sm:p-8 space-y-5 font-sans">
                                {/* Configuration Status Card */}
                                <div className="bg-[#D4E3E8]/40 border border-black/10 rounded-2xl p-5 text-center">
                                    <p className="text-xs sm:text-sm text-black/75 leading-relaxed font-sans">
                                        Prompt configurations compiled successfully. Ready to copy for your AI coding assistant.
                                    </p>
                                </div>

                                <button
                                    onClick={() => handleCopy(agentIntegrationPrompt, "Agent Prompt")}
                                    className="w-full py-3.5 rounded-full font-bold text-sm sm:text-base transition-all duration-200 flex items-center justify-center gap-2 bg-[#000000] hover:bg-black/85 text-white shadow-sm"
                                >
                                    {copiedText === "Agent Prompt" ? (
                                        <>
                                            <Check className="w-4 h-4" /> Prompt Copied!
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="w-4 h-4" /> Copy Payment Prompt
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* MCP Config */}
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-black space-y-4 shadow-sm">
                            <div className="space-y-1">
                                <h3 className="text-sm sm:text-base font-bold text-[#082824]">cursor_mcp.json</h3>
                                <p className="text-xs text-black/60 font-sans mt-0.5">Drop-in MCP context for Cursor or compatible agents.</p>
                            </div>
                            <div className="bg-[#D4E3E8]/40 border border-black/10 rounded-2xl p-5 text-center">
                                <p className="text-xs sm:text-sm text-black/75 leading-relaxed font-sans">
                                    Cursor MCP Server configurations compiled successfully. Ready to deploy.
                                </p>
                            </div>
                            <button
                                onClick={() => handleCopy(cursorMcpConfig, "MCP Config")}
                                className="w-full py-3.5 rounded-full font-bold text-sm sm:text-base transition-all duration-200 flex items-center justify-center gap-2 bg-[#000000] hover:bg-black/85 text-white shadow-sm"
                            >
                                {copiedText === "MCP Config" ? (
                                    <>
                                        <Check className="w-4 h-4" /> MCP Config Copied!
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-4 h-4" /> Copy MCP Configuration
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                );

            case "webhooks": {
                if (isConnected && address && !sessionWallet && !embeddedWallet) {
                    return (
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 text-center max-w-md mx-auto space-y-6 py-12 shadow-sm text-black font-sans">
                            <Shield className="w-10 h-10 mx-auto text-[#082824]" />
                            <h2 className="text-xl font-bold text-[#082824]">Verify Wallet Ownership</h2>
                            <p className="text-xs sm:text-sm text-black/60 leading-relaxed max-w-xs mx-auto">
                                To protect your API credentials and webhook endpoints, please sign a secure message using your connected wallet.
                            </p>
                            <button
                                onClick={handleBackendLogin}
                                disabled={isLoggingIn}
                                className="w-full py-3.5 bg-[#000000] hover:bg-black/85 text-white rounded-full text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm"
                            >
                                {isLoggingIn ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Shield className="w-4 h-4" />}
                                Authenticate Developer Portal
                            </button>
                        </div>
                    );
                }

                const activeEndpointsForEnv = webhookEndpoints.filter(
                    (ep) => (ep.environment || "LIVE") === webhookEnvironment && ep.active !== false
                );
                const hasActiveEndpoints = activeEndpointsForEnv.length > 0;
                const selectedPayload = hasActiveEndpoints ? (webhookEvents.find(w => w.id === selectedWebhook) || null) : null;
                const webhookActiveKey = apiKeys.find((key) => !key.revoked) || null;
                const webhookKeyFingerprint = formatApiKeyFingerprint(webhookActiveKey?.secretKeyPlain)
                    || webhookActiveKey?.publishableKey
                    || "No active API key";

                return (
                    <div className="space-y-8 text-black font-sans">
                        {/* Webhook Endpoints Config */}
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 shadow-sm space-y-6">
                            <div>
                                <h2 className="text-xl font-bold sm:text-2xl text-[#082824] mb-2 flex items-center gap-2.5">
                                    <Sliders className="w-5 h-5 text-[#082824]" />
                                    Webhook Endpoints
                                </h2>
                                <p className="text-sm sm:text-base text-black/70 font-sans">
                                    Register HTTPS URLs to receive real-time webhook events for your subscription lifecycle.
                                </p>
                            </div>

                            <div className="grid gap-3 rounded-[28px] border border-black/10 bg-[#D4E3E8]/50 p-5 text-xs sm:text-sm font-sans sm:grid-cols-2">
                                <div>
                                    <p className="font-bold text-[#082824]/70">Merchant wallet</p>
                                    <p className="mt-1 break-all font-mono text-black font-semibold">{sessionWallet || "Not authenticated"}</p>
                                </div>
                                <div>
                                    <p className="font-bold text-[#082824]/70">API key</p>
                                    <p className="mt-1 break-all font-mono text-black font-semibold">{webhookKeyFingerprint}</p>
                                </div>
                            </div>

                            {/* Add endpoint form */}
                            <form onSubmit={handleAddWebhook} className="space-y-3 font-sans">
                                <div className="flex flex-col @[640px]/merchant:flex-row gap-3">
                                    <input
                                        type="url"
                                        value={webhookUrlInput}
                                        onChange={(e) => setWebhookUrlInput(e.target.value)}
                                        placeholder="https://your-api.com/webhooks/subscript"
                                        required
                                        className="min-w-0 flex-1 rounded-2xl border border-black/15 bg-white px-4 py-3.5 text-sm sm:text-base text-black outline-none transition-colors focus:border-[#8AB4DB]"
                                    />
                                    <button
                                        type="submit"
                                        disabled={isAddingWebhook || !webhookUrlInput}
                                        className="px-8 py-3.5 bg-[#000000] hover:bg-black/85 text-white rounded-full text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-40 shrink-0"
                                    >
                                        {isAddingWebhook ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Webhook className="w-4 h-4" />}
                                        Add Endpoint
                                    </button>
                                </div>
                            </form>

                            {/* Registered Endpoints List */}
                            <div className="space-y-3 pt-2">
                                <span className="text-xs sm:text-sm font-bold text-[#082824] uppercase tracking-wider font-mono">Registered Endpoints</span>
                                {isWebhooksLoading ? (
                                    <div className="space-y-3">
                                        <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm space-y-2 subscript-skeleton">
                                            <div className="h-4 w-48 rounded-full bg-[#082824]/20" />
                                            <div className="h-3.5 w-64 rounded-full bg-black/10" />
                                        </div>
                                        <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm space-y-2 subscript-skeleton">
                                            <div className="h-4 w-52 rounded-full bg-[#082824]/20" />
                                            <div className="h-3.5 w-60 rounded-full bg-black/10" />
                                        </div>
                                    </div>
                                ) : webhookEndpoints.length === 0 ? (
                                    <div className="rounded-2xl border border-black/10 bg-black/[0.02] p-8 text-center text-sm text-black/60">
                                        No webhook endpoints registered yet. Add one above to begin receiving events.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {webhookEndpoints.map((ep) => (
                                            <div key={ep.id} className="flex flex-col @[640px]/merchant:flex-row @[640px]/merchant:items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
                                                <div className="space-y-1.5 min-w-0 flex-1 font-sans">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono text-sm sm:text-base font-bold text-[#082824] truncate">{ep.url}</span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-black/70">
                                                        <span className="font-bold">Secret: </span>
                                                        <code className="font-mono bg-[#D4E3E8]/40 px-2.5 py-1 rounded-lg border border-black/10">
                                                             {ep.secretAvailable && revealWebhookSecret === ep.id
                                                                ? ep.secret
                                                                : "whsec_••••••••"}
                                                        </code>
                                                        {ep.secretAvailable && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setRevealWebhookSecret(prev => prev === ep.id ? null : ep.id)}
                                                                    className="text-[#082824] font-bold hover:underline"
                                                                >
                                                                    {revealWebhookSecret === ep.id ? "Hide" : "Reveal"}
                                                                </button>
                                                                {revealWebhookSecret === ep.id && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleCopy(ep.secret, `Webhook Secret ${ep.id}`)}
                                                                        className="inline-flex items-center gap-1 text-[#082824] hover:underline font-bold"
                                                                    >
                                                                        {copiedText === `Webhook Secret ${ep.id}` ? (
                                                                            <span className="text-emerald-700 font-bold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Copied!</span>
                                                                        ) : (
                                                                            <>
                                                                                <Copy className="w-3.5 h-3.5" /> Copy secret
                                                                            </>
                                                                        )}
                                                                    </button>
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-black/60 font-mono">
                                                        {ep.latestDelivery
                                                            ? <>Last delivery: <span className="font-mono font-bold text-black">{ep.latestDelivery.event}</span> · HTTP {ep.latestDelivery.status ?? "pending"} · {ep.latestDelivery.lastAttemptAt ? new Date(ep.latestDelivery.lastAttemptAt).toLocaleString() : "time unavailable"}</>
                                                            : (ep.deliveriesCount ? `${ep.deliveriesCount} deliveries` : "No deliveries recorded for this endpoint yet.")}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteWebhook(ep.id)}
                                                        className="px-4 py-2 rounded-full border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30 dark:hover:bg-red-500/20 transition shadow-sm"
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Webhook health checks */}
                        <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 shadow-sm space-y-4">
                            <div>
                                <h2 className="text-lg sm:text-xl font-bold text-[#082824]">Webhook health checks</h2>
                                <p className="mt-1 text-xs sm:text-sm text-black/70 font-sans">
                                    Send signed sample events to every active endpoint, or resend the newest real delivery.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2.5">
                                {WEBHOOK_TEST_EVENTS.map(([eventType, label]) => (
                                    <button
                                        key={eventType}
                                        type="button"
                                        onClick={() => handleSendWebhookTest(eventType)}
                                        disabled={Boolean(isTestingWebhook) || webhookEndpoints.every((endpoint) => !endpoint.active)}
                                        className="rounded-full border border-black/15 bg-white px-5 py-2.5 text-xs sm:text-sm font-bold text-[#082824] hover:bg-black/5 transition disabled:opacity-40 shadow-sm"
                                    >
                                        {isTestingWebhook === eventType ? "Sending…" : label}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => handleReplayWebhook()}
                                    disabled={isReplaying || webhookEvents.length === 0}
                                    className="rounded-full border border-black/15 bg-white px-5 py-2.5 text-xs sm:text-sm font-bold text-[#082824] hover:bg-black/5 transition disabled:opacity-40 shadow-sm"
                                >
                                    {isReplaying ? "Resending…" : "Resend latest event"}
                                </button>
                            </div>
                            {replayStatus && (
                                <p className="rounded-2xl border border-black/10 bg-black/[0.03] px-4 py-3 text-xs sm:text-sm text-black/70 font-sans">{replayStatus}</p>
                            )}
                        </div>

                        {/* Event Feed and Inspector */}
                        <div className="grid grid-cols-1 @[640px]/merchant:grid-cols-2 gap-6 items-stretch">
                            {/* Event Feed */}
                            <div className="rounded-[34px] border border-black/10 bg-[#FFFFF0] p-4 sm:p-6 shadow-sm flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                                        <h2 className="text-lg sm:text-xl font-bold text-[#082824] flex items-center gap-2.5">
                                            <Webhook className="w-5 h-5 text-[#082824]" />
                                            Webhook Deliveries
                                        </h2>
                                        <div className="inline-flex rounded-full border border-black/15 bg-white p-0.5 shadow-xs">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (webhookEnvironment !== "LIVE") {
                                                        setWebhookEnvironment("LIVE");
                                                        setWebhooksPage(0);
                                                        setSelectedWebhook("");
                                                        fetchWebhookEvents("LIVE");
                                                    }
                                                }}
                                                className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                                                    webhookEnvironment === "LIVE"
                                                        ? "bg-[#082824] text-white shadow-xs"
                                                        : "text-black/60 hover:text-black"
                                                }`}
                                            >
                                                Live
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (webhookEnvironment !== "TEST") {
                                                        setWebhookEnvironment("TEST");
                                                        setWebhooksPage(0);
                                                        setSelectedWebhook("");
                                                        fetchWebhookEvents("TEST");
                                                    }
                                                }}
                                                className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                                                    webhookEnvironment === "TEST"
                                                        ? "bg-[#082824] text-white shadow-xs"
                                                        : "text-black/60 hover:text-black"
                                                }`}
                                            >
                                                Test
                                            </button>
                                        </div>
                                    </div>
                                    <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                                        {(() => {
                                            const activeEndpointsForEnv = webhookEndpoints.filter(
                                                (ep) => (ep.environment || "LIVE") === webhookEnvironment && ep.active !== false
                                            );
                                            if (isEventsLoading) {
                                                return (
                                                    <div className="space-y-2.5">
                                                        {Array.from({ length: 4 }).map((_, i) => (
                                                            <div key={i} className="p-4 rounded-2xl border border-black/10 bg-white flex justify-between items-center subscript-skeleton">
                                                                <div className="space-y-1.5">
                                                                    <div className="h-4 w-36 rounded-full bg-[#082824]/20" />
                                                                    <div className="h-3 w-24 rounded-full bg-black/10" />
                                                                </div>
                                                                <div className="h-6 w-16 rounded-full bg-black/10" />
                                                            </div>
                                                        ))}
                                                    </div>
                                                );
                                            }
                                            if (activeEndpointsForEnv.length === 0) {
                                                return (
                                                    <div className="py-12 text-center text-black/50 font-sans text-sm space-y-3">
                                                        <Webhook className="w-10 h-10 mx-auto text-[#082824]/30" />
                                                        <p className="font-semibold">No {webhookEnvironment} webhook endpoints configured.</p>
                                                        <p className="text-xs text-black/40">Register an endpoint above to start receiving webhook deliveries.</p>
                                                    </div>
                                                );
                                            }
                                            if (webhookEvents.length === 0) {
                                                return (
                                                    <div className="py-12 text-center text-black/50 font-sans text-sm space-y-3">
                                                        <Webhook className="w-10 h-10 mx-auto text-[#082824]/30" />
                                                        <p className="font-semibold">No {webhookEnvironment} webhook deliveries logged yet.</p>
                                                        <p className="text-xs text-black/40">Trigger {webhookEnvironment.toLowerCase()} events to see delivery reports here.</p>
                                                    </div>
                                                );
                                            }
                                            const webhookPageSize = 5;
                                            const paginatedWebhooks = webhookEvents.slice(webhooksPage * webhookPageSize, (webhooksPage + 1) * webhookPageSize);
                                            return paginatedWebhooks.map((item) => (
                                                <button
                                                    key={item.id}
                                                    onClick={() => setSelectedWebhook(item.id)}
                                                    className={`w-full p-4 rounded-2xl border text-left flex justify-between items-center transition-all ${
                                                        selectedWebhook === item.id 
                                                            ? "bg-[#D4E3E8] border-[#8AB4DB] shadow-sm"
                                                            : "bg-white border-black/10 hover:bg-black/[0.03]"
                                                    }`}
                                                >
                                                    <div className="min-w-0 break-words font-mono text-xs sm:text-sm space-y-1 max-w-[70%]">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="font-bold text-[#082824]">{item.event}</span>
                                                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                                (item.environment || webhookEnvironment) === "LIVE"
                                                                    ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                                                    : "bg-amber-100 text-amber-800 border border-amber-300"
                                                            }`}>
                                                                {item.environment || webhookEnvironment}
                                                            </span>
                                                        </div>
                                                        <p className="text-black/60 text-xs truncate">{item.endpointUrl || item.url || (item.payload?.url ?? "")}</p>
                                                        <p className="text-black/40 text-xs">{item.time}</p>
                                                    </div>
                                                    {typeof item.status === "number" ? (
                                                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                                                            item.status >= 200 && item.status < 300
                                                                ? "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                                                                : "bg-red-100 text-red-800 border border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30"
                                                        }`}>
                                                            HTTP {item.status}
                                                        </span>
                                                    ) : (
                                                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                                                            item.deliveryStatus === "PENDING"
                                                                ? "bg-amber-100 text-amber-800 border border-amber-300"
                                                                : item.deliveryStatus === "FAILED"
                                                                ? "bg-red-100 text-red-800 border border-red-300"
                                                                : "bg-black/5 text-black/60 border border-black/10"
                                                        }`}>
                                                            {item.deliveryStatus === "PENDING" ? "Pending" : item.deliveryStatus === "FAILED" ? "Failed" : "Not Delivered"}
                                                        </span>
                                                    )}
                                                </button>
                                            ));
                                        })()}
                                    </div>

                                    {(() => {
                                        if (!hasActiveEndpoints) return null;
                                        const webhookPageSize = 5;
                                        const totalPages = Math.ceil(webhookEvents.length / webhookPageSize);
                                        if (totalPages <= 1) return null;
                                        return (
                                            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-3 border-t border-black/10 font-sans">
                                                <span className="text-xs text-black/60 font-bold uppercase tracking-wider">
                                                    Page {webhooksPage + 1} of {totalPages}
                                                </span>
                                                <div className="flex gap-2">
                                                    <button
                                                        type="button"
                                                        disabled={webhooksPage === 0}
                                                        onClick={() => setWebhooksPage((p) => Math.max(0, p - 1))}
                                                        className="px-4 py-2 bg-white hover:bg-black/5 disabled:opacity-30 border border-black/15 text-black rounded-full text-xs font-bold transition-all shadow-sm"
                                                    >
                                                        Prev
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={webhooksPage >= totalPages - 1}
                                                        onClick={() => setWebhooksPage((p) => Math.min(totalPages - 1, p + 1))}
                                                        className="px-4 py-2 bg-white hover:bg-black/5 disabled:opacity-30 border border-black/15 text-black rounded-full text-xs font-bold transition-all shadow-sm"
                                                    >
                                                        Next
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                                
                                <div className="mt-6 pt-4 border-t border-black/10 text-xs text-black/60 flex flex-wrap gap-3 items-center justify-between font-sans">
                                    <div className="flex items-center gap-2 font-semibold">
                                        <span className={`w-2.5 h-2.5 ${hasActiveEndpoints && webhookEvents.length > 0 ? "bg-[#8AB4DB]" : "bg-black/20"} rounded-full`} />
                                        <span>{hasActiveEndpoints ? `Logged: ${webhookEvents.length} events` : `0 deliveries logged`}</span>
                                    </div>
                                    <button
                                        onClick={() => fetchWebhookEvents(webhookEnvironment)}
                                        disabled={!hasActiveEndpoints}
                                        className="text-[#082824] font-bold hover:underline flex items-center gap-1.5 disabled:opacity-40 disabled:hover:no-underline disabled:cursor-not-allowed"
                                    >
                                        <RefreshCw className="w-3.5 h-3.5" /> Refresh logs
                                    </button>
                                </div>
                            </div>

                            {/* Payload Inspector */}
                            <div className="rounded-[34px] border border-black/10 overflow-hidden flex flex-col justify-between shadow-sm bg-[#FFFFF0]">
                                <div className="flex flex-wrap gap-3 items-center justify-between border-b border-black/10 px-4 sm:px-6 py-5 bg-[#D4E3E8]/40">
                                    <span className="text-xs sm:text-sm font-bold text-[#082824] uppercase tracking-wider font-mono">Payload Inspector</span>
                                    <button
                                        onClick={() => handleReplayWebhook(selectedWebhook)}
                                        disabled={isReplaying || !selectedWebhook || !hasActiveEndpoints}
                                        className={`px-4 py-2 border border-black/15 bg-white rounded-full text-xs font-bold text-[#082824] hover:bg-black/5 flex items-center gap-1.5 shadow-sm ${isReplaying || !selectedWebhook || !hasActiveEndpoints ? "opacity-50 cursor-not-allowed" : ""}`}
                                    >
                                        {isReplaying ? <Loader2 className="w-3.5 h-3.5 animate-spin text-black" /> : <RotateCw className="w-3.5 h-3.5 text-black" />}
                                        Replay
                                    </button>
                                </div>
                                
                                <div className="min-w-0 flex-1 p-4 sm:p-6 font-mono text-xs sm:text-sm text-black/80 overflow-y-auto min-h-[300px] leading-relaxed select-all">
                                    {replayStatus && (
                                        <p className={`p-4 border rounded-2xl mb-4 font-sans text-xs sm:text-sm ${
                                            replayStatus.includes("successfully") 
                                                ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30" 
                                                : "bg-red-50 text-red-800 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30"
                                        }`}>{replayStatus}</p>
                                    )}
                                    {hasActiveEndpoints && selectedPayload ? (
                                        <div className="space-y-4">
                                            <div>
                                                <p className="text-black/60 text-xs uppercase tracking-wider mb-2 font-bold">JSON Payload</p>
                                                <pre className="bg-white p-4 rounded-2xl border border-black/10 overflow-x-auto text-[#082824] font-mono text-xs sm:text-sm">
                                                    <code>{JSON.stringify(selectedPayload.payload, null, 2)}</code>
                                                </pre>
                                            </div>
                                            {selectedPayload.responseBody && (
                                                <div>
                                                    <p className="text-black/60 text-xs uppercase tracking-wider mb-2 font-bold">Response Body</p>
                                                    <pre className="bg-white p-4 rounded-2xl border border-black/10 overflow-x-auto text-black/70 max-h-[150px] font-mono text-xs">
                                                        <code>{selectedPayload.responseBody}</code>
                                                    </pre>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <span className="text-black/40">
                                            {!hasActiveEndpoints ? "No webhook deliveries to inspect" : "Select a webhook event to inspect"}
                                        </span>
                                    )}
                                </div>
                                
                                <div className="border-t border-black/10 px-6 sm:px-8 py-4 bg-[#D4E3E8]/40 text-xs text-black/70 flex justify-between font-mono font-semibold">
                                    <span>Event ID: {hasActiveEndpoints && selectedPayload?.id ? selectedPayload.id : "N/A"}</span>
                                    <span>HTTP Status: {hasActiveEndpoints && selectedPayload?.status ? selectedPayload.status : "N/A"}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            }
        }
    };

    const sidebarIdentityLabel =
        userSettings?.displayName || userSettings?.merchantId ||
        (address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "Your account");

    const replaceMerchantTabUrl = (tab: TabId) => {
        if (typeof window === "undefined") return;
        const url = new URL(window.location.href);
        if (tab === "overview") {
            url.searchParams.delete("tab");
        } else {
            url.searchParams.set("tab", tab === "advanced" ? "settings" : tab);
        }
        if (tab === "advanced") {
            url.searchParams.set("section", "advanced");
        } else {
            url.searchParams.delete("section");
        }
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    };

    const handleNavSelect = (id: string) => {
        if (id === "payment-links-subscriptions") {
            setActiveTab("payment-links");
            setSubTab("subscriptions");
            replaceMerchantTabUrl("payment-links");
        } else if (id === "payment-links-one-time") {
            setActiveTab("payment-links");
            setSubTab("one-time");
            replaceMerchantTabUrl("payment-links");
        } else if (id === "payment-links-commit") {
            setActiveTab("payment-links");
            setSubTab("commit");
            replaceMerchantTabUrl("payment-links");
        } else if (id === "settings") {
            closeMerchantAdvancedSettings();
        } else {
            const nextTab = id as TabId;
            setActiveTab(nextTab);
            replaceMerchantTabUrl(nextTab);
        }
    };

    return (
        <div data-mounted={isMounted} data-merchant-theme={resolvedTheme} className="merchant-dashboard-root relative min-h-[100dvh] overflow-x-hidden bg-[#353935] font-sans text-black selection:bg-[#8AB4DB]/45 md:h-[100dvh] md:overflow-hidden">
            <div className="relative md:flex md:h-[100dvh] md:min-h-0">
                <MerchantDashboardNav
                    activeId={activeTab}
                    activeSubTab={subTab}
                    onSelect={handleNavSelect}
                    identityLabel={sidebarIdentityLabel}
                    avatarUrl={userSettings?.profilePic || null}
                    verified={Boolean(userSettings?.verified)}
                    isAdmin={isAdmin}
                    mobileEnabled={isConnected}
                    isLoading={Boolean(isLoading)}
                    onLogout={handleLogout}
                />
                <div className="merchant-dashboard-workspace relative min-w-0 flex-1 overflow-y-auto bg-[#FFFFF0] md:mt-[14px] md:h-[calc(100dvh-14px)] md:rounded-tl-[28px] md:border md:border-black/10">
            {/* Session Consent Alerts Overlay */}
            {sessionAlert && (
                <div className="dashboard-modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
                    <div className="dashboard-modal-surface liquid-glass border border-white/10 rounded-3xl p-6 sm:p-8 max-w-md w-full text-center space-y-6 relative overflow-hidden bg-[#0d0d0d] shadow-2xl">
                        <div className="space-y-2">
                            <span className="inline-flex p-3 rounded-full bg-red-500/10 text-red-400 border border-red-500/20 mb-2">
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                            </span>
                            <h2 className="text-lg font-extrabold uppercase tracking-wider text-white">
                                {sessionAlert === "role_missing" && "Account Incomplete"}
                                {sessionAlert === "wrong_role" && "Incorrect Dashboard"}
                                {sessionAlert === "wallet_mismatch" && "Wallet Mismatch"}
                            </h2>
                            <p className="text-xs text-white/50 leading-relaxed font-sans font-normal">
                                {sessionAlert === "role_missing" && "Your active profile is missing an assigned role. Please complete your registration."}
                                {sessionAlert === "wrong_role" && "This is the Enterprise Merchant dashboard, but your session is registered as a User Account."}
                                {sessionAlert === "wallet_mismatch" && "Your account is still signed in. Disconnect this wallet, then connect the wallet for your account."}
                            </p>
                        </div>

                        <button
                            onClick={async () => {
                                if (sessionAlert === "role_missing") {
                                    window.location.href = getDashboardUrl("USER", "/signup?completeRole=1");
                                } else if (sessionAlert === "wrong_role") {
                                    window.location.href = getDashboardUrl("USER", APP_ROUTES.userDashboard);
                                } else {
                                    disconnect();
                                    setSessionAlert(null);
                                }
                            }}
                            className="w-full py-3 bg-[#8AB4DB] hover:bg-[#7aa7d0] text-[#082824] rounded-xl font-bold text-xs uppercase tracking-widest transition-all"
                        >
                            {sessionAlert === "role_missing" && "Complete Account Setup"}
                            {sessionAlert === "wrong_role" && "Switch to User Dashboard"}
                            {sessionAlert === "wallet_mismatch" && "Disconnect Wallet"}
                        </button>
                    </div>
                </div>
            )}
            {/* Dashboard Content */}
            <main className="@container/merchant min-w-0 mx-auto max-w-[1600px] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-12 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] sm:px-7 md:pt-8">
                {/* Top Workspace Header */}
                <div className="mb-6 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="md:hidden shrink-0">
                            <MobileProfileButton
                                identityLabel={sidebarIdentityLabel}
                                avatarUrl={userSettings?.profilePic || null}
                                isLoading={Boolean(isLoading)}
                                onOpenSettings={() => {
                                    setMerchantSubView("menu");
                                    closeMerchantAdvancedSettings();
                                }}
                            />
                        </div>
                        <h1 className="min-w-0 text-lg sm:text-2xl xl:text-3xl font-extrabold tracking-tight leading-tight text-[#082824]">
                            Merchant Dashboard
                        </h1>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                        <div className="relative">
                            <NotificationBell audience="MERCHANT" accent="#082824" className="merchant-light-bell" />
                        </div>
                        <button
                            onClick={handleLogout}
                            title="Log out"
                            aria-label="Log out"
                            className="flex h-9 items-center gap-1.5 px-3.5 rounded-full bg-[#FFFFF0] dark:bg-[#1f2023] text-red-600 hover:bg-red-50 hover:border-red-200 transition shadow-sm border border-black/10 dark:border-white/10 text-xs font-bold shrink-0"
                        >
                            <LogOut className="h-4 w-4" />
                            <span className="hidden sm:inline">Log out</span>
                        </button>
                    </div>
                </div>
                {isLoading ? (
                    <DashboardSkeleton activeTab={activeTab} isConnected={isConnected} />
                ) : (
                    /* Navigation moved to the shared rail, so the tab body now owns the full width
                       of the content panel. */
                    <div className="min-h-[500px]">
                        {/* Keyed enter-only animation — deliberately NO AnimatePresence/exit here.
                                mode="wait" gated the incoming tab on the outgoing exit spring, which
                                dropped the presence on interrupted switches (slow mobile frames) and
                                left the content area blank. */}
                            <motion.div
                                key={activeTab}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.18, ease: "easeOut" }}
                            >
                                {renderView()}
                            </motion.div>
                    </div>
                )}
                
                {/* Footer */}
                <footer className="mt-16 pt-8 border-t border-black/10 flex flex-col @[640px]/merchant:flex-row justify-between items-center text-[10px] text-black/40 gap-4">
                    <span>© 2026 SubScript Protocol. All rights reserved.</span>
                    <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
                        <Link href="/terms" className="hover:text-black transition">Terms of Service</Link>
                        <Link href="/privacy" className="hover:text-black transition">Privacy Policy</Link>
                        <Link href="/compliance" className="hover:text-black transition">Compliance</Link>
                    </div>
                    <span>Built on Arc Network</span>
                </footer>
            </main>
            </div>
            </div>
            <PayoutDestinationNoticeModal
                open={showPayoutNotice && !showNameOnboarding}
                destination={userSettings?.payoutDestination || address || ""}
                onChangeNow={() => {
                    markPayoutDestinationNoticeSeen(address);
                    payoutNoticeHandledRef.current = true;
                    pendingWebhookAddRef.current = false;
                    setShowPayoutNotice(false);
                    setActiveTab("settings");
                    setMerchantSubView("profile");
                    window.setTimeout(() => {
                        const field = document.getElementById("payout-destination-input");
                        field?.scrollIntoView({ behavior: "smooth", block: "center" });
                        field?.focus({ preventScroll: true });
                    }, 250);
                }}
                onChangeLater={() => {
                    markPayoutDestinationNoticeSeen(address);
                    payoutNoticeHandledRef.current = true;
                    setShowPayoutNotice(false);
                    if (pendingWebhookAddRef.current) {
                        pendingWebhookAddRef.current = false;
                        void addWebhookEndpoint();
                    }
                }}
            />
            <MerchantDisplayNameModal
                open={showNameOnboarding}
                defaultName={userSettings?.displayName || ""}
                onSaved={(name) => {
                    setUserSettings((prev: any) => ({ ...prev, displayName: name, displayNameLocked: true }));
                    nameOnboardingHandledRef.current = true;
                    setShowNameOnboarding(false);
                }}
                onClose={() => {
                    nameOnboardingHandledRef.current = true;
                    setShowNameOnboarding(false);
                }}
            />
            <MerchantPreviewModal
                open={showCheckoutPreview}
                onClose={() => setShowCheckoutPreview(false)}
                displayName={userSettings?.displayName || ""}
                commitSlug={userSettings?.commitSlug || undefined}
                merchantId={userSettings?.merchantId || undefined}
                verified={Boolean(userSettings?.verified)}
                profilePic={userSettings?.profilePic || null}
            />
            <SupportChatModal
                open={supportChatOpen}
                onClose={() => setSupportChatOpen(false)}
                currentWallet={address}
                userRole="MERCHANT"
            />
            <WithdrawModal
                isOpen={isWithdrawOpen}
                onClose={() => setIsWithdrawOpen(false)}
                vaultBalance={vaultBalance}
                connectedAddress={address || ""}
                payoutDestination={userSettings?.payoutDestination || payoutDestination}
                onConfirmWithdraw={async (targetAddress) => {
                    await handleWithdraw(targetAddress);
                    setIsWithdrawOpen(false);
                }}
                isWithdrawing={isWithdrawing}
            />
            <QrScannerModal
                isOpen={isQrScannerOpen}
                onClose={() => setIsQrScannerOpen(false)}
                title="Scan QR code"
                onScan={(value) => {
                    setIsQrScannerOpen(false);
                    const target = resolveScannedTarget(value);
                    /* A SubScript link goes to the page it names — this is the whole reason the
                       button exists next to Send. Scanning a DM invite used to end up pasted into
                       the recipient field of the Send dialog, because the only scanner a merchant
                       could reach was the one inside it. */
                    if (target.kind === "link") {
                        router.push(target.path);
                        return;
                    }
                    /* Anything that identifies a person is a payment, so hand it to Send. */
                    setScannedRecipient(target.kind === "address" ? target.address : target.value);
                    setIsSendWalletOpen(true);
                }}
            />
            <SendWalletModal
                isOpen={isSendWalletOpen}
                initialRecipient={scannedRecipient}
                onClose={() => {
                    setIsSendWalletOpen(false);
                    setScannedRecipient("");
                }}
                walletBalance={walletBalance}
                connectedAddress={address || ""}
                isSending={isSendingWallet}
                onConfirmSend={async (recipientAddress, amountUsdc) => {
                    setIsSendingWallet(true);
                    try {
                        const microUsdc = BigInt(Math.round(amountUsdc * 1000000));
                        await executeContractWrite({
                            address: USDC_NATIVE_GAS_ADDRESS,
                            abi: ERC20_ABI,
                            functionName: "transfer",
                            args: [recipientAddress, microUsdc],
                        });
                        await refetchBalancesAndTier();
                    } finally {
                        setIsSendingWallet(false);
                    }
                }}
            />
            <MerchantReceiveModal
                open={isReceiveModalOpen}
                onClose={() => setIsReceiveModalOpen(false)}
                merchantAddress={activeMerchantAddress || address || ""}
                balance={walletBalance}
                onRefreshBalance={handleManualRefreshBalances}
                isRefreshing={isRefreshingBalances}
            />
            <AnimatePresence>
                {activeQrCodeLink && (
                    <motion.div
                        key="qr-code-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="dashboard-modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 font-sans"
                        onClick={() => {
                            setActiveQrCodeLink(null);
                            setActiveQrCodeTitle("");
                        }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 8 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: 8 }}
                            transition={{ duration: 0.15, ease: "easeOut" }}
                            onClick={(e) => e.stopPropagation()}
                            className="dashboard-modal-surface bg-[#060608]/95 border border-white/10 rounded-3xl p-6 w-full max-w-sm shadow-2xl relative space-y-6 text-center transform-gpu"
                        >
                        {/* Close button */}
                        <button
                            onClick={() => {
                                setActiveQrCodeLink(null);
                                setActiveQrCodeTitle("");
                            }}
                            className="absolute top-4 right-4 p-1 rounded-lg hover:bg-white/5 text-white/40 hover:text-white transition-all"
                        >
                            <span className="sr-only">Close</span>
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>

                        <div className="space-y-1">
                            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center justify-center gap-2">
                                <QrCode className="w-4 h-4 text-[#8AB4DB]" />
                                Payment Link QR Code
                            </h3>
                            <p className="text-[10px] text-white/40 font-mono uppercase tracking-wider truncate px-4">
                                {activeQrCodeTitle}
                            </p>
                        </div>

                        {/* QR Code display */}
                        <div className="flex justify-center p-4 bg-white rounded-2xl mx-auto w-fit">
                            <QRCode
                                value={activeQrCodeLink}
                                size={180}
                                ecLevel="H"
                                bgColor="#ffffff"
                                fgColor="#000000"
                                qrStyle="dots"
                                eyeRadius={[
                                    [10, 10, 0, 10], // Top-left eye
                                    [10, 10, 10, 0], // Top-right eye
                                    [10, 0, 10, 10]  // Bottom-left eye
                                ]}
                                logoImage="/logo-colored.png"
                                logoWidth={38}
                                logoHeight={38}
                                logoOpacity={1}
                                removeQrCodeBehindLogo={true}
                                logoPadding={2}
                                logoPaddingStyle="square"
                            />
                        </div>

                        {/* Link Display and Copy Action */}
                        <div className="space-y-2">
                            <p className="text-[10px] text-white/40 font-bold uppercase tracking-wider text-left">Checkout URL</p>
                            <div className="bg-black/40 border border-white/5 rounded-xl p-3 flex items-center justify-between gap-3">
                                <span className="text-[11px] font-mono text-black/70 dark:text-white/70 truncate text-left flex-1">
                                    {activeQrCodeLink}
                                </span>
                                <button
                                    onClick={() => {
                                        navigator.clipboard.writeText(activeQrCodeLink);
                                    }}
                                    className="p-1.5 text-[#8AB4DB] hover:text-[#8AB4DB]/80 rounded-lg hover:bg-[#8AB4DB]/5 transition-all flex-shrink-0"
                                    title="Copy URL"
                                >
                                    <Copy className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
            {confirmModal && (
                <ConfirmModal
                    open={confirmModal.open}
                    title={confirmModal.title}
                    description={confirmModal.description}
                    confirmLabel={confirmModal.confirmLabel}
                    cancelLabel={confirmModal.cancelLabel}
                    variant={confirmModal.variant}
                    onConfirm={confirmModal.onConfirm}
                    onCancel={confirmModal.onCancel ?? (() => setConfirmModal(null))}
                />
            )}
            {/* High-fidelity toast notification for settlement confirmation */}
            <Toast
                visible={showToast}
                message={toastMessage}
                onClose={() => setShowToast(false)}
            />
                        </div>
                    );
                }

function MerchantPlanRow({
    plan,
    busy,
    onToggle,
    promotion = null,
    onPromotionsChanged,
    onShowQr,
}: {
    plan: MerchantPlan;
    busy: boolean;
    onToggle: (plan: MerchantPlan) => void;
    promotion?: PlanPromotion | null;
    onPromotionsChanged?: () => void;
    onShowQr?: (url: string, title: string) => void;
}) {
    const [copied, setCopied] = useState(false);
    const subscribeUrl = buildSubscribeUrl(plan.id, typeof window !== "undefined" ? window.location.origin : undefined);

    const handleCopy = () => {
        navigator.clipboard.writeText(subscribeUrl).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div data-testid="merchant-plan-row" className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
            <div className="flex flex-col gap-3 @[640px]/merchant:flex-row @[640px]/merchant:items-start @[640px]/merchant:justify-between sm:gap-4">
                <div className="min-w-0 w-full">
                    <p className="truncate text-sm font-black uppercase tracking-[0.08em] text-white">{plan.name}</p>
                    <p className="mt-1 text-xs font-bold text-[#082824]">
                        {formatPlanAmount(plan.amountUsdc)} USDC / {formatPlanPeriod(plan.periodSeconds)}
                    </p>
                    <p className="mt-2 text-[9px] font-bold uppercase tracking-[0.12em] text-white/30">
                        {plan.targetSubscriber
                            ? `${plan.active ? "Assigned API offer" : "Assigned offer closed"} for ${plan.targetSubscriber.slice(0, 6)}...${plan.targetSubscriber.slice(-4)}`
                            : plan.active ? "Live, accepting subscribers" : "Hidden from new subscribers"}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => onToggle(plan)}
                    disabled={busy}
                    className={`inline-flex w-full shrink-0 items-center justify-center rounded-xl border px-3 py-2 text-[10px] font-bold uppercase tracking-wider transition disabled:opacity-50 sm:w-auto ${
                        plan.active
                            ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300 hover:bg-red-500/15"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                    }`}
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : plan.active ? "Deactivate" : "Reactivate"}
                </button>
            </div>

            {(plan.description || plan.detailsUrl) && (
                <div className="mt-3 space-y-1.5">
                    {plan.description && (
                        <p className="whitespace-pre-line text-[11px] leading-relaxed text-white/55">{plan.description}</p>
                    )}
                    {plan.detailsUrl && (
                        <a
                            href={plan.detailsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-[#8AB4DB] transition hover:text-[#8AB4DB]/80"
                        >
                            View more ↗
                        </a>
                    )}
                </div>
            )}

            {plan.active && !plan.targetSubscriber && (
                <div data-testid="merchant-plan-link-strip" className="mt-3 flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-white/5 bg-black/30 px-3 py-2">
                    <span className="block min-w-0 flex-1 truncate font-mono text-[10px] text-white/45">{subscribeUrl}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={handleCopy}
                            className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-[#D4E3E8] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider text-[#082824] transition hover:bg-[#c6d8de]"
                            title={copied ? "Copied!" : "Copy subscribe link"}
                        >
                            {copied ? <Check className="h-3 w-3 shrink-0" /> : <Copy className="h-3 w-3 shrink-0" />}
                            <span>{copied ? "Copied" : "Copy link"}</span>
                        </button>
                        {onShowQr && (
                            <button
                                type="button"
                                onClick={() => onShowQr(subscribeUrl, `${plan.name} Plan Subscribe Link`)}
                                className="flex shrink-0 items-center justify-center rounded-lg border border-black/10 bg-[#D4E3E8] p-1.5 text-[#082824] transition hover:bg-[#c6d8de]"
                                title="Show QR Code"
                                aria-label="Show QR Code"
                            >
                                <QrCode className="h-3 w-3" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {(plan.active || promotion) && (
                <PlanPromotionPanel plan={plan} promotion={promotion ?? null} onChanged={onPromotionsChanged} />
            )}
        </div>
    );
}

/* Introductory-offer controls for one plan: create, edit, activate/deactivate a promotion.
   Edits only affect FUTURE subscribers — terms already authorized are snapshotted per
   subscription and enforced on-chain, so existing subscribers never reprice. */
function PlanPromotionPanel({
    plan,
    promotion,
    onChanged,
}: {
    plan: MerchantPlan;
    promotion: PlanPromotion | null;
    onChanged?: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [promoName, setPromoName] = useState(promotion?.name || "");
    const [discountType, setDiscountType] = useState(promotion?.discountType || "PERCENT");
    const [percentOff, setPercentOff] = useState(
        promotion?.discountBps ? String(promotion.discountBps / 100) : "40",
    );
    const [introPriceUsdc, setIntroPriceUsdc] = useState(
        promotion && promotion.discountType === "FIXED_PRICE"
            ? formatPlanAmount(promotion.introductoryAmountUsdc)
            : "",
    );
    const [introCycles, setIntroCycles] = useState(String(promotion?.introductoryCycles || 1));
    const [expiresAt, setExpiresAt] = useState(
        promotion?.expiresAt ? promotion.expiresAt.slice(0, 16) : "",
    );
    const [maxRedemptions, setMaxRedemptions] = useState(
        promotion?.maxRedemptions ? String(promotion.maxRedemptions) : "",
    );
    const [newCustomersOnly, setNewCustomersOnly] = useState(promotion?.newCustomersOnly ?? true);

    const regularMicros = (() => {
        try { return BigInt(plan.amountUsdc); } catch { return BigInt(0); }
    })();
    const previewIntroMicros = (() => {
        if (discountType === "FREE_TRIAL") return BigInt(0);
        if (discountType === "PERCENT") {
            const pct = Number(percentOff);
            if (!Number.isFinite(pct) || pct < 1 || pct > 100) return null;
            return (regularMicros * BigInt(10000 - Math.round(pct * 100))) / BigInt(10000);
        }
        const price = Number(introPriceUsdc);
        if (!Number.isFinite(price) || price < 0) return null;
        return BigInt(Math.round(price * 1_000_000));
    })();
    const cadence = formatPlanPeriod(plan.periodSeconds);

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError(null);
        if (!promoName.trim()) { setError("Promotion name is required."); return; }
        if (previewIntroMicros === null) { setError("Enter a valid discount."); return; }
        if (previewIntroMicros >= regularMicros) { setError("Introductory price must be below the regular price."); return; }
        setSaving(true);
        try {
            const payload: Record<string, unknown> = {
                name: promoName.trim(),
                discountType,
                introductoryCycles: Number(introCycles) || 1,
                expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
                maxRedemptions: maxRedemptions ? Number(maxRedemptions) : null,
                newCustomersOnly,
            };
            if (discountType === "PERCENT") payload.percentOff = Number(percentOff);
            if (discountType === "FIXED_PRICE") payload.introPriceUsdc = introPriceUsdc;
            const res = await fetch("/api/merchant/promotions", {
                method: promotion ? "PATCH" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(promotion ? { ...payload, promotionId: promotion.id } : { ...payload, planId: plan.id }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Failed to save promotion.");
            setEditing(false);
            onChanged?.();
        } catch (err: any) {
            setError(err.message || "Failed to save promotion.");
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async () => {
        if (!promotion) return;
        setSaving(true);
        setError(null);
        try {
            const res = await fetch("/api/merchant/promotions", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ promotionId: promotion.id, active: !promotion.active }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.error || "Failed to update promotion.");
            onChanged?.();
        } catch (err: any) {
            setError(err.message || "Failed to update promotion.");
        } finally {
            setSaving(false);
        }
    };

    const summaryLabel = promotion
        ? promotion.discountType === "FREE_TRIAL"
            ? `Free for the first ${promotion.introductoryCycles > 1 ? `${promotion.introductoryCycles} cycles` : cadence}`
            : promotion.discountType === "PERCENT"
                ? `${(promotion.discountBps || 0) / 100}% off → ${formatPlanAmount(promotion.introductoryAmountUsdc)} USDC for ${promotion.introductoryCycles > 1 ? `${promotion.introductoryCycles} cycles` : `the first ${cadence}`}`
                : `${formatPlanAmount(promotion.introductoryAmountUsdc)} USDC for ${promotion.introductoryCycles > 1 ? `${promotion.introductoryCycles} cycles` : `the first ${cadence}`}`
        : null;

    return (
        <div data-testid="plan-promotion-panel" className="mt-3 rounded-xl border border-amber-300/10 bg-amber-400/[0.03] p-3 font-sans">
            {!editing && promotion && (
                <div className="flex flex-col gap-2 @[640px]/merchant:flex-row @[640px]/merchant:items-center @[640px]/merchant:justify-between">
                    <div className="min-w-0">
                        <p className="text-[9px] font-black uppercase tracking-[0.14em] text-amber-800 dark:text-amber-300">
                            Promotion · {promotion.active ? "Live" : "Off"} · {promotion.redemptionCount}{promotion.maxRedemptions ? `/${promotion.maxRedemptions}` : ""} redeemed
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-bold text-[#082824] dark:text-white/80">{promotion.name}: {summaryLabel}, then {formatPlanAmount(plan.amountUsdc)} USDC / {cadence}</p>
                        {promotion.expiresAt && (
                            <p className="text-[9px] text-black/50 dark:text-white/35">Offer ends {new Date(promotion.expiresAt).toLocaleDateString()}</p>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        <button type="button" onClick={() => setEditing(true)} disabled={saving}
                            className="rounded-lg border border-black/15 dark:border-white/10 bg-black/5 dark:bg-white/5 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider text-[#082824] dark:text-white/70 transition hover:bg-black/10 dark:hover:text-white disabled:opacity-50">
                            Edit
                        </button>
                        <button type="button" onClick={toggleActive} disabled={saving}
                            className={`rounded-lg border px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider transition disabled:opacity-50 ${promotion.active ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300 hover:bg-red-500/15" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"}`}>
                            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : promotion.active ? "Turn off" : "Turn on"}
                        </button>
                    </div>
                </div>
            )}

            {!editing && !promotion && plan.active && (
                <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="w-full rounded-xl border border-dashed border-amber-600/30 dark:border-amber-400/30 bg-amber-500/[0.04] dark:bg-amber-400/[0.06] px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 transition hover:border-amber-600/60 dark:hover:border-amber-400/60 hover:bg-amber-500/[0.08] dark:hover:bg-amber-400/[0.1] shadow-xs"
                >
                    + Add introductory offer (discount or free trial)
                </button>
            )}

            {editing && (
                <form onSubmit={submit} className="space-y-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                            <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Offer name</label>
                            <input type="text" value={promoName} onChange={(e) => setPromoName(e.target.value)} placeholder="Launch offer"
                                className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Offer type</label>
                            <select value={discountType} onChange={(e) => setDiscountType(e.target.value)}
                                className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none">
                                <option value="PERCENT">Percentage off</option>
                                <option value="FIXED_PRICE">Fixed intro price</option>
                                <option value="FREE_TRIAL">Free trial</option>
                            </select>
                        </div>
                        {discountType === "PERCENT" && (
                            <div className="space-y-1">
                                <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Percent off (customer pays the rest)</label>
                                <input type="number" min="1" max="100" step="1" value={percentOff} onChange={(e) => setPercentOff(e.target.value)}
                                    className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                            </div>
                        )}
                        {discountType === "FIXED_PRICE" && (
                            <div className="space-y-1">
                                <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Intro price (USDC)</label>
                                <input type="number" min="0" step="0.01" value={introPriceUsdc} onChange={(e) => setIntroPriceUsdc(e.target.value)}
                                    className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                            </div>
                        )}
                        <div className="space-y-1">
                            <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Discounted cycles</label>
                            <input type="number" min="1" max="36" value={introCycles} onChange={(e) => setIntroCycles(e.target.value)}
                                className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Offer ends (optional)</label>
                            <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)}
                                className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                        </div>
                        <div className="space-y-1">
                            <label className="text-[9px] font-bold uppercase tracking-wide text-white/50">Max redemptions (optional)</label>
                            <input type="number" min="1" value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} placeholder="Unlimited"
                                className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-black focus:border-[#8AB4DB] focus:outline-none" />
                        </div>
                    </div>
                    <label className="flex items-center gap-2 text-[10px] text-white/60">
                        <input type="checkbox" checked={newCustomersOnly} onChange={(e) => setNewCustomersOnly(e.target.checked)} className="accent-[#2775CA]" />
                        New customers only (subscribers who never had a plan with you)
                    </label>
                    {previewIntroMicros !== null && previewIntroMicros < regularMicros && (
                        <p className="rounded-lg border border-white/5 bg-black/40 px-3 py-2 text-[10px] text-white/60">
                            Customers pay <span className="font-bold text-[#082824]">{formatPlanAmount(previewIntroMicros.toString())} USDC</span>
                            {Number(introCycles) > 1 ? ` per ${cadence} for ${introCycles} cycles` : " today"}, then{" "}
                            <span className="font-bold text-[#082824] dark:text-white/85">{formatPlanAmount(plan.amountUsdc)} USDC / {cadence}</span>. Both prices are
                            disclosed and authorized at checkout; the switch to full price is enforced on-chain.
                        </p>
                    )}
                    {error && <p className="text-[10px] font-bold text-red-400">{error}</p>}
                    <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={() => { setEditing(false); setError(null); }} disabled={saving}
                            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[9px] font-bold uppercase tracking-wider text-white/60 transition hover:text-white disabled:opacity-50">
                            Cancel
                        </button>
                        <button type="submit" disabled={saving}
                            className="rounded-lg bg-[#8AB4DB] px-4 py-2 text-[9px] font-bold uppercase tracking-wider text-[#082824] transition hover:bg-[#7aa7d0] disabled:opacity-50">
                            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : promotion ? "Save changes" : "Launch offer"}
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
}

/* Mobile-only account entry point, mirroring the user dashboard's HomeHeader: the first tap
   expands the pill to name the account, the second opens settings. A single-tap version had no
   way to tell you what account you were about to open, and a 40px unlabelled circle in the corner
   did not read as a control at all.
 *
 * The skeleton branch matters because this button is fixed-positioned outside the workspace, so
 * it used to paint an initial or a stale avatar over a page that was otherwise still loading. */
function MobileProfileButton({
    identityLabel,
    avatarUrl,
    isLoading,
    onOpenSettings,
}: {
    identityLabel: string;
    avatarUrl: string | null;
    isLoading: boolean;
    onOpenSettings: () => void;
}) {
    const [expanded, setExpanded] = useState(false);

    /* Collapse when the tap lands anywhere else, so an expanded pill cannot be left sitting over
       the content it is covering. */
    useEffect(() => {
        if (!expanded) return;
        const collapse = () => setExpanded(false);
        const timer = window.setTimeout(() => {
            document.addEventListener("pointerdown", collapse, { once: true });
        }, 0);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("pointerdown", collapse);
        };
    }, [expanded]);

    if (isLoading) {
        return (
            <div className="relative" aria-hidden="true">
                <div className="subscript-skeleton h-9 w-9 rounded-full" />
            </div>
        );
    }

    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => {
                    if (!expanded) {
                        setExpanded(true);
                        return;
                    }
                    setExpanded(false);
                    onOpenSettings();
                }}
                className={`flex h-9 items-center gap-2 overflow-hidden rounded-full border border-black/10 bg-[#FFFFF0] dark:bg-[#1f2023] text-black dark:text-white shadow-sm transition-all duration-300 ${
                    expanded ? "max-w-[calc(100vw-8rem)] pl-0 pr-3" : "w-9 justify-center"
                }`}
                aria-label={expanded ? "Open account settings" : "Show account"}
                aria-expanded={expanded}
                title={expanded ? "Open account settings" : identityLabel}
            >
                <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full">
                    {avatarUrl ? (
                        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                        <span className="font-mono text-xs font-bold text-[#082824] dark:text-white">
                            {identityLabel.slice(0, 1).toUpperCase()}
                        </span>
                    )}
                </span>
                {expanded && (
                    <span className="truncate text-[11px] font-semibold text-[#082824] dark:text-white">{identityLabel}</span>
                )}
            </button>
        </div>
    );
}

function LocalCustomerVaultRow({
    vault,
    apiKey,
    onRefresh,
}: {
    vault: any;
    apiKey: string;
    onRefresh: () => void;
}) {
    const [chargeAmount, setChargeAmount] = useState("1.50");
    const [loading, setLoading] = useState(false);
    const [reviewingCharge, setReviewingCharge] = useState(false);
    const usageRequestKey = useRef<string | null>(null);
    const usageInFlight = useRef(false);
    const [status, setStatus] = useState<{ text: string; type: "success" | "error" } | null>(null);

    const handleReportUsage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!apiKey) {
            setStatus({ text: "A newly revealed secret key is required for live usage reporting. Roll or create an API key and copy it while it is shown.", type: "error" });
            return;
        }

        if (!reviewingCharge) {
            setStatus(null);
            setReviewingCharge(true);
            return;
        }
        if (!chargeAmount || isNaN(Number(chargeAmount)) || Number(chargeAmount) <= 0) {
            setStatus({ text: "Invalid usage amount.", type: "error" });
            return;
        }

        if (usageInFlight.current) return;
        usageInFlight.current = true;
        usageRequestKey.current ||= crypto.randomUUID();

        setLoading(true);
        setStatus(null);

        try {
            const res = await fetchWithTransactionPin("/api/user/vault/report-usage", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`,
                    "x-request-id": usageRequestKey.current,
                },
                body: JSON.stringify({
                    /* The vault's own id, not the customer's address — this list is no longer told
                       whose deposit each row is. Scoped to the authenticated merchant server-side. */
                    vaultId: vault.id,
                    amountUsdc: chargeAmount
                })
            });

            const data = await res.json();
            if (res.ok && data.success) {
                setStatus({
                    text: `Usage charge accrued. Cycle total: ${formatUsdcMicros(data.accruedUsageUsdc)} USDC.`,
                    type: "success"
                });
                setReviewingCharge(false);
                usageRequestKey.current = null;
                onRefresh();
            } else {
                setStatus({ text: data.error || "Usage report failed.", type: "error" });
            }
        } catch (err: any) {
            if (err instanceof Error && err.name === "AbortError") return;
            setStatus({ text: err.message || "Failed to report usage.", type: "error" });
        } finally {
            usageInFlight.current = false;
            setLoading(false);
        }
    };

    const cycleStart = vault.cycleStart ? new Date(vault.cycleStart).toLocaleDateString() : "Not started";
    const owedMicros = microsToNumber(vault.owedUsdc);
    const isActive = Boolean(vault.active);

    return (
        <div className="flex flex-col gap-4 rounded-[24px] border border-black/10 bg-white hover:bg-black/[0.02] transition p-5 shadow-sm font-sans">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <div className="flex items-center gap-2">
                        {/* Email when the customer volunteered one at this merchant's own checkout,
                            otherwise the opaque deposit reference. Never the wallet address. */}
                        <p className={`text-sm sm:text-base font-bold text-[#082824] ${vault.payerEmail ? "break-words" : "font-mono break-all"}`}>
                            {vault.payerEmail || vault.reference || "Deposit"}
                        </p>
                        <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                            isActive ? "bg-emerald-500/10 text-emerald-700 border border-emerald-500/20" : "bg-red-500/10 text-red-600 border border-red-500/20"
                        }`}>
                            {isActive ? "Active" : "Inactive"}
                        </span>
                    </div>
                    <p className="text-xs text-black/50 mt-1">
                        Vault cycle start: <span className="text-black/80 font-medium">{cycleStart}</span>
                    </p>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <div>
                        <span className="text-xs font-bold text-black/60 uppercase tracking-wider block">Customer Balance</span>
                        <p className="text-base sm:text-lg font-black text-[#082824] mt-1">${formatUsdcMicros(vault.balanceUsdc)}</p>
                    </div>
                    <div>
                        <span className="text-xs font-bold text-black/60 uppercase tracking-wider block">Required Deposit</span>
                        <p className="text-base sm:text-lg font-black text-black/80 mt-1">${formatUsdcMicros(vault.commitUsdc)}</p>
                    </div>
                    <div>
                        <span className="text-xs font-bold text-black/60 uppercase tracking-wider block">Unbilled Usage</span>
                        <p className="text-base sm:text-lg font-black text-[#082824] mt-1">${formatUsdcMicros(vault.accruedUsageUsdc)}</p>
                    </div>
                    <div>
                        <span className="text-xs font-bold text-black/60 uppercase tracking-wider block">Overdue</span>
                        <p className={`text-base sm:text-lg font-black mt-1 ${owedMicros > 0 ? "text-red-600" : "text-black/80"}`}>${formatUsdcMicros(vault.owedUsdc)}</p>
                    </div>
                </div>
            </div>

            {/* Live usage accrual tool */}
            <form onSubmit={handleReportUsage} className="flex flex-col @[640px]/merchant:flex-row gap-3 @[640px]/merchant:items-end border-t border-black/10 pt-4">
                <label className="flex-1 space-y-1.5">
                    <span className="text-xs sm:text-sm font-bold text-[#082824]">Bill usage (USDC)</span>
                    <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        disabled={loading}
                        value={chargeAmount}
                        onChange={(e) => { setChargeAmount(e.target.value); setReviewingCharge(false); setStatus(null); usageRequestKey.current = null; }}
                        className="w-full max-w-xs bg-[#FFFFF0] border border-black/15 rounded-2xl px-4 py-2.5 text-black focus:outline-none focus:border-[#8AB4DB] transition text-sm sm:text-base font-mono disabled:opacity-50"
                        placeholder="1.50"
                    />
                </label>
                <button
                    type="submit"
                    disabled={loading}
                    className="px-6 py-2.5 bg-[#000000] hover:bg-black/85 disabled:opacity-50 text-xs sm:text-sm font-bold text-white rounded-full flex items-center justify-center gap-2 transition-all shadow-sm"
                >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 text-white" />}
                    {reviewingCharge ? "Confirm charge" : "Review charge"}
                </button>
            </form>

            {reviewingCharge && (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-xs sm:text-sm leading-relaxed text-amber-900">
                    This will add <strong>{Number(chargeAmount).toFixed(2)} USDC</strong> to the customer&apos;s live unbilled usage for this billing cycle. It is not a test. Review the customer address above before confirming.
                    <button type="button" onClick={() => setReviewingCharge(false)} className="mt-2 block font-bold uppercase tracking-wider text-[#082824] hover:underline">Back to edit</button>
                </div>
            )}

            {status && (
                <p className={`text-xs sm:text-sm font-bold tracking-wide ${
                    status.type === "success" ? "text-emerald-700" : "text-red-600"
                }`}>
                    {status.text}
                </p>
            )}
        </div>
    );
}
