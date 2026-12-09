---
name: pre-merge-check
description: Full pre-merge gate for SubScript. Run before merging ANY pull request, before merging branches together, or when the user asks "is this safe to merge", "check the open PRs", "check everything before I merge". Verifies every open PR plus local unpushed work against the 13 release questions (auth, checkout, deposits/withdrawals, subscriptions, merchant, vault/commit, one-time checkout, admin mobile, security) and ends in a YES / NO / NOT VERIFIED verdict table backed by evidence.
---

# Pre-merge check

The owner wants every answer below to be YES before anything merges. Your job is to find out
whether it really is YES, not to produce a YES.

## Ground rules (read first, these override everything else in this file)

1. **YES needs evidence.** A YES is only allowed when you can point to proof: a passing command
   with its output, a test name, a screenshot, a network response, or a file:line you read that
   shows the behaviour. "The code looks fine" is not evidence for a runtime flow.
2. **Three possible answers, never anything softer.** `YES` (proven), `NO` (broken, with the
   failure), `NOT VERIFIED` (you could not prove it, with the reason and what would prove it).
   Never write "probably", "should work" or "likely fine". NOT VERIFIED is an honest answer and
   it blocks the merge just like NO does.
3. **Do not merge.** This check reports. Merge only if every row is YES and the owner says
   "merge" in chat after seeing the report.
4. **Fix only with permission.** If you find a bug, report it first. Fix it only when the owner
   asks, then re-run every check that touches the fixed files.
5. **No real money, no production writes.** Arc mainnet is live and the production Supabase
   project (`jntqgoneegykgtiyvvge`) is mainnet. Never write to it, never run migrations against
   it, never send real USDC. Test against local Supabase (`supabase start`), the testnet project
   (`jkrlsjpsytzffwjpixue`) or Arc testnet. Read-only queries against prod are fine.
6. **No credentials.** You can't type passwords, complete Google sign-in on accounts.google.com,
   read a real inbox for an OTP, or approve a wallet signature. Test everything up to that
   boundary, then list the exact remaining click-through in the "Owner smoke test" section.
7. **Don't trust old results.** Re-run checks on the exact commit being merged. A green CI run on
   an older commit of the PR doesn't count.

## Phase 0: inventory (what is about to merge)

Run and record:

```bash
git fetch --all --prune
gh pr list --state open --json number,title,headRefName,baseRefName,isDraft,mergeable,reviewDecision,statusCheckRollup
git status
git log --oneline origin/main..HEAD
git stash list
git worktree list
```

Then for **each open PR** and for **the local branch** (committed-but-unpushed plus uncommitted):

- `gh pr diff <n> --name-only` / `git diff origin/main...HEAD --name-only` / `git diff --name-only`
- Tag every changed file with the flows it touches (use the flow map in Phase 2).
- Note any file changed by more than one PR. Those PRs conflict or interact: decide a merge
  order and test the combination, not each PR alone.
- Check for unrelated uncommitted work in the tree. It's normal here to have several features in
  flight at once. Nothing may be merged via `git add -A`; commits are scoped by file.
- Build a trial integration branch locally (never pushed) that merges every PR in the planned
  order onto `origin/main`, plus the local work. All later phases run on **that** branch as well
  as on each PR alone. Record every merge conflict and how it should be resolved.

## Phase 1: automated gates (must all pass on the integration branch)

These mirror `.github/workflows/quality.yml` and `e2e.yml`. Run each, capture pass/fail and the
failing output.

```bash
npm ci
npx prisma generate
npm run security:secrets
npm run typecheck
npm run lint
npm run test:security
node --test --test-isolation=none src/lib/auth/__tests__/session-persistence.test.mjs
npx tsx --test --test-concurrency=2 "src/lib/auth/__tests__/*.test.mjs" "src/lib/payments/__tests__/*.test.mjs" "src/lib/client/*.test.mjs" "src/lib/accounts/*.test.mjs" "src/lib/__tests__/dashboard-navigation.test.mjs"
npm run test:email
npm run test:admin
npm run test:kyc
npm run test:push
npm run test:docs
npm run test:network-claims
npm run test:contracts
npm run check:contracts
node --test scripts/__tests__/audit-production.test.mjs
npm run audit:production
npm run build            # applies migrations: only with a LOCAL or testnet DATABASE_URL
```

Browser suites (local Supabase running, app built):

```bash
npx playwright test --workers=1 --timeout=120000
npx playwright test --config tests/transaction-pin-playwright.config.ts
npx playwright test --config tests/admin-recovery-playwright.config.ts
npx playwright test --config tests/admin-responsive-playwright.config.ts
npx playwright test --config tests/mobile-nav-playwright.config.ts
npx playwright test --config tests/responsive-playwright.config.ts
npx playwright test --config tests/deposit-playwright.config.ts
npx playwright test --config tests/not-found-navigation-playwright.config.ts
npx playwright test --config tests/send-modal-pin-flow-playwright.config.ts
```

If a suite was already failing on `origin/main`, prove it (run it on main) and label it
pre-existing. Pre-existing failures still get reported; they just aren't blamed on the PR.

