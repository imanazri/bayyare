# Decisions log

Deviations from and clarifications of `docs/PLAN.md`. **Where they conflict, this file wins.**
Append new entries at the bottom. Format: date, decision, why, consequences.

---

## 2026-12-05 — Deploy on Cloudflare Workers, not Vercel
- **Why:** team preference / existing Cloudflare account.
- **Consequences:** Code runs in workerd, not Node. Use fetch-based clients only. Reconciliation runs from a Workers **Cron Trigger** (`scheduled()` in `src/worker/index.ts`), not Vercel cron. Secrets are set with `wrangler secret put`. Env names in PLAN §8 stay the same.

## 2026-12-05 — Vite + React SPA + Hono API in one Worker, instead of Next.js
- **Why:** PLAN §8 says Next.js is a default, not a hard requirement. The app needs a server for secrets, Privy token checks, quotes, verification and cron, but it doesn't need SSR. Running one Worker with static assets plus Hono is the lightest Workers-native setup: one deploy, no adapter layer.
- **Consequences:** `@cloudflare/vite-plugin` builds both halves. `wrangler.jsonc` → `assets.run_worker_first: ["/api/*"]` and `not_found_handling: "single-page-application"`. Client routing uses `react-router` in declarative mode. API routes follow PLAN §12 under `/api`. Public invoice links have no SSR previews (acceptable for MVP).

## 2026-12-05 — bun as package manager and script runner
- **Consequences:** use `bun install`, `bun add` and `bun run <script>`. Tests use **vitest** through `bun run test`, not `bun test`, because they must run inside workerd via `@cloudflare/vitest-plugin`.

## 2026-12-05 — `@solana/kit`, not `@solana/web3.js` v1 / `@solana/pay`
- **Why:** Privy's Solana peer deps are kit-based (`@solana/kit`, `@solana-program/token|system|memo`). web3.js v1 is legacy and heavy in Workers.
- **Consequences:** Solana Pay *conventions* are kept: a unique reference pubkey is added as a read-only, non-signer account on the transfer instruction and found with `getSignaturesForAddress(reference)`. The `@solana/pay` package isn't used.

## 2026-12-05 — Verify Privy tokens with `jose`, not `@privy-io/server-auth`
- **Why:** the server SDK targets Node. `jose` runs natively in Workers.
- **Consequences:** `src/worker/adapters/privy/verify-token.ts` checks ES256 tokens against Privy's JWKS, with the issuer and audience checked. Re-confirm the exact JWKS URL, issuer and claims against docs.privy.io in Phase 0.

## 2026-12-05 — Secrets declared in `wrangler.jsonc` → `secrets.required`
- **Consequences:** `bun run cf-typegen` types them on `Env` without a `.dev.vars` file. Local dev warns when one is missing. Tests inject inert placeholders in `vitest.config.ts`.

## 2026-12-06 — CoinGecko integration (Phase 0 spike A)
- **Fiat list = `/simple/supported_vs_currencies` ∩ ISO 4217 active fiat** (`src/shared/currencies/iso4217.ts`, 155 codes, ISO minor units). It currently yields 45 currencies. Dropped: crypto, `xau`/`xag`, `xdr`, `bits`/`sats`, and the withdrawn `vef`. ISO minor units are used, not CLDR display digits (e.g. IDR/HUF = 2).
- **Open question:** the CoinGecko docs list about 34 more fiat currencies (KHR, COP, KES, BGN, and others) that `/simple/price` accepts but the list endpoint doesn't return. They're excluded for now, per PLAN §4 ("currencies returned by CoinGecko"). Adding them would be a static extra allowlist.
- **Caching:** the fiat list is stored in the KV binding `CACHE` (fresh for 1 h, kept as last-known-good after API failures). If KV is empty and the API is down, a bundled snapshot is used (`snapshot.ts`). Prices use a per-isolate 30 s memo that matches CoinGecko's `max-age=30`. No Cache API, because it's a no-op on `*.workers.dev`.
- **Prices** are requested with `precision=full` + `include_last_updated_at=true` and converted to decimal strings using the shortest round-trip form. Missing, nonpositive and timestamp-less prices are rejected (502). An upstream failure returns 503 and is never substituted. Stale prices are flagged (`stale`), and quotes must refuse them.
- **User-Agent required:** CoinGecko returns 403 for requests without a descriptive User-Agent, and Workers `fetch` sends none, so the adapter sets a generic one.
- **The team key is a Pro key**, so `COINGECKO_API_TIER=pro` (pro-api.coingecko.com + `x-cg-pro-api-key`). Sending a Pro key to the Demo root returns **400** "change your root URL to pro-api". If you see that error, the tier setting is wrong. Verified live on 2026-12-06 through `/api/currencies` and `/api/prices`.
- **No key = keyless mode** (dev only). It's throttled hard per IP and returns 429 after a few rapid calls.

