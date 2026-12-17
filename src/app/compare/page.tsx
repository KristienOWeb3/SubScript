import type { Metadata } from "next";

function normalizePublicUrl(value: string | undefined) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.hostname === "subscriptonarc.com") {
      url.hostname = "www.subscriptonarc.com";
    }
    return url.origin;
  } catch {
    return value;
  }
}

const appUrl = normalizePublicUrl(process.env.NEXT_PUBLIC_APP_URL) || "https://www.subscriptonarc.com";

const comparisons = [
  {
    name: "SubScript vs Stripe",
    answer:
      "Stripe is built around cards and fiat settlement. SubScript is built for USDC checkout, recurring and usage-based payments, sponsored flows, Arc receipts, and wallet-based customer journeys.",
  },
  {
    name: "SubScript vs Coinbase Commerce",
    answer:
      "Coinbase Commerce focuses on crypto checkout. SubScript also supports recurring and usage-based billing, merchant intent IDs, signed webhook fulfillment, prepaid balances, payment links, and Arc memo receipts.",
  },
  {
    name: "SubScript vs manual USDC invoices",
    answer:
      "Manual invoices require merchants to reconcile wallet addresses and transaction hashes. SubScript gives each checkout a structured intent, hosted payment page, signed webhook, and readable receipt record.",
  },
  {
    name: "SubScript vs custom smart contract billing",
    answer:
      "Custom billing contracts give teams control but require security, checkout UX, webhook delivery, receipt indexing, and wallet onboarding work. SubScript packages those operations into a hosted payment platform.",
  },
  {
    name: "SubScript vs local & dollar bank cards",
    answer:
      "Local naira and dollar cards are often declined on cross-border charges and can hit bank-imposed per-transaction or daily limits that block a payment outright. SubScript settles in USDC on Arc, so payments aren't gated by card networks or those bank-set card limits, and they can be funded straight from a local bank transfer at a transparent flat 1% merchant fee.",
  },
  {
    name: "SubScript vs card-based subscription billing",
    answer:
      "Card subscriptions fail for reasons the customer never chose: a decline, an expired card, or a bank limit on foreign spending. Merchants then pay for retry and recovery tools, and card networks charge fees when retries go past their limits. SubScript has no card on file to decline or retry. The customer approves each payment, or a capped approval they can revoke, and USDC moves from their wallet. A renewal can still miss if the wallet is short, so SubScript reminds the customer three days before each renewal.",
  },
];

const cardFailureFacts = [
  {
    figure: "$129B",
    label: "what failed payments could cost subscription companies in 2025",
    source: "Recurly, 2024",
    href: "https://www.recurly.com/press/failed-payments-could-cost-subscription-companies-more-than-129-billion-in-2025-us",
  },
  {
    figure: "4 in 5",
    label: "failed subscription payments that are not the customer's fault",
    source: "PYMNTS and Flex Pay survey, May 2023",
    href: "https://www.pymnts.com/subscription-commerce/2023/80percent-of-failed-subscription-payments-not-the-customers-fault/",
  },
  {
    figure: "$1,000",
    label: "per quarter: GTBank's cap on international spending with a standard naira card",
    source: "Nairametrics, July 2025",
    href: "https://nairametrics.com/2025/07/04/gtb-uba-resume-international-transactions-on-naira-cards-with-varying-spending-limits",
  },
];