Also confirm GitHub CI is green on each PR's **head commit**: `gh pr checks <n>`.

## Phase 2: flow-by-flow verification

For every flow: (a) read the diff for files in that flow, (b) run the relevant tests,
(c) exercise it in the running app (`preview_start` with `subscript-dev`, or the built app),
checking the network responses and console, not just the screen. Test the happy path **and**
at least these failure paths: double-click/double-submit, refresh mid-flow, expired session,
wrong or missing input, insufficient balance, network error, and a second browser tab.

| # | Flow | Where it lives |
|---|------|----------------|
| 1 | Continue with Google | `src/app/api/auth/circle/google`, `src/app/auth/popup`, `src/app/signin`, `src/app/signup`, `src/app/api/auth/session` |
| 2 | Continue with email (OTP) | `src/app/api/auth/otp/send`, `src/app/api/auth/otp/verify`, `src/lib/email` |
| 3 | Sign up and sign in | `src/app/signup`, `src/app/signin`, `src/app/login`, `src/app/api/auth/{login,logout,session,check-account,register-role,nonce,verify-signature}` |
| 4 | Checkout (subscribe) | `src/app/subscribe/[planId]`, `src/app/api/intent`, `src/app/api/user/subscription/subscribe`, `contracts/SubScriptPSA.sol`, `contracts/SubScriptRouter.sol` |
| 5 | Deposit and withdrawal | `src/app/api/user/deposits`, `src/app/api/user/cctp/{deposit,withdraw,intent,scan,status}`, `src/app/api/user/onramp`, `src/app/api/user/wallet/send`, `src/app/api/user/vault/withdraw`, `src/app/api/keeper/cctp` |
| 6 | Subscriptions: pause, resume, upgrade, downgrade, cancel, change | `src/app/api/user/subscription/*`, `src/app/api/v1/subscriptions`, `src/app/api/cron/{billing,customer-billing,reconcile}`, `src/lib/subscriptions` |
| 7 | Merchant backend | `src/app/api/merchant/*`, `src/app/dashboard/page.tsx`, `src/app/api/webhooks/*`, `src/app/api/v1/*`, `src/app/api/keys`, `src/lib/merchants` |
| 8 | Vault and commit | `src/app/api/user/vault/*`, `src/app/api/user/commit/*`, `src/app/commit/[merchantAddress]`, `src/app/api/keeper/{vault-draw,vault-topup}`, `src/app/api/cron/vault-commit-recovery`, `contracts/SubScriptVault.sol` |
| 9 | One-time checkout | `src/app/pay/[id]`, `src/app/api/payment-links/*`, `src/app/api/intent/*`, `src/app/api/receipts` |
| 10 | Admin on mobile | `src/app/admin`, `src/app/api/admin/*`, `tests/admin-responsive.spec.ts` |

What "works" means for each:

1. **Google**: the button starts the flow, the popup or redirect returns, a session cookie is set,
   the right dashboard loads (merchant vs user), a brand-new Google account creates exactly one
   user and one wallet, a returning account reuses its wallet, and cancelling the popup leaves a
   usable page.
2. **Email OTP**: the send route rate-limits, the code expires, a wrong code fails without
   revealing whether the email exists, a used code can't be reused, and the verify route creates
   or reuses exactly one account.
3. **Sign up / sign in**: new and returning users land on the correct dashboard, role selection
   sticks, logout really clears the session (protected API returns 401 afterwards), and the
   session survives a reload.
4. **Checkout**: price shown equals amount charged, the subscription row is created keyed by
   `(contract_address, subscription_id)`, the merchant gets its webhook, a receipt is issued, and a
   double-submit can't charge twice.
5. **Deposit / withdrawal**: balances update once (no double credit on retry), withdrawal limits,
   PIN/step-up and holds apply, failed transfers don't debit, and the server-side guard blocks
   withdrawals the gas route can't cover. Do **not** add that guard to CCTP register (it runs
   after the burn).
6. **Subscriptions**: every action changes on-chain state and DB state together, fires the right
   merchant webhook, can't be done on someone else's subscription, and the billing cron charges
   the right amount on the right date after each change (pause skips, resume restarts, upgrade
   and downgrade prorate as designed). Credit equals value actually paid.
7. **Merchant**: plans, promotions, API keys, webhooks, payroll, dunning and payouts work, and
   merchants see amounts, never customer identities (the three session routes strip identity;
   API-key routes are the documented exception).
8. **Vault / commit**: commit, top-up, auto-top-up, usage draw, halt, rotate, reclaim and withdraw
   all work, the spend cap can't be exceeded, the kill switch stops draws, and recovery picks up a
   commit that was debited but not recorded.
9. **One-time checkout**: the link loads for a logged-out buyer, pays once, shows a receipt,
   auto-returns to the merchant only for merchant-initiated arrivals, and an expired or malformed
   link 404s without leaking internal errors.
10. **Admin on mobile**: at 375px and 768px wide every admin page renders with no horizontal
    overflow, every table and action is reachable, modals fit the screen, and non-admins get
    `AdminUnavailable`, never data. Run `tests/admin-responsive.spec.ts` and also look at it with
    `resize_window` preset `mobile`.