## 2026-12-06 — Devnet RPC + USDC mint verified (Phase 0, read-only)
- `SOLANA_RPC_URL` genesis hash = `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG` (Devnet).
- `USDC_MINT` `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`: initialized mint, **6 decimals**, owned by the classic Token Program (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`), mint authority `GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz`. **Confirmed 2026-12-06:** test USDC from Circle's faucet (faucet.circle.com, Solana Devnet) arrives on this mint.
- The public Devnet RPC is fine for one-off reads. Use a dedicated provider (Helius) for the app and the reconciliation cron.
- **Helius Devnet RPC verified** (`devnet.helius-rpc.com`): `getHealth` ok, Devnet genesis hash, `getAccountInfo` (jsonParsed) and `getSignaturesForAddress` at `finalized` both work, ~0.7 s per call from this machine.

## 2026-12-06 — Privy configuration verified (Phase 0)
- The app uses Google login, plus Solana embedded wallets created on login (`users-without-wallets`). Ethereum wallets are off. Wallet mode is `user-controlled-server-wallets-only` (TEE execution, wallets owned by the user when the client SDK creates them).
- **`PRIVY_APP_SECRET` is a read-only secret.** The server only verifies tokens (public JWKS, no secret needed) and looks users up (`GET`). It never creates wallets or signs. Privy rejects writes with 403 "requires a full access app secret". If a future feature needs writes (e.g. on-ramp), create a separate, scoped full-access secret.
- JWKS at `https://auth.privy.io/api/v1/apps/<APP_ID>/jwks.json` serves ES256 / P-256 keys, which matches the `jose` plan.
- Allowed origins are left empty for local dev (no restriction). Set exact origins before deploying (Privy blocks generic `*.workers.dev` patterns).

## 2026-12-06 — Login spike (Phase 0 spike B)
- **`requireSession`** verifies the Privy access token: jose `jwtVerify` against the app's remote JWKS, ES256, `iss=privy.io`, `aud=PRIVY_APP_ID`, `sub` must be `did:privy:*`. Keys are cached per isolate, so rotation needs no redeploy. **`requireAuth`** (`requireSession` plus the `app_users` mapping) arrives with the Nhost spike, and owner-scoped routes must use it.
- **The wallet address comes from Privy's server API** (`GET /v1/users/{did}`, read-only secret), never from the client. Only `linked_accounts` entries with `type=wallet`, `chain_type=solana` and `wallet_client_type=privy` count as the embedded wallet.
- **`GET /api/me`** returns the identity, the embedded wallet (or `null` while Privy is still creating it, in which case the client polls every 2 s) and the Devnet SOL/USDC balances (decimal strings, `confirmed` commitment, best effort).
- The client logs in with Google only (`walletChainType: solana-only`, Ethereum wallet creation off). The dashboard still allows email and external wallets, but the client config doesn't offer them.
- **Open:** the main client chunk is about 710 KB (217 KB gzip), mostly the Privy SDK. Lazy-load or split it before demo day if mobile load time hurts.
- Login methods are now **Google + email**, so demo payers without Google can use an email code (user decision, 2026-12-06).
- Real-phone testing uses a **Cloudflare quick tunnel** (`cloudflared tunnel --url http://localhost:5199`), because Privy's embedded wallet needs a secure (HTTPS) context. `vite.config.ts` allows `.trycloudflare.com` for dev only. Quick-tunnel URLs change on every start.

## 2026-12-06 — Nhost endpoints (from docs.nhost.io)
- GraphQL endpoint: `https://<subdomain>.graphql.<region>.nhost.run/v1`. The Hasura console/metadata endpoint is `https://<subdomain>.hasura.<region>.nhost.run`.
- The admin secret is the project's GraphQL engine admin secret (`HASURA_GRAPHQL_ADMIN_SECRET`, exposed as the system env var `NHOST_ADMIN_SECRET`), sent as the `x-hasura-admin-secret` header. Find it under Dashboard → Settings → Secrets (or Environment Variables).
- **Login spike verified end to end (2026-12-06):** Google login on a real phone through the quick tunnel created one embedded Solana wallet. Re-login reused it (no duplicates, no Ethereum wallet). Faucet funds (5 SOL, 20 USDC) showed on Home through `/api/me`.

## 2026-12-06 — Devnet transfer spike (Phase 0 spike C)
- **The server builds, the user signs, the server broadcasts.** `POST /api/transfers/prepare` builds an unsigned v0 tx: `CreateAssociatedTokenIdempotent` for the recipient, plus `TransferChecked` on `USDC_MINT` with the reference attached as a read-only account. The client signs with Privy `useSignTransaction`. `POST /api/transfers/submit` rejects anything whose message bytes differ from what was prepared, then broadcasts through Helius. `POST /api/transfers/status` finds the tx **by reference** at `finalized` and runs `verifyUsdcTransfer` (success, reference present, sender signed and debited, recipient ATA credited with the right mint and owner, exact amount, otherwise `review`).
- **Signing UI uses the public Devnet RPC** (`config.solana.rpcs`), so the Helius key never reaches the browser.
- **Reference = 32 random bytes as an address.** It's not a keypair, and it needn't be on-curve, since it's only ever a read-only non-signer key.
- Balance checks happen before signing: USDC ≥ amount, and SOL ≥ fee buffer + rent (when the recipient's token account must be created).
- Intents live in KV (`transfer-intent:v1:<reference>`, 1 h TTL) for the spike. Phase 2 replaces them with the `quotes`/`payments` tables and the atomic settlement function.
- **Testing gotcha:** vitest resolves `@solana/assertions`' browser build, which throws unless `isSecureContext` is set. Production resolves the `workerd` build, which doesn't check. `src/test-setup.ts` sets `isSecureContext = true` (workerd is a secure server context).
- The test plan was verified by simulating a built transfer on Devnet (`sigVerify: false`): ATA creation + TransferChecked with the reference attached succeeded, using 13,698 CU.

## 2026-12-06 — Nhost connectivity verified (Phase 0 spike D, part 1)
- Project region `ap-southeast-1` (Singapore). The GraphQL endpoint `https://<subdomain>.graphql.ap-southeast-1.nhost.run/v1` answers.
- **The admin secret is a custom 64-char random value**, set in Dashboard → Settings → Secrets → `HASURA_GRAPHQL_ADMIN_SECRET`. Gotcha: the Environment Variables page shows `NHOST_ADMIN_SECRET` as the *template reference* `{{ secrets.HASURA_GRAPHQL_ADMIN_SECRET }}`, not the value.
- Admin queries work (51 root fields: Nhost's built-in auth/storage only, no app tables yet). A wrong secret is rejected. Anonymous introspection exposes only `no_queries_available`.
- Next: `nhost init`/link, the first `app` schema migration (`app_users`), Hasura metadata with no anon/user permissions, and `requireAuth` (Privy DID → `app_users.id`).

## 2026-12-06 — Nhost schema + requireAuth (Phase 0 spike D, part 2)
- `nhost init` + `nhost link` done (project in ap-southeast-1). The CLI's `init --remote` needs **Docker** to dump migrations and metadata, and Docker isn't installed. So migrations are hand-written, idempotent SQL in `nhost/migrations/default/`, applied through the Hasura `run_sql` API, and `scripts/nhost-export-metadata.ts` (`bun run nhost:metadata`) mirrors the hosted metadata into `nhost/metadata/` (v3 format). If the Nhost Git integration is connected later, the idempotent migrations re-apply safely.
- `nhost init` overwrote `.gitignore` and generated `functions/` and `nhost/emails/`. The `.gitignore` was restored with `.nhost/` + `.secrets` appended, and the generated folders were removed (Nhost Functions and Auth are out of scope).
- First table: `app.app_users` (uuid id, unique `privy_user_id` checked as `did:privy:%`, unique nullable `wallet_address` (base58 check), `email`, `business_name`, `billing_details jsonb`, `reporting_currency` lowercase 3 letters default `usd`, timestamps with an `updated_at` trigger). Tracked with GraphQL name `app_users`, **no role permissions**. Verified: admin CRUD works, a bad DID hits the check constraint, and anonymous / `user` role requests get `field 'app_users' not found`.
- **`requireAuth`** = `requireSession` + `ensureAppUser` (find by DID, else `insert ... on_conflict do nothing`, then re-read on a race). Verified live, including two concurrent first logins resolving to one row. One Hasura round trip per authed request (no memo yet). Nhost failures return 503 `account_unavailable`, and only Hasura error *codes* are logged.
- `/api/me` now uses `requireAuth` and syncs the Privy-verified wallet/email into `app_users` (never clearing a stored wallet). The transfer spike routes still use `requireSession`.

## 2026-12-06 — Devnet transfer verified end to end (Phase 0 spike C done)
- On a real iPhone: prepare → Privy approval sheet → submit → finalized. Two 0.5 USDC transfers (`4JrPqrHH…`, `5H4Adi3a…`) went from the main test wallet to the second test account, and the balances moved 20 → 19 and 0 → 1. Running `verifyUsdcTransfer` on the finalized tx gives `verified` (500000 base units, reference present, right mint, recipient ATA and owner).
- **Bug fixed:** the UI stayed on "waiting for finality" because the status polling loop inside the submit handler stopped after one call. Polling now runs as a TanStack query (`["transfer-status", reference]`, every 3 s until a terminal status) with a "Check now" fallback.
- **Gotcha fixed:** form fields under 16px make iOS Safari zoom on focus and stay zoomed, which clipped Privy's bottom sheet. All `input`/`select`/`textarea` elements are now at least 16px (unlayered rule in `styles.css`). Don't disable pinch zoom.
- One earlier attempt failed preflight ("Transaction simulation failed", 502, nothing sent). The submit path now logs the simulation logs and error so the next one can be diagnosed.

## 2026-12-06 — Phase 1: business foundation
- **Schema** (`1765008100000_create_contacts_invoices`, `1765008200000_lock_issued_invoice_items`): `app.contacts`, `app.invoices` (both directions, one model), `app.invoice_items`. Tracked as `contacts` / `invoices` / `invoice_items` with relationships `invoices.contact`, `invoices.items`, `invoices.owner`, `invoice_items.invoice`. **No role permissions** on any of them.
- **The DB enforces the issue freeze.** Triggers reject item inserts, updates and deletes unless the parent invoice is a draft, and reject changes to amounts, currency, recipient, token, contact, direction or owner once an invoice leaves draft. Hasura reports these as `permission-error` with the trigger message. Verified live against hosted.
- **Hasura `stringifyNumericTypes` switched to `true`** (`nhost/nhost.toml`, applied with `nhost config apply --subdomain …`). The Nhost default was `false`, which serialises `numeric` as JSON numbers and loses precision. The invoices adapter refuses JSON numbers for numeric columns.
- **Numbering:** `INV-0001` for receivables and `BILL-0001` for payables, sequential per user: the count plus one, retrying on a unique-constraint collision. A payable also stores the supplier's own number in `external_bill_ref`.
- **Issuing** (draft → open) freezes the USDC `recipient_wallet` (the owner's Privy wallet for receivables, the supplier contact's wallet for bills), `contact_snapshot` and `business_snapshot`. Receivables get a 256-bit base64url `public_token`. Requirements: a total above zero, plus a business name and wallet (receivables) or a supplier wallet (bills). Voiding is open → void. Only drafts can be deleted. A contact with invoices can't be deleted (409).
- **Public view:** `GET /api/public/invoices/:token` checks the token shape before touching the DB, shows only issued receivables, and returns a minimal DTO (no ids, owner or contact email/address). It's rate-limited by the Workers **Rate Limiting binding** `PUBLIC_RATE_LIMITER` (30/min per IP per bucket), per location and eventually consistent.
- `requireAuth` now also puts the request's Nhost client on `c.var.db`.
- **Gate verified live (2026-12-06):** a script ran 36 checks against hosted Nhost with two users. Bob gets 404 on every read, update, issue and delete of Alice's contacts and invoices, and can't invoice with Alice's contact. Server totals match (JPY/KWD rounding, discount before tax), large values keep precision, snapshots hold after contact edits, and the DB triggers block tampering. The test rows were deleted afterwards. Route tests cover the same rules with a scripted Hasura (`src/worker/test/harness.ts`).
- **Gotchas:**
  - Bun scripts that import worker code need `--tsconfig-override=tsconfig.worker.json` for the `@shared` alias.
  - The auth middleware caches the JWKS per isolate, so route tests share one signing key per file.
  - `Intl.NumberFormat.format` gets the decimal **string** (exact), and TS's lib typing needs a cast for that overload.

## 2026-12-06 — Phase 2: payment engine
- **Schema** (`1765008300000_create_quotes_payments`): `app.quotes` (immutable except `status`, enforced by trigger) and `app.payments` (signature unique; `EXTERNAL_TRANSFER` ⇔ no invoice; once set, the valuation can never change). Both tracked with no role permissions. **`app.settle_payment(...)`** is tracked as an admin-only mutation. It locks the invoice, inserts idempotently by signature, then marks the invoice and quote paid or flags `review` (`late`, `underpaid`, `overpaid`, `invoice_already_paid`, `invoice_<status>`). A second payment on a paid invoice is recorded as review, and the invoice stays paid.
- **Routes:**
  - `POST /api/public/invoices/:token/quote` (customer, rate-limited)
  - `POST /api/invoices/:id/quote` (owner, bills only)
  - `POST /api/payments/prepare|submit` (Privy session; a customer needs no business profile; bills only by their owner)
  - `POST /api/payments/verify` (public, rate-limited; re-checks the chain by reference)
- **Quotes:**
  - `ceil(total / price, 6 dp)` from a fresh `/simple/price`. Refused when the price is stale or CoinGecko is down (no substitution), or when USDC/USD is outside `[USDC_DEPEG_MIN, USDC_DEPEG_MAX]`.
  - Expire after `QUOTE_TTL_SECONDS`. A new quote supersedes the older active ones.
  - Quoting is blocked while a submitted payment for the invoice is in flight (KV marker, 180 s).
- **Payer rules:** a receivable can be paid from **any** wallet (the verifier's sender check is optional and it reports the actual payer). Bills must come from the owner's wallet. The recipient ATA, its owner, the configured mint, the exact amount, the reference and `finalized` are always required. Transactions that don't credit the invoice recipient are ignored, not recorded.
- **Submit** only broadcasts the exact prepared message signed by the payer, and refuses after quote expiry plus 15 s grace. The intent lives in KV (`payment-intent:v1:<ref>`, 1 h).
- **Reporting valuation** is captured at settlement in the owner's reporting currency, with CoinGecko's timestamp. It's stored as null, never fabricated, if prices are unavailable.
- **Cron** (`jobs/reconcile.ts`, every minute) settles quotes from the last 30 min on still-open invoices, so payments complete without the payer's browser.
- **Wallet transfers** (`/api/transfers/*`, now `requireAuth`) are recorded as `EXTERNAL_TRANSFER` once verified. They're history only and never business income or expense.
- **Gate verified live (2026-12-06)**, using two real Devnet transfers (refs `97jk…`, `3quB…`) attached to test quotes on hosted Nhost:
  - Three concurrent verifies produced exactly one payment, with the real signature and sender recorded and the invoice paid. The MYR valuation was captured.
  - Re-verifying is idempotent, the public receipt works, and quoting a paid invoice is refused.
  - A 0.6 USDC quote paid with 0.5 went to review (underpaid).
  - SQL-level settles flagged late and duplicate payments correctly, and rejected an invalid verdict.
  - The quote and valuation immutability triggers hold.
  - A live quote through the dev server returned ¥1,500 → 9.336987 USDC.
  - The test rows were deleted.
- **Still to do on a real phone:** a customer pays an invoice link and the owner pays a bill, both through Privy.

## Phase 3: dashboard, mobile polish, break-UI pass (2026-12-06)
- **`GET /api/dashboard`** comes from one owner-scoped aliased GraphQL query plus live RPC balances and CoinGecko prices.
  - **Income and expense** are the sum of the `reporting_value` captured **at settlement**, for `finalized` INVOICE_RECEIPT and BILL_PAYMENT rows in the *current* reporting currency. Settlements valued in another currency, or never valued, are counted as `unvalued` and shown, not converted after the fact. Transfers are never included.
  - **Outstanding totals** are exact per currency, plus an indicative reporting-currency total at live reference prices. It's null if any price is missing, never partial.
  - **Degraded inputs:** if the RPC or prices are down, the response returns nulls instead of failing.
- **Home** is now the dashboard:
  - wallet balance with an indicative value and price time;
  - income and expenses;
  - waiting to be paid / bills to pay, with overdue counts;
  - a needs-review banner;
  - the last 10 settlements, each with its USDC amount, network, explorer link and valuation at settlement.
- **Break-UI fixtures (dev only).** `?data=demo|worst|empty|one|huge|error` (`src/web/dev/`) swaps data at the `api()` boundary and skips the sign-in gate.
  - It's tree-shaken from production: `dist/` contains no fixture strings.
  - A toggle sits fixed above the tab bar, under a red "Fake data" label. It only shows while a fixture mode is active (open a page with `?data=worst` to bring it up; Live hides it), so a stray tap during real phone testing can't switch you to fake data.
  - Actions are refused in fixture modes, except quotes.
- **Fixes from the pass:**
  - Label/amount rows wrap the amount onto its own line instead of squeezing names or truncating amounts. This applies to the invoice list, line items, totals, activity and outstanding rows.
  - The balance font scales with its length.
  - Counts are grouped (1,284).
  - Detail grids use `minmax(0,1fr)`.
  - Badges and page headers wrap at 200 % zoom, and bottom-nav labels truncate instead of colliding.
  - A no-SOL hint was added.
  - Queries no longer retry 4xx errors.
- **Known, not fixed (decisions):**
  - Invoice and contact lists render every row; 1,000 rows took about 0.5 s in desktop Chromium. Pagination is deferred until real volume exists.
  - Invoice totals have no upper bound (15 integer digits × 15). A total above about 10¹⁴ USDC can't be quoted, because base units are `numeric(20,0)`.

## Landing page (2026-12-06)
- Signed-out visitors see a one-page landing (`features/landing/LandingPage.tsx`, rendered by `AuthGate`) instead of the bare sign-in prompt. It has:
  - a hero with the PLAN tagline;
  - an illustrative example invoice, worked out with the app's real quote math;
  - how it works, the benefits, and a "Good to know" section on scope.
- **The CTAs go straight into a flow.** "Send an invoice" goes to `/invoices/new` and "Pay a supplier" to `/pay/bills/new`. Each opens Privy sign-in on that route, so once signed in the form is already open. The public checkout doesn't use the gate, so it's unaffected.
- **The copy follows PLAN §16:** no "cheaper than banks" claims. The stated advantages are USDC reuse, on-chain verification and home-currency reporting. The page also states the scope: USDC only, no custody, no bank withdrawals, indicative prices, Devnet.
- **Styling** stays in the current neutral look. The owner is doing the visual design and branding, and the earlier art-direction pass was reverted. The name shown is still the placeholder "Gecko Payments".