const cardFailurePoints = [
  {
    title: "Declines and bank limits",
    body: "In 2022 Nigerian banks cut naira cards' foreign spending to as little as $20 to $50, and dollar subscription renewals were declined. Limits still apply today. A USDC payment from a wallet is not subject to those card limits.",
  },
  {
    title: "Retry fees",
    body: "Visa charges $0.10 per domestic and $0.25 per cross-border retry past its limit, and Mastercard charges $0.50 per extra retry in the US. With no card to retry, SubScript adds none of these.",
  },
  {
    title: "Recovery tooling",
    body: "Winning back failed card payments is a paid product. Stripe Billing, for example, charges 0.7% of billing volume on its pay-as-you-go plan. SubScript removes the card failures those tools exist to recover.",
  },
];

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${appUrl}/compare#webpage`,
      url: `${appUrl}/compare`,
      name: "SubScript Protocol Comparisons",
      description:
        "Compare SubScript Protocol with Stripe, Coinbase Commerce, manual USDC invoices, custom smart contract billing, local bank cards, and card-based subscription billing.",
    },
    {
      "@type": "ItemList",
      "@id": `${appUrl}/compare#comparisons`,
      itemListElement: comparisons.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        description: item.answer,
      })),
    },
    {
      "@type": "FAQPage",
      "@id": `${appUrl}/compare#faq`,
      mainEntity: comparisons.map((item) => ({
        "@type": "Question",
        name: item.name,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
  ],
};

export const metadata: Metadata = {
  title: "SubScript Protocol Comparisons",
  description:
    "Compare SubScript with Stripe, Coinbase Commerce, manual USDC invoices, and custom smart contract billing for programmable USDC payments on Arc.",
  alternates: {
    canonical: "/compare",
  },
  keywords: [
    "SubScript vs Stripe",
    "SubScript vs Coinbase Commerce",
    "USDC payment infrastructure",
    "stablecoin payments comparison",
    "crypto checkout comparison",
    "Web3 payment infrastructure",
  ],
};

export default function ComparePage() {
  return (
    <main className="min-h-screen bg-[#FFFFF0] text-[#111827]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <section className="border-b border-black/10 px-6 py-20 sm:px-10 lg:px-16">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-[#2775CA]">
            Comparisons
          </p>
          <h1 className="mt-5 max-w-4xl text-4xl font-semibold tracking-tight sm:text-6xl">
            How SubScript compares to existing payment tools
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-black/70">
            SubScript is not a card processor or a bare wallet transfer flow. It
            is a USDC-native payment platform for checkout, recurring and
            usage-based billing, sponsored payments, signed webhooks, prepaid
            balances, and Arc Network receipts.
          </p>
        </div>
      </section>

      <section className="px-6 py-14 sm:px-10 lg:px-16">
        <div className="mx-auto max-w-5xl overflow-hidden rounded-lg border border-black/10 shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-white/60 text-[#111827]">
              <tr>
                <th className="p-4 font-semibold">Question</th>
                <th className="p-4 font-semibold">Answer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {comparisons.map((item) => (
                <tr key={item.name} className="bg-white/60 align-top">
                  <td className="w-1/3 p-4 font-semibold text-[#2775CA]">
                    {item.name}
                  </td>
                  <td className="p-4 leading-7 text-black/70">{item.answer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        id="failed-card-payments"
        className="border-t border-black/10 px-6 py-14 sm:px-10 lg:px-16"
      >
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-[#2775CA]">
            Failed card payments
          </p>
          <h2 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
            Card subscriptions fail for reasons your customer never chose
          </h2>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-black/70">
            A card renewal can be declined, blocked by a bank limit on foreign
            spending, or lost to an expired card. Most of those failures are
            not the customer deciding to leave. SubScript has no card on file,
            so none of them apply.
          </p>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {cardFailureFacts.map((fact) => (
              <article
                key={fact.figure}
                className="rounded-lg border border-black/10 bg-white/60 p-6 shadow-sm"
              >
                <p className="text-3xl font-semibold text-[#2775CA]">{fact.figure}</p>
                <p className="mt-2 leading-7 text-black/70">{fact.label}</p>
                <a
                  href={fact.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-xs text-black/50 underline underline-offset-2 hover:text-[#2775CA]"
                >
                  {fact.source}
                </a>
              </article>
            ))}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {cardFailurePoints.map((point) => (
              <article
                key={point.title}
                className="rounded-lg border border-black/10 bg-white/60 p-6 shadow-sm"
              >
                <h3 className="text-lg font-semibold">{point.title}</h3>
                <p className="mt-3 leading-7 text-black/70">{point.body}</p>
              </article>
            ))}
          </div>

          <article className="mt-4 rounded-lg border border-black/10 bg-white/60 p-6 shadow-sm">
            <h3 className="text-lg font-semibold">What SubScript does not remove</h3>
            <p className="mt-3 leading-7 text-black/70">
              The customer still approves each payment, or a capped approval
              for a plan that they can revoke at any time, and their wallet
              needs enough USDC when a renewal comes due. If it is short, the
              renewal does not go through. That is why SubScript sends the
              customer a reminder three days before each renewal. SubScript
              does not promise zero missed payments. It removes the failures
              that come from the card system and leaves the choice to pay with
              the customer.
            </p>
          </article>
        </div>
      </section>

      <section className="border-t border-black/10 px-6 py-14 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2">
          <article className="rounded-lg border border-black/10 bg-white/60 p-6 shadow-sm">
            <h2 className="text-xl font-semibold">When SubScript is a strong fit</h2>
            <p className="mt-3 leading-7 text-black/70">
              Use SubScript when your product needs stablecoin checkout,
              recurring or usage-based billing, sponsored payments,
              webhook-driven fulfillment, no-code payment links, or prepaid
              balances on Arc Network.
            </p>
          </article>
          <article className="rounded-lg border border-black/10 bg-white/60 p-6 shadow-sm">
            <h2 className="text-xl font-semibold">When another tool may fit</h2>
            <p className="mt-3 leading-7 text-black/70">
              Use a traditional processor when you only need card payments, tax
              remittance, and fiat bank settlement. Use bare wallet transfers
              only when you do not need structured checkout or fulfillment.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