## Phase 3: security review (every PR, every changed route)

For each changed API route or server action, confirm and cite file:line:

- **AuthN**: the route rejects a missing or expired session.
- **AuthZ / IDOR**: it checks the caller owns the resource. Try another user's id.
- **Admin**: admin routes check the admin tier server-side; root tier comes only from env.
- **Input**: every body/query value is validated (type, range, length); amounts can't be negative,
  zero where it matters, or exceed limits; no string-built SQL.
- **Money paths**: idempotency key or DB constraint stops double spend; amounts use integer base
  units, never floats; on-chain payments are verified by the contract event, never by `tx.to` /
  `tx.from` (Circle SCA wallets go through 4337).
- **Secrets**: no keys, private keys or tokens in code, logs, client bundles or `NEXT_PUBLIC_*`.
- **Errors**: responses never echo stack traces or internal error text.
- **Rate limits** on auth, OTP, checkout and anything that costs gas.
- **Webhooks**: inbound signatures verified, outbound signed, replay-safe.
- **RLS**: every new table has RLS on, with policies that match the access pattern. Run the
  Supabase security advisors against the testnet project.
- **Gas sponsorship**: only merchant commerce is sponsored; user sends/withdrawals stay
  fee-recovery (`src/lib/sponsor/policy.ts`).
- **Dependencies**: `npm run audit:production` has no high or critical advisories.
- Then run the `security-review` skill on the integration branch's diff against `origin/main`.

## Phase 4: database, contracts, config

- **Migrations**: every new file in `supabase/migrations` has a unique timestamp prefix (two
  sharing one builds locally but breaks `supabase start` in CI). Each is idempotent and
  re-runnable. They apply cleanly to a fresh local DB *and* to a copy of current schema. Note any
  data backfill and any lock-heavy change on a big table.
- **Prisma**: `schema.prisma` matches the migrations; `prisma generate` was re-run.
- **Contracts**: if a `.sol` file changed, `npm run test:contracts` passes, storage layout is
  upgrade-safe for proxies, and the report says which deploy or upgrade the merge needs. A PSA
  redeploy restarts subscription ids at 1, so the `contract_address` column DEFAULT must move with
  it.
- **Env vars**: list every new or renamed env var and whether it exists in Vercel for Production
  and Preview (`vercel env ls`). A merge that needs an env var nobody set is a NO.
- **Schedulers**: sub-daily jobs live in GitHub Actions (`.github/workflows/keepers.yml`), not
  Vercel cron. Check any new cron or keeper is wired in the right place.

## Phase 5: known traps in this repo

- The tree lives in OneDrive: edits can silently revert and files are CRLF. Re-read any file you
  changed before you claim it's fixed.
- Only `tailwind.config.js` and `postcss.config.js` are live; edits to the `.ts`/`.mjs` twins do
  nothing.
- Dark mode is wired through the override layer at the bottom of `globals.css`. A light-mode rule
  with no dark override leaks into dark mode. Check changed UI in both themes.
- Worktree builds need `next build --webpack`.
- `.claude/worktrees` dirs can be stale; make sure you're testing the branch you think you are.

## Phase 6: the report

Write the report in this exact shape. Keep it short and factual.

```
## Pre-merge report: <date>, integration of <PR list + local branch> on <commit sha>

Merge order: #A → #B → local
Conflicts: <none | file: how to resolve>

| # | Question | Answer | Evidence / reason |
|---|----------|--------|-------------------|
| 1 | Does continue with Google work? | YES / NO / NOT VERIFIED | ... |
| 2 | Does continue with email work? | | |
| 3 | Do sign up and sign in work? | | |
| 4 | Does checkout work? | | |
| 5 | Do deposit and withdrawal work? | | |
| 6 | Do subscriptions, pause, resume, upgrade and the rest work? | | |
| 7 | Does the merchant backend work? | | |
| 8 | Do vault and commit work? | | |
| 9 | Does one-time checkout work? | | |
| 10 | Does admin work on mobile? | | |
| 11 | Do the automated gates all pass? (Phase 1) | | |
| 12 | Is everything secure? (Phase 3) | | |
| 13 | Is the backend of every open PR and the local work safe to merge? (Phases 0 + 4) | | |

### Problems found
<numbered, most severe first: what breaks, how to reproduce, file:line, which PR caused it>

### Needs to happen before or right after merge
<migrations to apply, env vars to set, contracts to deploy/upgrade, in order>

### Owner smoke test (things only a human can click through)
<a short numbered list, e.g. "Sign in with a fresh Google account on the preview URL", with the
exact URL and what a pass looks like>

### Verdict
SAFE TO MERGE  (only if rows 1–13 are all YES)
or
DO NOT MERGE: <the rows that aren't YES>
```

If a row isn't YES, say so plainly. The owner asked for all YES; giving them a YES that isn't
true is the one outcome worse than a NO.

Finally, per `AGENTS.md`, log any blocker you found in the Live Progress Log of
`docs/mainnet/README.md` (section 9.2).
