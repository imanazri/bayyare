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
- **Styling** stays in the current neutral look. The owner is doing the visual design and branding, and the earlier art-direction pass was reverted. The name shown was the placeholder "Gecko Payments" (now Bayyare, see below).

## Settlement abstraction pass (2026-12-07)
Cross-checked against Part II of the hackathon storytelling brief. The owner chose what to build. The Privy on-ramp stays out of scope.

- **Gas sponsorship with our own fee-payer wallet (deviates from "the server never signs").** `services/payments.ts` + `adapters/solana/fee-payer.ts`.
  - The server builds the transaction with a platform **fee payer** (`FEE_PAYER_SECRET`, a Devnet keypair with a small balance). The fee payer pays the network fee and any new recipient token-account rent.
  - The user is still the only token authority and approves every transfer in Privy. The server co-signs **only the exact bytes it built**, after the user's signature is checked, so it can't move user funds or sign anything a client sends in.
  - We chose this over Privy's native sponsorship, which would make Privy broadcast and skip our pre-broadcast byte check, and requires "Allow transactions from the client".
  - **Only invoice and bill payments are sponsored.** External test transfers stay user-paid.
  - **When it switches on:** `GAS_SPONSORSHIP=on` and the optional secret `FEE_PAYER_SECRET` is set. `FEE_PAYER_SECRET` is deliberately not in `secrets.required`: without it, users pay in SOL as before.
  - **Limits per user per UTC day:** `SPONSORED_TX_DAILY_CAP` (20) and `SPONSORED_ATA_DAILY_CAP` (3). The account cap limits rent harvesting through throwaway recipients that later run `CloseAccount`. The counter lives in KV and is best effort; the fee payer's small balance is the hard limit.
  - **Fallback:** below `FEE_PAYER_MIN_LAMPORTS` (0.02 SOL), or past a cap, prepare falls back to user-paid and returns `feeSponsored: false`. `/api/me` exposes `feesSponsored` for the UI.
  - **Still unverified on a real phone:** that Privy `useSignTransaction` signs a transaction whose fee payer is another account. If it refuses, follow Privy's custom-sponsorship recipe: `signMessage` over the message bytes, then attach the signature.
- **Unknown broadcast outcomes.**
  - `checkAndBroadcast` now tells a JSON-RPC rejection (definitely not sent, `broadcast_failed`) apart from a timeout or transport failure (maybe sent).
  - When it may have been sent, submit returns `pending` with `reason: "broadcast_unconfirmed"`, and the UI says "Please don't pay again".
  - Every Solana RPC call now has a 10 s timeout (`createRpc`).
- **Blockhash expiry.**
  - The payment intent stores `lastValidBlockHeight`.
  - If verify has never seen the transaction and the finalized height is past that, it returns `failed` / `blockhash_expired` ("Nothing was sent").
  - This replaces waiting out the 180 s in-flight marker.
- **Stablecoin peg cross-check (warning only).**
  - `tether`, `paypal-usd` and `usds` ride along in the same `/simple/price` call. The ids were checked against the live API on 2026-12-07.
  - `stablecoinPegCheck` (`shared/money/peg.ts`) compares USDC/USD with the median of fresh peers. `STABLECOIN_PEG_TOLERANCE` is 1%, and at least 2 fresh peers are needed.
  - It never replaces the USDC price and never blocks a quote. The `USDC_DEPEG_MIN/MAX` hard stop is unchanged.
  - The peers can share price sources, so agreement isn't proof of accuracy.
- **Contact wallet reconfirmation.**
  - Migration `1765008400000_contact_wallet_confirmation` adds `app.contacts.wallet_confirmed_at` with a trigger: a changed `wallet_address` loses its confirmation unless the same update re-confirms it.
  - Existing wallets were backfilled as confirmed.
  - Issuing a bill to an unconfirmed wallet returns `409 wallet_unconfirmed`. Issued bills are already frozen, so the check is only needed at issue time.
  - Confirm through `POST /api/contacts/:id/confirm-wallet` or the edit form's checkbox (`walletConfirmed: true`).
- **Contact payment history:** `GET /api/contacts/:id/payments`, owner-scoped on both `payments.user_id` and `invoice.user_id`.
- **UI:**
  - The quote card shows the USDC amount, network, the indicative fiat value it covers, and the network fee.
  - Rate, price time, network, recipient wallet and the peg check are under an expandable "Payment details".
  - Wallet export uses Privy's `useExportWallet` (Profile).
  - The review-reason label mismatch is fixed (`invoice_already_paid`, `invoice_<status>`).
- **Transaction fee allowance: the first $1 is on us, then the fee is charged at cost (2026-12-07).** This replaces a short-lived flat 0.01 USDC fee, which the owner rejected.
  - **How it works:** the platform fee payer always pays the SOL: the network fee (2 signatures, 10,000 lamports) and the rent when a payment opens the recipient's USDC account.
    - Each user's first `FEE_ALLOWANCE_USD` (1.00) of that cost is free.
    - After that, the payer reimburses the **exact** cost in USDC on top of the payment, as a second `TransferChecked` to the platform wallet. The recipient always gets the full invoice amount.
    - A payment that crosses the line uses up what's left of the allowance and is charged only for the rest.
  - **Measured on 2026-12-07** (SOL $62.14):
    - a normal payment costs about $0.0006;
    - a first payment to a new supplier costs about $0.09 on mainnet, since rent is 0.00149 SOL there (0.00075 SOL on Devnet).
    - So $1 covers about 1,600 normal payments, or about 10 new suppliers. Rent is read live from the RPC and never hardcoded.
  - **Pricing:**
    - `getSolUsdPrice` makes a `/simple/price` call for `solana` and `usd-coin` in USD and requires fresh, positive prices.
    - Cost in USD = lamports × SOL/USD. USDC charged = the uncovered USD ÷ USDC/USD, **rounded up** to 6 dp (`shared/money/txn-fee.ts`, with tests).
    - If the SOL price is missing or stale, prepare fails with `price_unavailable` or `price_stale` ("Nothing was sent"). It never guesses.
  - **Ledger:**
    - Migration `1765008600000_fee_sponsorships` adds `app.fee_sponsorships`.
    - Each row records the SOL spent, the SOL price and its time, the cost in USD, the part covered, and the USDC charged.
    - Rows are keyed by Privy DID, because customers paying receivables may have no `app_users` row. They are append-only (a trigger blocks updates) and unique per signature. There are no Hasura permissions for any role.
    - Allowance used = `sum(covered_usd)`. We chose Postgres over KV because KV is eventually consistent and has no atomic increment.
    - The row is written at submit, **after** the broadcast, so only transactions that may have landed count. A failed insert is logged and doesn't fail the payment.
    - Concurrent prepares can overshoot the allowance by one payment's cost. We accept that.
  - **Fallback:** the KV daily caps, the fee payer's balance floor, and the no-secret fallback are unchanged. In those cases the user pays SOL and no USDC is charged.
  - **What gets recorded:** the USDC reimbursement is measured from chain data at `finalized` (the platform wallet's USDC delta) and stored on `app.payments.network_fee_base_units`. Migration `1765008500000_payment_network_fee` adds that column and `settle_payment(p_network_fee_base_units)`. `token_amount_base_units` stays what the recipient received.
  - **Gotcha:** recreating `settle_payment` through `run_sql` untracks it in Hasura, so it had to be re-tracked on hosted.
  - **UI wording:**
    - The UI says "Transaction fee", never "gas". An info tip (`InfoTip`, which opens on hover, tap or keyboard) explains the network fee, the one-time account deposit, and the allowance.
    - The quote shows "Free · $0.99 of $1.00 free fees left". Home shows the remaining allowance.
    - A USDC charge, or a fallback to SOL, is shown after prepare and needs a second tap before signing.
    - The dashboard's expense totals don't include the fee. It is shown per payment.

## Design tokens (2026-12-08)
- **Where:** all tokens live in the `@theme` block of `src/web/styles.css` (Tailwind v4). There's no JS token file; components use the generated utilities. A cheat sheet is in `src/web/components/ui/README.md`.
- **Fonts:** self-hosted in `public/fonts/`. Nothing comes from a CDN.
  - **Katagami Text** (SIL OFL, licence copied next to the font) is the UI face (`font-sans`), with weights 400/500/600 only.
    - The upstream variable TTF is 7.2 MB because it bundles Noto scripts. We cut it down with fontTools: subset to Latin, Latin Extended, punctuation, currency symbols (U+20A0–20CF), arrows and math basics, then clip the `wght` axis to 400–600 (`varLib.instancer`). The result is `KatagamiText-Variable.woff2`, 63 KB, preloaded in `index.html`.
    - Glyphs outside the subset (e.g. CJK or Arabic names in contact data) fall back to the system stack.
    - To regenerate: run `pyftsubset` with the unicode list above and `--layout-features='kern,liga,calt,tnum,case,ccmp,locl,mark,mkmk,zero'`, then `fonttools varLib.instancer <in> wght=400:600`, then re-save as woff2.
  - **PP Neue Corp Compact Ultrabold** (Pangram Pangram, **commercial licence**) is for marketing headings only (`font-display`, used uppercase with `text-display-sm|md|lg`). It isn't preloaded because only the landing page uses it. The repo is private; confirm the web licence before any public deploy or open-sourcing.
- **Colour:**
  - Brand `#DBFA3D` is `brand-400`, in an OKLCH ramp `brand-50…950`.
  - It's about 1.2:1 on white, so **lime is a fill, never text or a focus ring on light surfaces**. Always put `text-ink` on it (16.7:1). For brand-tinted text on white, use `brand-800` or darker (6.4:1 or more).
  - Primary buttons are lime with ink text. The active bottom-nav tab is a lime pill. Focus rings are `outline-ink`.
  - `ink` is neutral-950.
  - Semantic aliases: `warning-*` is amber, `danger-*` is rose (as requested), `success-*` is emerald and `info-*` is sky. Success and info were our choice; none was specified.
  - The old orange "needs review" styling is now the stronger warning shade (`bg-warning-200 text-warning-950`), so it still reads differently from pending (`warning-100/900`).
- **Spacing:** Tailwind's 4 px grid stays the base. The semantic steps are `page` (16), `section` (24), `card` (16), `stack` (12) and `tap` (44, the minimum touch target).
- **Radius:** `control` (12), `card` (16), `pill`.

## UI components and native replacements (2026-12-08)
- **No component library.** shadcn, Radix and Headless UI aren't added. The primitives are hand-built in `src/web/components/ui/` on the tokens, and the only dependency is React. All of them are on one page at `/dev/components`, which is lazy-loaded behind `import.meta.env.DEV` and checked to be absent from the production bundle.
- **Modals use the native `<dialog>` with `showModal()`.** The browser provides the top layer, focus trap, Esc and focus return; we style the whole thing (`Sheet`). The open and close animation uses `@starting-style` and `transition-behavior: allow-discrete`, and turns off under reduced motion. Page scroll is locked while a sheet is open.
- **What replaced the native controls:**
  - `window.confirm` (3 call sites) is now `useConfirm()`. Focus starts on Cancel, so pressing Enter never confirms a destructive action.
  - `<select>` (the currency and contact pickers) is now `Picker`: a combobox and listbox using `aria-activedescendant`, searchable when there are more than 8 options.
  - `<input type="date">` is now `DateField`, with a calendar on UTC-midnight dates (`calendar.ts`, unit-tested) so a time zone can't shift a due date. The week start comes from `Intl.Locale` weekInfo, with Monday as the fallback.
  - Checkboxes and `<details>` keep their native elements, wrapped in `Checkbox` and `Disclosure` for styling.
  - `SendTestUsdc`'s raw inputs and button now use `TextField` and `Button`.
- **Tokens are `@theme static`.** Tailwind v4 drops theme variables that no utility uses, which broke `var(--color-…)` in inline styles. Static emission costs about 70 custom properties.

## Scootch dev inspector (2026-12-08)
- **Added `scootch` as a dev dependency** at the user's request (installed with `bun add -d`, not npm). It's an inspector for spacing, type and colour plus pinned notes. `<Scootch />` renders next to `<App />` in `src/web/main.tsx`. It renders nothing in production, and the build leaves it out.
- **Notes live in `.notes/notes.json`** (gitignored). `scootchNotes()` from `scootch/vite` serves `/api/notes` in `vite dev` only (`apply: 'serve'`). It's listed before `cloudflare()` so its middleware answers first and the Worker never sees that path. Don't add a Worker route at `/api/notes`.
- `scootch/vite` ships no types, so `scootch-vite.d.ts` (included by `tsconfig.node.json`) declares it.
- The "sc" shortcut (act on open notes, then resolve them) is in CLAUDE.md.
- **Letter spacing (follow-up):**
  - UI text is slightly negative, tightening with size: `--text-{xs…3xl}--letter-spacing`, from −0.003em to −0.021em, following Inter's dynamic metrics (Katagami is derived from Inter). Body uses the `base` value.
  - The exceptions are tokens too: `--tracking-mono` (0), `--tracking-display` (0.005em) and `--tracking-numeric` (0). Tabular digits use `--tracking-numeric`, applied through `.tabular-nums` along with slashed zeros, so large amounts are never tightened.
- **Callouts are flat.** Every tinted notice uses `calloutSurface(tone)`: just the tone's 50 fill, with no border, ring or shadow. (We briefly tried a 1px inner ring in the 400 step at 40%, then dropped it.) The four `Card`-based tinted boxes (payment result, checkout result) moved to plain `div`s on this surface, because `Card`'s own `bg-white` and border could win over the tint through class order.
- **Button depth.** `primary` and `ink` copy a raised-button reference (a 2026-12-08 screenshot): a 1px outer `ring-*` one shade darker than the fill, plus a shadow token with an inner top highlight, an inner bottom edge and a soft drop shadow. Tailwind composes them as ring + shadow in one `box-shadow`. The tokens are `--shadow-button-brand` (lime: white highlight at 75%, ring `brand-600/40`) and `--shadow-button-ink` (white highlight at 16%, ring `ink/60`). The rings were softened from full opacity after review. The `ink` fill moved from neutral-950 to neutral-800 so the ink ring reads as the darker edge.

## Design system critique pass (2026-12-08)
- **Buttons are 40 px** (`--spacing-control`, `min-h-control`). CLAUDE.md asks for touch targets of 44 px or more, so a transparent `::before` strip extends each button's hit area 2 px above and below. It looks 40 px and taps like 44. Inputs stay at `min-h-tap` (44 px). The `min-h-12` CTA overrides were removed.
- **Primary button's bottom edge is softer:** the inner bottom edge of `--shadow-button-brand` went from `brand-700` at high opacity to `rgb(87 102 4 / 0.1)`, and the drop shadow is lighter.
- **Icons are MingCute** (line set, Apache-2.0, license kept in `components/ui/icons.LICENSE-mingcute.txt`). They're inlined as React components in `icons.tsx`, so no icon dependency was added. The `←`/`↗` glyphs and the hand-drawn InfoTip icon are now icons.
- **Pickers are anchored dropdowns, not modals.** `Picker` and `DateField` share `Dropdown.tsx` (`useDropdown` + `DropdownPanel`). It opens below the trigger, or above when there isn't room (the bottom nav is reserved), and is clamped 16 px from the screen edges. It closes on an outside tap, Esc or focus leaving, and returns focus to the trigger. `Sheet` is still used for confirms. Gotcha: the panel's `visibility` transitions **only when closing**. If it also transitions on open, the panel stays `hidden` for the first frame and `focus()` into it silently fails.
- **Flags and logos:**
  - Country and currency flags come from `circle-flags` (MIT, 262 SVGs in `public/flags`).
  - The USDC/USDT/PYUSD/Solana logos come from web3icons (`@web3icons/core`, MIT, in `public/tokens`).
  - All are static files, with no runtime dependency.
  - Currency → flag uses the first two letters of the ISO code (EUR → EU). Supranational `X*` codes get a coin glyph.
  - Country names come from `Intl.DisplayNames` at runtime.
  - `public/flags` and `public/tokens` are excluded from Biome.
- **Motion token:** `--ease-snappy` (`cubic-bezier(0.23, 1, 0.32, 1)`) and `--duration-snappy` (160 ms) are Tailwind's default transition timing, so every `transition-*` utility uses them.
- **Label size:** `text-label` is 13 px / 18 px for field labels.
- **Spinners for loading:** `Spinner` (MingCute loading_3) appears in `LoadingState`, the auth gate, `Picker` while it's loading, and `Button loading` (which sets disabled and aria-busy). It's on every pending mutation button.
- **Composition over flat rows (user request).**
  - `Card` no longer has padding. Content goes in `CardHeader` / `CardBody` / `CardFooter`, which each own their padding, so spacing doesn't depend on neighbours or on `mt-*` chains. `Sheet` follows the same rule.
  - Forms are `<form><Card>header, body sections, footer</Card></form>`, with the submit button and its status in the footer. ContactForm and the invoice form are split into named sections (Details / Payments; Bill to / Details / Line items / Adjustments, with a totals footer).
  - Related rows inside a body (label + value + note) are grouped in their own element.
  - Every existing card was migrated.

- **Bottom nav is a floating pill (2026-12-08).**
  - An ink capsule (`bg-ink/90` + backdrop blur, `--shadow-nav`), inset by `px-page` and `max(12px, safe-area)` from the bottom.
  - A lime indicator slides to the active tab with the snappy ease (`motion-reduce` turns off the slide).
  - MingCute tab icons: line style when idle, filled when active.
  - Tabs are 48 px tall. The full-width wrapper is `pointer-events-none`, so only the pill blocks taps.
  - Page bottom padding, the dropdown flip reserve and the dev data toggle were moved up to clear it.
- **Product name is Bayyare (2026-12-08).** It's shown in the `Logo` wordmark (a placeholder lime "B" tile until there's a real logo), the page `<title>` and the README. Internal ids are unchanged: the `gecko-payments` Worker name in `wrangler.jsonc` (renaming it deploys a new Worker and URL), the package name and the outbound User-Agent.
- **Home layout (2026-12-08, user request):**
  - Order: logo row → profile card (avatar, business, email, Get paid / Pay supplier) → balance card → compact recent-activity table → totals and outstanding cards.
  - Activity rows link to the invoice or bill, or to the explorer for transfers. The network shows in the table header.
  - The Solana wallet address, key export and the "Send test USDC" external transfer moved into a collapsed **Advanced** section on Profile (off Home and off the Pay tab). Pay now lists supplier bills only.
  - `CardHeader` now puts the description full width under the title row.

## Record export for tax purposes (2026-12-09)
- **Profile → Export records** downloads three CSV files for a period: `invoices.csv` (issued invoices and bills), `items.csv` (line items) and `payments.csv` (every settlement and transfer). Periods: this year, last year, this quarter, all time, or a custom range.
- **Records only.** PLAN §4 rules out tax-compliance automation and statutory e-invoicing. The export calculates no tax, and both the UI and the columns say fiat values are indicative reference prices captured at settlement.
- **API:** `GET /api/exports/{invoices,items,payments}.csv?from&to` (`requireAuth`, owner from the session). Route → `services/exports.ts` → `adapters/nhost/exports.ts`.
  - **Filters:** invoices by `issue_date` (inclusive) and payments by `settlement_time` in UTC from `from 00:00` up to, but not including, `to + 1 day`. Drafts are never exported.
  - **Values:** taken as frozen. Invoices use the counterparty and business snapshots from issue time, not today's contact. Payments use the stored reporting valuation.
  - **Payment labels:** "Income", "Expense" or "Wallet transfer, not income or expense".
  - **Per-invoice settlement value:** only summed when all payments were valued in one currency, never mixed.
- **CSV details:**
  - RFC 4180 quoting, CRLF, and a UTF-8 BOM so Excel shows non-Latin names.
  - Text cells starting with `= + - @ tab CR` get a leading `'`, against formula injection. Numbers and dates are left as-is.
  - 10,000-row cap per file, returning 413 `export_too_large` with a "choose a shorter range" message.
- **Web:**
  - `apiDownload()` fetches with the Privy token, since a plain link can't send it. All three files are fetched before any is saved, so a failure never leaves a partial set.
  - The period picker uses `Picker`, not a segmented control, because five segments overflowed at 320 px and 200 % zoom.
- **Verified:**
  - 15 new tests (CSV escaping, owner scoping, draft exclusion, labels, minor units, 400/413).
  - A read-only run against hosted Nhost exported the owner's two real invoices and their items.
  - The card was checked in demo, worst and 1,000-row fixture modes at 390 px, 320 px and 195 px.
- **Desktop container width (2026-12-10, user request).** The page container is a token: `--container-app` (28rem = 448 px) on phones and tablets, and `--container-app-desktop` (56rem = 896 px) from `lg` (1024 px), as `max-w-app lg:max-w-app-desktop`. It applies to the app shell, the landing page and checkout. The bottom nav pill stays `max-w-sm`, and sheets stay `max-w-md`.
- **Dashboard trends and reference-rate volume (2026-12-10).** `GET /api/dashboard` gains three fields, computed in `services/dashboard.ts` from one more owner-filtered selection (`settled`) in the existing `Dashboard` query: finalized `INVOICE_RECEIPT`/`BILL_PAYMENT` payments valued in the current reporting currency, capped at 5,000 rows.
  - `monthly`: the last 6 UTC calendar months including the current one, oldest first, income and expense summed with decimal.js from the valuations captured at settlement. Empty months are a formatted zero. Payments without a valuation are skipped.
  - `referenceRates`: all-time total, count and per-invoice-currency breakdown (largest first, ties by code) of that same settled volume. It is **factual volume settled at CoinGecko reference prices, not a savings estimate**; no comparison with bank or card FX rates is made. Payments whose invoice is missing are left out.
  - `receivables/payables.overdueIndicativeTotal`: the live indicative conversion, for items due before today (UTC) only. Null when a needed price is missing; a formatted zero when nothing is overdue.

## Header tabs, Overview charts and list controls (2026-12-10, user request)
- **Navigation.** The floating bottom pill (see 2026-12-08) is **removed**. `AppHeader` puts the logo row, then one card holding the profile and a lined tab menu: **Overview, Invoices, Contacts, Profile**. Below it, on the top-level pages, there are two action cards, **Issue invoice** (→ `/invoices/new`) and **Pay invoice** (→ `/pay`). Pay has no tab, so the action card is the way in. `BottomNav.tsx` is deleted.
- **No nested cards.** Each view is a few flat sections. Lists live in one card (header, search, rows, pagination footer). Disclosures inside a card are `plain`. Empty states inside a card are `bare`.
- **Long lists** (invoices, bills, contacts) get a search field and 10-per-page pagination (`useListControls`). Filtering happens on the client because the list endpoints already return the owner's full set. Revisit with server paging if a list grows past a few thousand rows.
- **Empty states** follow one structure: an icon with a subtle looping float (`--animate-idle-float`, disabled under `prefers-reduced-motion`), then a title, a description and a button.
- **Overview:**
  - Order: the needs-review callout, then a row with *Overdue invoices* (you sent) and *Bills you owe* (you received), then the charts, the wallet card and recent activity.
  - The charts are Profit & loss (a diverging monthly net) and Earnings (monthly income with the month-on-month change), both from `dashboard.monthly`.
  - Chart colours are `--color-chart-*` tokens, checked with the dataviz palette validator. The categorical set gets a contrast WARN against white, so every chart has a visible text legend.
- **CoinGecko card (user chose "Converted at reference rate").**
  - The card is titled "Converted at CoinGecko reference rates". It shows the settled volume converted at reference prices, broken down by invoice currency, with a "Powered by CoinGecko" link.
  - It makes **no savings claim**. A "we saved you X" figure would need a bank or card FX baseline that we don't have, and that would mean fabricating numbers.
- **Invoice and bill creator, simplified.** It is one card:
  1. Contact, currency and due date.
  2. Line items: description, qty, price and line total.
  3. A collapsed **More options** section (issue date, supplier's bill number, notes, discount, tax), which opens by itself when any of those fields holds a value or an error.
  4. A totals footer.
  
  The validation and the server-side totals are unchanged.
- **Invoices and Pay** both open with a notifying row (`OwedSummary`): what customers owe you, or what you owe suppliers, plus the overdue amount and the amount received or paid out. The full list follows.
- **Account avatar: DiceBear Loops (user request).** Every account gets a DiceBear "Loops" avatar (CC0 1.0, by DiceBear), which replaces the initials circle in the header.
  - **Dependencies:** `@dicebear/core` (using the validator-free `lite` entry) and `@dicebear/styles`. Only `loops.json` is imported, about 18 KB minified.
  - **Seed:** the Privy user id. That gives each account its own pattern from the moment it's created, the same one on every device, with no database column or migration.
  - **Local rendering:** the avatar is drawn in the browser, not loaded from `api.dicebear.com`, so no user id goes to a third party. The browser still calls only `/api/*`.
  - **Animation:** on (`animation: true`, user request). DiceBear's SVG puts its keyframes behind its own reduced-motion media query, but that query didn't take effect inside an `<img>` in testing. So `UserAvatar` reads `prefers-reduced-motion` itself and renders a still SVG when it's set.
  - **Regenerate (not built):** that would need a stored `avatar_seed` on `app_users`.

## Home page from the Figma design (2026-12-10, user request)
- **Source:** the Figma "Site" frame (file `hakatun`, node 58:2). It is built with our existing tokens and components (Card, ButtonLink, Dropdown, EmptyState, ColumnChart), not with the Figma values one-for-one. The desktop width stays at 56rem rather than the design's 960 px, and card radius and padding stay on our tokens.
- **Header (all pages):**
  - The "BAYYARE" wordmark (display face, `brand-950`) sits on the left. The lime "B" tile stays on the landing page only.
  - On the right is an **account menu** (DiceBear avatar, business name, chevron). It opens Profile & settings and Sign out, built on `useDropdown`/`DropdownPanel`.
  - Then a **balance card**, on top-level pages only. It shows the USDC balance, its indicative fiat value and the Devnet badge, with *Create invoice* and *Pay bills* buttons.
  - Then **pill tabs** on a hairline: Overview, Invoices, Contacts. Profile moved into the account menu and Pay is reached from *Pay bills*, so both pages now show a visible page title.
  - This replaces the profile card, the four lined tabs and the two action cards from earlier on 2026-12-10.
- **Balance card pattern:** `SeigaihaPattern` redraws the design's seigaiha (180×90 tile, rows 50.625 px apart, white/lime/dark fills at 25 % opacity) as one inline SVG, with no image asset. A CSS mask fades it out toward the text, as the Figma gradient mask does, and the fade starts later on phones so the pattern stays clear of the numbers.
- **Page background:** a lime wash (`brand-200/60` → transparent over 20rem) behind the header. The design's 7.5 % noise layer is left out.
- **Overview:**
  1. The review callout.
  2. **Pending payments**: open or pending invoices, soonest due first, top 3, with a "View all" link.
  3. **Overdue bills**: open bills past their due date in UTC, the same rule the dashboard uses.
  4. The CoinGecko card, with the design's "Powered by CoinGecko" header (`public/brand/coingecko.svg`, composed from the Figma mark and wordmark).
  5. **Earnings.**
  
  The P&L chart, the wallet card and recent activity are removed from Overview: the balance now lives in the header, and wallet details are under Profile → Advanced.
- **Copy deviation:** the design says "Conversion Fees You've Saved" and "We auto-optimize by choosing the best Stablecoin rates with Coingecko API". Both are untrue here: settlement is USDC-only, there are no swaps and we have no baseline to compare savings against. The card keeps the factual title chosen earlier ("Converted at CoinGecko reference rates") and footnote.
- **Footer:** "by Iman Nazri · 2026", as in the design.
- `LoadingState` and `ErrorState` gained `bare` (no card), for use inside an existing card, matching `EmptyState`.


## USDC price history and settlement rates (2026-12-10)
- **`GET /api/prices/usdc-history?currency=xxx`** is public, like `GET /api/prices`. It returns 30 days of USDC prices in the requested fiat currency and in USD (the peg), oldest first, as decimal strings, plus the `USDC_DEPEG_MIN/MAX` band and the peg-check peer coin ids.
  - Source: CoinGecko `/coins/usd-coin/market_chart` with `interval=daily&precision=full` (two calls, or one for USD). The demo plan supports `interval=daily`: points are at 00:00 UTC, and the last one is CoinGecko's latest price.
  - A per-isolate memo keeps each currency for 10 minutes, and the response is `cache-control: public, max-age=300`. An empty or nonpositive series is a 502, and a CoinGecko failure is a 503. No data is ever substituted.
  - **Chart only.** Quotes never use this history; they still fetch a fresh `/simple/price` server-side.
- **`DashboardDto.settlementRates`** lists finalized invoice/bill payments from the last 30 days (UTC) with the `reporting_price` captured at settlement, oldest first, at most 200. The stored price is returned as is, never recomputed from current prices.

## CoinGecko card charts, skullet skeletons, torph numbers (2026-12-10, user request)
- **Honest step instead of "best rate":** the app does not pick among stablecoins; it settles in USDC only. The CoinGecko card is retitled "Priced with CoinGecko reference rates" and shows only what quotes actually do: a fresh CoinGecko USDC price (stale or missing prices are refused), a cross-check against USDT, PYUSD and USDS (a **warning** only), and a pause when USDC/USD leaves `USDC_DEPEG_MIN/MAX`.
- **Three views** (`SegmentedControl`):
  - *Your rates*: 30 days of CoinGecko USDC price in the reporting currency, with dots for the rates actually captured at your settlements.
  - *USDC peg*: 30 days of USDC/USD with the quote band dashed, and a sentence saying whether USDC stayed inside it.
  - *By currency*: the existing breakdown.
  
  If the history call fails, the card shows an error with Retry; no chart is drawn and nothing is estimated.
- **`LineChart`** (`components/ui`): an SVG and HTML line chart with no chart library. It has one y-scale, 2 px non-scaling lines, 8 px ringed markers and an optional dashed band. Hover or focus moves a crosshair, and ←/→/Home/End read each day. The tooltip is pinned to the top of the plot beside the crosshair. Geometry uses floats; every displayed value goes through the caller's decimal formatter.
- **New dependencies (user-requested):**
  - `skullet` (MIT, about 0.0.3) for skeletons. `SkulletProvider` in `AppProviders` sets a neutral shimmer theme that respects reduced motion. `LoadingState` now draws skeleton bars instead of a spinner, and the avatar and balance placeholders use `SkeletonBox`.
  - `torph` (MIT) `TextMorph` for headline numbers: the balance, the stat cards, the earnings total, the rate hero and the currency total. It respects reduced motion by default.
  - Both are small and early (0.x). If either breaks, the fallback is plain text or a `div` with `animate-pulse`.
- **Fixtures:** `?data=demo|worst|one|empty` serve fake `usdc-history` (worst dips the peg out of band) and fake `settlementRates` (worst has 60). They are labelled fake like the rest of the fixture data.

## Figma follow-ups: grain, hairlines, Bills tab, invoice table, pagination (2026-12-10, user request)
- **Page background:** the Figma "noise" layer (monotone noise, 7.5 %) is now on the body as one repeated 160 px SVG `feTurbulence` tile, with no image asset.
  - The page is white plus grain. Measured against the Figma export, the background is 249.5 ± 1.2 against Figma's 249.2 ± 1.2.
  - The app shell's lime wash is the design's exact `#f5ffbd` (token `--color-page-wash`) fading to white over 78 (312 px). It uses `mix-blend-multiply`, so the grain shows through it as in the design; this is why the shell no longer has `isolate`.
- **Hairline borders:** cards use the Figma 0.5 px edge via the new `border-hairline` utility. Card footers and table row dividers are 0.5 px too. The colour stays on our `neutral-200` token rather than Figma's `#f0f0f0`.
- **Tabs:** Overview, Invoices, Bills (`/pay`) and Contacts, as in the Figma Invoices frame.
  - Each tab has a MingCute icon, line when idle and fill when active: Invoices is `receive_money` and Bills is `bill`. The icons hide below 360 px so the four tabs fit on one line.
  - The Bills page title is now screen-reader only, like Invoices.
- **Buttons and menus:** "Create invoice" in the balance card is the primary (lime) button again, now with a plus icon; "Pay bills" stays secondary with no icon. The account menu items have icons: profile, and Sign out (`exit`).
- **Invoice/bill table (Figma node 66:7229):**
  - **Header:** title plus Sort, Search and New buttons. Sort offers newest, oldest, due date and name. There is no amount sort, because rows are in different currencies. Search opens a field under the header.
  - **Rows** are grouped as in the design: an identity group (reference and status, then counterparty and first item) and an amount group (total and due date). On phones the identity group stacks with the name first.
  - **API:** `InvoiceSummaryDto.firstItemDescription` is new, for the row's "service" line. The list query fetches only the first line item.
- **Pagination:** the new `Pagination` component (`components/ui/Pagination.tsx`) has a count, numbered pages (first, last, the current page ±1, gaps, always 7 slots; see `page-slots.ts` and its tests) and Previous/Next. Phones show "2 / 5" instead of the numbers. It is always shown under a table, with disabled arrows on a single page, and it now says "1 invoice" rather than "1 invoices".
- **Small controls** (32 px: the table header buttons, the pager, the tab pills) use a 6 px radius, the new `--radius-control-sm` token (`rounded-control-sm`). Full-size buttons and inputs keep `rounded-control` (12 px).
- **Earnings card** no longer swaps in an empty state. A new account sees the chart flat at zero with the month axis, with "No earnings yet" centred in the plot (`ColumnChart` `emptyLabel`). While every value is zero the columns are not focusable and show no tooltip, since there is nothing to read.
- **Earnings time range:** a compact `SegmentedControl size="sm"` (3M / 6M / 12M, default 6M) sits in the card header. `DashboardDto.monthly` now covers the last 12 UTC months, not 6 (the settled payments were already fetched in full), and the card slices it on the client. The headline is the total for the range. When a short range is empty but earlier months have income, the plot says "No earnings in this period". `SegmentedControl` radios now take their `name` from `useId`, so two controls never share a group.
- **No captions under headline figures** on the Overview cards (Earnings, Your rates, By currency). The range control, the legends and the card footnote already say what the numbers are. The one exception is the USDC peg view: when USDC left the quote band, a warning line says quotes pause; when it stayed inside, nothing is shown.
- **CoinGecko card, now "Stablecoin – {tab}":** the title follows the selected tab of a small segmented control: Your Rates, USDC Peg, and Comparison.
  - The comparison tab is labelled "Comparison" rather than "Stablecoin Comparison", so the title doesn't read "Stablecoin – Stablecoin Comparison" and the small control fits at 320 px.
  - The "By currency" breakdown is removed.
  - **Comparison** charts USDC against PYUSD in USD on one scale, with the USDC quote band for context. USDC is `chart-1` and PYUSD `chart-3`; the palette validator passes the pair, and its contrast warning is met by the legend, the tooltip and the text figures. The footnote adds "PYUSD is shown for comparison only; payments settle in USDC."
  - **API:** `GET /api/prices/usdc-history` now also returns `compare` (`COMPARE_COINS` = `paypal-usd` / PYUSD), from one more `/coins/paypal-usd/market_chart?vs_currency=usd` call made in parallel. It fails on its own: `compare: null`, not memoized, and the USDC series still return. Nothing is substituted.
- **Earnings:** the "Customer payments received per month" subtitle is removed.

## Overview, tables, balance and USDC prices (2026-12-10, user request)
- **No "Devnet" wording in the UI.** `DevnetBadge` is gone. Network labels read "Solana" (`NETWORK_NAME` in `components/ui/network.ts`; `CLIENT_NETWORK` is still exported for code that needs the cluster).
  - This overrides CLAUDE.md's "label test assets conspicuously" for the app chrome, at the user's request.
  - Two places still say Devnet, on purpose: the faucet help in `PayWithUsdc` (the instructions only work on Devnet) and the landing FAQ line.
- **Open status badges** are neutral, not info-blue.
- **Invoice and bill pages follow the Figma invoice content.** Two `DueCard`s (pending and overdue, up to 3 rows each, fixed height in every state) sit above the table. `OwedSummary` is removed. On Overview the DueCard rows are plain text with a "View all" link, not row links.
- **Overview layout:** the due cards, then Earnings and a new **Expenses** card side by side (`FlowCard kind="income|expense"`; expenses are verified `BILL_PAYMENT`s, using `chart-2` via `ColumnChart` `barClass`), then the Stablecoin card.
- **Tabs:** idle hover is `neutral-200`, one step stronger than before.
- **Shared table card** (`components/ui/TableCard.tsx`): `TableHeader` (title, Sort, Search, New; the search field opens under it; an optional `extra` row), a generic `SortMenu`, `TableNoMatches` and the row and divider classes. Invoices, bills and contacts all use it.
- **Contacts** is now the same table: Sort (name A–Z by default, newest, oldest), Search and New. The All/Customers/Suppliers filter is the small `SegmentedControl` in the header's extra row. The card stays mounted while a filter reloads, so the filter doesn't move under the pointer.
  - Rows are grouped as identity (flag or initial, then name and email) and details (role, plus a "Reconfirm wallet" warning, then preferred currency).
- **Balance card, "Your Balance":** the headline is now the indicative US-dollar value ("≈ $19.00"). The USDC actually held sits under it with "USD value indicative".
  - The app still never implies a fiat balance: the ≈, the "indicative" label and the screen-reader text say so, and USDC is always shown.
  - If the USD price is unavailable, the headline falls back to the USDC amount, never an estimate.
  - **API:** `DashboardDto.wallet.indicativeUsd`, computed as USDC × CoinGecko's USDC/USD price, 2 dp. The reporting-currency `indicativeValue` stays in the DTO.
  - The card keeps a fixed height while loading, so the buttons don't move.
- **USDC price ticker** in the header, under the wordmark row: "1 USDC = $1.0003", USD by default.
  - A compact currency picker (`CurrencySelect compact`, a new `Picker` variant with a screen-reader-only label) offers every currency `/api/currencies` lists, which is CoinGecko-supported ∩ the ISO allowlist.
  - The choice is a per-device display preference (`localStorage`), not the profile's reporting currency.
  - It is reference only (quotes still fetch their own price). On failure it says "price unavailable" with Retry, and nothing is estimated.
- **Global USDC prices** list in the Stablecoin card (USD, EUR, GBP, CAD, AUD, SGD, MYR, INR, PHP, PKR, NGN, BDT, ZAR, NZD, LKR). It uses one `/api/prices` request, shared with the ticker (`features/market/usdc-prices.ts`).
  - Codes the server doesn't currently support are dropped before the request, because one unsupported code fails the whole call.
  - Formatting (`formatUsdcRate`): local symbol, 4 decimals below 10 and 2 above.
  - Each row shows CoinGecko's 24 h change ("+0.13%", "−0.34%"; sign and screen-reader text, colour only echoes it) instead of the currency name, which moves to the title and screen-reader text.
  - **API:** the CoinGecko adapter now always sends `include_24hr_change=true` and returns `change24h` per currency, separate from prices. `PricesResponse.change24h` holds percent decimal strings, `null` where CoinGecko gave none. Display only; quotes ignore it.
- **Line charts use an accessible lime** for USDC series: `--color-chart-lime` = `brand-700` (#728503, 4.1:1 on white). `brand-400` (1.2:1) stays a fill only.
  - In Comparison, USDC is lime and PYUSD moves to `chart-1` blue. The validator passes lime, blue and the orange settlement markers on CVD and normal-vision separation; orange's 2.9:1 contrast warning is met by the legend and tooltips.
- **Your Rates currency:** a compact currency picker beside the hero lets the user chart USDC in any supported currency (starts on the reporting currency, not persisted). Settlement markers only show on the reporting currency's chart, since their rates were captured in it. Switching keeps the old chart up, dimmed, until the new one arrives (`keepPreviousData`).
- **Line charts** fill under the first series with a soft gradient of its colour (22 % → 0). **Chart motion:** lines and their gradient wipe in left to right (560 ms), marker dots pop in as the wipe reaches them, and columns grow from their baseline with a 28 ms stagger (420 ms). All use `--ease-snappy`, replay when the data changes (currency, range), and are off under reduced motion.
- **Hero "1 USDC = …"** keeps one size and only the value morphs, so the "=" no longer jumps when the rate or currency changes; a long value wraps under it.
- **Account chip** has a fixed width (176 px, 224 px from `sm`) so it doesn't move when the business name loads; long names truncate as before. Compact pickers keep the same width loading and loaded.
- **Skeleton reveal** is skullet's `sweep` (it was `together`).
- **Favicon:** `public/favicon.svg` (the lime tile with the wordmark's "B", outlined from PP Neue Corp so it doesn't depend on a font) and `public/apple-touch-icon.png` (180 px, rendered from the same SVG).

## Invoice and bill editor is a routed modal with a live preview (2026-12-10, user request)
- **Create and edit open in a modal** over the page the user came from; the URLs are unchanged (`/invoices/new`, `/pay/bills/new`, `…/:id/edit`). This is react-router's "background location" pattern (`features/invoices/useEditorBackground.ts`, `editor-paths.ts`).
  - The background is `state.backgroundLocation` when a link sets it. Otherwise it's the page a plain in-app link was clicked on (stored into history state, so refresh and back/forward keep it). On a direct visit it's the list (`/invoices`, `/pay`) or, for edit, the detail page.
  - Closing goes back in history when there is a background, else replaces the URL with the fallback. If there are unsaved changes, it asks first. Creating replaces the editor URL with the new draft's detail page.
  - The full-page `InvoiceNewPage`/`InvoiceEditPage` are gone. Editing a draft uses the same modal (over its detail page).
- **Live preview** (`InvoicePreview.tsx`) copies the public checkout layout, built from the unsaved form, the profile and the selected contact. Blank fields show as placeholders, and the number reads "Numbered when saved". No USDC figure is shown: the note says fiat amounts are indicative and the payer pays the USDC equivalent at the live rate. There is no network wording.
  - Phones get an Edit | Preview toggle in the sheet header. From `lg` the form and the preview sit side by side, and the preview scrolls on its own.
- **Live totals** use `draftTotals` (`features/invoices/invoice-draft.ts`), which wraps the shared `computeInvoiceTotals`. Incomplete lines show "—" and are left out, so one blank row doesn't blank the total. The server still recalculates on save. Schema, API and hooks are unchanged.
- **`Sheet` additions** (additive): `size="xl"` (fixed height, up to 72rem wide), `headerAction` (a compact control on the title row, which wraps under the title below 360 px) and `flush` (the body keeps scrolling but drops its padding).

## Chart empty state and invoice modal header (2026-12-10, user request)
- **Chart empty state = ghost columns** (picked from five options in a throwaway dev page, since removed). When every value in the range is zero, `ColumnChart` draws hatched, `aria-hidden` placeholder columns of fixed decorative heights, with the title (`emptyLabel`) and a one-line hint (`emptyHint`) over them. The columns aren't focusable and show no tooltip. The headline total turns neutral-400 at zero. The ghost heights are not data and are never announced.
- **Invoice/bill editor modal, from `lg`:** the grey preview column runs to the top of the sheet. The sheet header is hidden there (`Sheet headerClassName`), the form column carries a sticky title, and the preview column carries a "Preview" badge and the close button. Phones keep the sheet header with the Edit | Preview toggle (no badge).

## Contact create modal and small Overview tweaks (2026-12-10, user request)
- **"New contact" is a routed modal** like the invoice editor (`/contacts/new`, same URL). The routed-modal plumbing moved to `lib/` so both use it: `modal-paths.ts` (fallbacks, `backgroundOf`), `useModalBackground.ts` and `useRoutedModal.ts` (open/close with a 160 ms exit, discard confirm). `ContactForm` gained `inSheet`/`onCancel`/`onDirtyChange`, with a sticky footer in the sheet. `ContactNewPage` is gone. After saving it returns to `returnTo` (with `contactId`) or the new contact.
- **Global USDC prices:** the title reads "Global USDC prices (24h)", and each row's 24 h change sits right next to its price.
- **Chart legends** no longer append "(CoinGecko)"; the card says "Powered by CoinGecko" once.
- **Header row:** wordmark … "1 USDC = …" price, then the account menu, on one row from `sm` (on phones the price wraps to a right-aligned second row). The price's currency picker lives in the account dropdown ("USDC price in", above Profile & settings, outside the `role="menu"` list since it isn't a menu item). The account chip hugs its content (capped at 13 rem / 16 rem, the name truncates), which replaces the fixed width from the earlier entry. Trade-off: the chip and the price beside it can shift slightly when the business name loads. "CoinGecko reference" moved to the price's tooltip and screen-reader text to fit.
- **Brand colour on charts:** Earnings columns are `brand-400` (a fill, per the lime rule). The Stablecoin line keeps the accessible `brand-700` stroke but fills with a `brand-400` gradient (`LineSeries.areaColor`, 70 % → 0).
- **Stablecoin card header:** title "Stablecoin" with "Powered by CoinGecko" under it, and the Your Rates | USDC Peg | Comparison tabs on the right (they wrap under the title on narrow phones). The view name is no longer in the visible title (it's in screen-reader text). Less space between card titles and their figures on the chart cards. **Card titles are 14 px** (`CardHeader` is `text-sm`, matching the table and summary card titles).

## Bills as accounts payable (2026-12-10, user request)
Bayyare never issues bills to suppliers. Users record bills they received and pay them in USDC.
- **Copy:** the create action is "Add bill" (modal title, table button, empty state). Explanatory copy says "Record a supplier bill". Nothing about bills says "issue" any more: the draft → open action is **"Mark ready to pay"**, and the errors and help text follow.
- **Lifecycle labels (bills only; the stored statuses are unchanged):** Draft → **Ready to pay** (`open`) → **Processing** (`pending`, or a signed payment still in flight) → **Paid**, plus **Overdue** (ready to pay and past its due date, UTC), **Needs review** and **Void**. `StatusBadge` takes `direction`/`dueDate`/`processing`. Invoices keep their labels.
  - **Processing:** `InvoiceDto.processing` is true when the bill is `pending`, or when it's `open` and the KV in-flight marker set on submit is still there (`getOwnInvoice`, bills only). A page opened mid-payment shows a "Processing" notice instead of the pay flow, so nobody pays twice. Lists don't read KV (no per-row lookups), so a list row can still say "Ready to pay" during the few seconds before settlement.
- **Supplier bill number is required** for bills: in the zod create schema, and server-side on update and on mark-ready (older drafts without one can't be marked ready until it's added).
  - **Duplicates:** one non-void bill per supplier per bill number, ignoring case and surrounding spaces. The service checks on create, update and mark-ready and returns 409 `duplicate_bill_number` naming the existing bill. A partial unique index is the race-proof backstop (migration `1765008700000_bill_refs_receipt_links`). The form warns live from the cached bills list. Voiding a bill frees its number.
- **Paying is unchanged**, and already met the spec. Before signing, `PayWithUsdc` shows the CoinGecko quote (amount, rate, 60 s countdown), the transaction fee (sponsored, or at cost in USDC), the paying wallet and its balance, and peg warnings. The bill page adds the out-of-band wallet check. Privy approval is explicit, and settlement verifies recipient ATA and owner, mint, amount, reference and finality before the atomic `settle_payment`, which captures the reporting-currency CoinGecko rate.
- **After a verified payment, "Pay bill" becomes "View receipt"** (`/pay/bills/:id/receipt`). Payments under review also get a receipt, clearly marked "Needs review".
- **Payment receipt** (`GET /api/invoices/:id/receipt`, `services/receipts.ts`) is built only from recorded facts: the payment row, its quote, and the fee-ledger row. It contains:
  - supplier and their bill number, our reference, and the original currency and amount;
  - the USDC paid, the CoinGecko rate the quote used (with its timestamp and on-chain reference), and the reporting rate and value captured at settlement;
  - paid-at time and verification status;
  - sender and recipient wallets, the Solana signature with an Explorer link, the USDC mint;
  - the network fee: SOL cost and who paid it, plus any USDC reimbursed at cost. Unsponsored fees say "paid in SOL from the sender's wallet" without an amount, since that isn't recorded.
  - It's titled "Payment receipt" and states that it is payment evidence, **not a supplier-issued or statutory tax receipt**.
- **Download** is a self-contained HTML file (`receipt-text.ts` → `receiptHtml`), generated in the browser, which can be printed to PDF anywhere. Not a PDF library: no new dependency, and HTML keeps non-Latin supplier names intact.
- **Share link:** `POST /api/invoices/:id/receipt-link` sets an opaque 256-bit token once per payment (`payments.receipt_token`, new nullable column with a partial unique index; not covered by the payment freeze trigger) and returns `/receipt/<token>`. Asking again returns the same link.
  - The public `GET /api/public/receipts/:token` is rate-limited with the other public routes (`noindex`, `no-referrer`) and returns the same receipt DTO, which carries no internal ids.
  - The SPA route `/receipt/:token` is standalone (no login, no app chrome).
  - There's no revoke yet.
- **Migration status:** `1765008700000_bill_refs_receipt_links` is **applied to the hosted Nhost DB** (2026-12-10). The pre-check found no duplicate (supplier, bill number) pairs. Afterwards, both indexes and `payments.receipt_token` exist, GraphQL exposes `receipt_token`, and the metadata is consistent.

## Details open as modals; invoices read as documents (2026-12-10, user request)
- **A table row opens its detail in a routed modal**, not a page: invoices, bills and contacts. **Profile & settings** is a modal too (from the account menu). It's the same background-location pattern as the editor (`lib/modal-paths.ts`).
  - The URLs are unchanged (`/invoices/:id`, `/pay/bills/:id`, `/contacts/:id`, `/profile`). On a direct visit the modal opens over the list, or over Overview for Profile.
  - Edit opens over the same page and, after saving, returns to the detail modal (`state.returnToDetail`, one history step). A new draft or contact opens its detail modal after saving.
  - Phones get a bottom sheet, `sm` and up a centred dialog: the new `Sheet size="lg"`, up to 48 rem wide and 90 % of the screen tall, wrapped by `components/layout/RoutedSheet`. The full-page detail routes are gone.
  - The bill **receipt stays a page** (`/pay/bills/:id/receipt`) with breadcrumbs, so it can be bookmarked and printed.
- **Invoice/bill detail is laid out as a document** (`InvoiceDocument`):
  - the document type and number (bills also show our reference), and the amount due with its due date;
  - From | Bill to (bills: the supplier is "From" and you are "Bill to"), using the business details frozen at issue (`InvoiceDto.businessSnapshot`, new) or the live profile for drafts;
  - a date strip, a line-item table (quantity × price folds under the description on phones), totals, notes, and a Payment section with the USDC wallet and, for issued invoices, the pay link.
- **Controls sit at the top right**: the status badge on the left, then the actions (Delete / Edit / Issue or Mark ready to pay; Void; Share link; Pay bill, which scrolls to the pay flow; View receipt). Issuing and marking ready now ask for confirmation, with the explanation that used to sit under the button.
- **Breadcrumbs:** `PageHeader` renders a real trail (linked ancestors › current page, `aria-current`) instead of a lone "← Back" link. It's now used by the receipt page (Bills › bill no. › Receipt) and the contact page fallback.
- **Confirm dialogs are compact on desktop:** the new `Sheet size="sm"` (24 rem, buttons side by side). Still a bottom sheet on phones.
- **Charts:** the gradient fill only appears on single-series line charts, so Comparison is plain lines. Grid lines and the column baseline are dashed (the quote band keeps its darker, heavier dash).
- **USDC price pickers** (header ticker and Your Rates) list USD, EUR, JPY, CNY and GBP first (`CurrencySelect featured`, `POPULAR_CURRENCIES`), then the rest. The Global USDC prices list gains JPY and CNY and starts with the same five.

## Educational cash-out guide (2026-12-10, user request)
- **"Cash out your USDC" lives in the profile dropdown** and opens as a routed modal at `/cash-out`, over the page the user came from (Overview on a direct visit).
- **Bayyare only educates:** it explains how to choose an available off-ramp, confirm Solana USDC support, compare the final payout and fees, and make a small test transfer. The user independently chooses and uses a provider.
- **No provider is named, ranked, linked or endorsed.** Bayyare does not integrate an off-ramp, custody or convert funds, or send a bank payout.
- **Devnet is explicit:** the prototype's test USDC has no monetary value and cannot be cashed out. The guide applies to real USDC on Solana Mainnet.

## Balance card: riso artwork, light text and the USDC rate (2026-12-10, user request)
- **Background: the seigaiha waves again, on a dark card.** For a while the card used the user's riso illustration, first whole and then cropped to its wavy top. The user then asked to "revert back to the previous wave image": the procedural seigaiha (`SeigaihaPattern` + `riso-seigaiha.ts`, WebGL 1, no asset, no dependency) is back. The illustration's code and asset are archived out of the repo, not kept as dead code.
  - **What's back:** four spot inks: `brand-400`, its OKLCH neighbours `riso-yellow` and `riso-teal` (tokens restored), and `brand-900` as the key. Each tile keeps one neighbouring hue. The waves roll left at 4 px/s and the drums slip 1–2 px in and out of register, in a seamless 6-minute loop.
  - **What's new:** the card is now dark with light text, while the pattern was designed as a 25 % print on a white card. So a fifth drum overprints the solid dark lime (`--color-brand-800`) by multiply, with roller pressure and a fine speckle that ride with the waves. The print shows at 70 % strength (`STRENGTH`) before the overprint, because the overprint flattens it.
  - **Mask and fill:** the waves fade out toward the left onto the plain `brand-950` fill. The mask is centred at 50 % on every screen size (user: "mask at 50%"): clear to 35 % of the width, full by 65 %. The mask stays put while the waves roll underneath.
  - **Motion and fallbacks:** nothing heaves or bobs (see the rule below). Capped at 30 fps and 2× device pixels; runs only while on screen and the tab is visible. Under reduced motion it prints one still frame. Without WebGL the static SVG is drawn on white under a CSS `mix-blend-multiply` brand-800 layer, which looks the same.
- **Text contrast:** there's no scrim. Under the multiply overprint, no pixel is lighter than `brand-800` except on a speckle, which still keeps 92 % of the ink (`SPECKLE_FLOOR`). So, even on a speckle, white (amounts) is at least 5.2:1 and `brand-100` (labels) at least 4.9:1. On the plain fill both are about 14:1.
  - The rate pill is **white with dark text** (user: "use white background for the best visibility"). It uses `brand-950` figures and `neutral-600` labels.
  - The two buttons get a white focus ring, since `ink` is invisible on the dark card.
- **USDC rate moved into the card:** the header ticker ("1 USDC = $1.0003", currency picked in the account menu) is now a white pill at the card's top right, next to "Your Balance", with CoinGecko's 24 h change. The header row is just the wordmark and the account menu. Pages without the balance card (forms, details) no longer show the rate.
  - `Change24h` moved from `OverviewCharts` to `components/ui`. Its `onDark` variant went away once the pill turned white.
- **The balance headline follows the pill's currency** (user: "when we switch currency the balance shown should change too"). It was always the server's `indicativeUsd`. Now it is the USDC balance × the rate the pill shows ("≈ €17.47", "≈ ¥2,858", "≈ CA$27.17"), so the two always agree.
  - It is computed in the browser from `/me`'s USDC balance and the same `/api/prices` response the pill uses, with `decimal.js` via the new shared `usdcToIndicativeFiat` (unit-tested; the dashboard service now uses it too). It rounds half-up to the currency's ISO minor units and is display-only.
  - The balance card no longer fetches `/api/dashboard`.
  - While a new currency's rate loads, or if it's unavailable, the headline shows the USDC amount rather than a made-up value.
  - Converted balances get long (a huge balance in rupees is about 28 characters), so the headline steps down to `text-sm` to stay on one line at 320 px.
  - `formatUsd` became `formatFiatSymbol`: any currency, with the same symbols as the pill, so a non-US dollar shows as "CA$" rather than a bare "$".
- **Motion history and rule:** the user tried more colours, neighbouring hues, a 7 px tile "swell", an ink swell and a print pass on the old pattern, then went back to the plain slow drift. They then tried their illustration (drifting the same way, under a dark lime overprint), and went back to the waves.
  - **Rule:** don't heave, bob or scale big decorative areas; the swell **made the user seasick**. Small register slips and slow steady drifts are fine.
- `useReducedMotion` (`web/lib`) is shared with `UserAvatar`.

## 2026-12-10: Modal and empty-state polish

- **Empty states** in the due cards (Overview, Invoices, Bills) use an icon chip plus a title and hint, e.g. "No bills to pay / Bills you mark ready to pay show here.", instead of one-line "Nothing to pay" text. A contact with no payments shows the standard `EmptyState`.
- **Dropdowns:** the trigger and its panel share one border (`ring-1 ring-neutral-200`). The balance card has 24 px between the figures and its buttons.
- **Segmented control:** the active item uses the main menu tabs' fill (`bg-brand-400 text-ink`). An earlier pass tried the darkest lime and was dropped. Inactive items are `neutral-700` (up from 500) for contrast and get a hover fill.
- **Detail modals (invoice, bill, contact):**
  - The status badge sits right after the title. New `Sheet` props: `titleAddon` (inline after the title) and `leading` (before it, e.g. an avatar).
  - Actions are right-aligned above the document. They hug their labels and each has a MingCute icon: Delete/trash, Edit, Issue or Mark ready/send, Void, Share, Pay bill/wallet, View receipt.
  - The share button stacks all its labels in one grid cell, so "Link copied" doesn't resize it. This replaces a fixed `min-w`.
- **Invoice as paper:** on the modal's grey desk, the document is a white sheet: 4 px radius, a lifted shadow, a 4 px lime band across the top, and at least an A4 ratio (`aspect-[210/297]`) from `sm` (content can make it longer). Phones keep the natural height. It's no longer a `Card`, and the `bare` prop is gone.
- **Row-click loading jump, fixed at the cause:** the `lg` sheet had grown with its content. It opened short with a skeleton and a bare "Bill" title, then jumped to full height and changed title when the data arrived. Now:
  - `lg` sheets have a **fixed height**: 92dvh on phones, `min(90dvh, 52rem)` from `sm`.
  - The **title and badge come from the list row** already in the `["invoices", direction]` cache.
  - The loading state is a **skeleton of the paper document**, the same shape as what replaces it.
  - Invoice and bill rows **prefetch** the detail on pointerenter, focus and pointerdown (30 s `staleTime`), so it's usually there before the sheet finishes opening.
  - Contacts use the list row as `placeholderData`. The placeholder is never cached as the contact, and the form remounts once the real record loads.
- **Contact modal:** the header row is the contact's DiceBear Loops avatar (seeded with the contact id, rendered locally like the account avatar), the name, and the role in small text. A segmented control switches between "Customer info" (or "Supplier info", or "Contact info" for both) and "Payment history". The info tab holds the reconfirm-wallet callout, the form and delete.


## 2026-12-10: Modal footers, read-only contacts, and the Invoices/Bills charts

### Modals
- **A footer holds each detail modal's actions** (`Sheet` `footer`; `lg` sheets lay it out as a right-aligned row that wraps). Destructive actions sit at the left edge and the primary action is last.
  - Invoice and bill: Delete / Edit / Issue (or Mark ready to pay), Void, Share link, Pay bill, View receipt.
  - Contact: Delete / Edit / New invoice (Add bill for a supplier).
  - While the record loads, an empty footer reserves its height.
- **Contact modal is read-only.**
  - Header: "Customer details" (or Supplier / Contact details) and Close.
  - Under it, the tabs sit outside the scrolling body (new `Sheet` `subheader`).
  - Info is one card: avatar, name and role; a divider; details; a divider; payments. Preferred currency and wallet sit side by side, the wallet shortened with a small `CopyButton`.
  - Editing moved to a routed modal at **`/contacts/:id/edit`** (`ContactEditModal`). From the contact's Edit, saving goes back to it. It only edits the real record, never the list row shown as a placeholder.
- **Edit on an issued invoice** sits before Share link but stays locked: clicking it explains that the payment link shows these exact details, so the way to change one is to void it and create a new one. It never opens an editor that can't save.
- The invoice document has a rule under the totals. The "Pay online" link is gone from the document; Share link does that job.

### "Expected incoming USDC" (Invoices) and "Spending by supplier" (Bills)
These replace the second summary card on each page. They're served by **`GET /api/insights/expected-incoming?range=7d|30d`** and **`GET /api/insights/supplier-spend?range=30d|90d|12m`**. Both are owner-scoped by the session; the client sends only the range. The math lives in pure `shared/money/insights.ts`, used by the Worker and the dev fixtures alike.

- **Expected incoming:**
  - Counts receivables that are `open` or `pending` (issued, not yet paid; `pending` means a payment is still confirming). `review` is excluded: money arrived and is being looked at.
  - Columns: Overdue (due before today), then each due date (7D) or each week starting today (30D, the last week cut at day 30). Today is UTC, the same as the dashboard.
  - Each invoice converts the way a quote would: total / USDC price, rounded up to 6 dp, at current CoinGecko prices.
  - A currency with no price is counted as "not included", never estimated. If CoinGecko is down the endpoint returns 503 and the card shows an error with retry.
  - The headline total includes overdue.
- **Supplier spend:**
  - Only `finalized` BILL_PAYMENT rows count, summed from `token_amount_base_units`: the on-chain USDC, never a rate estimate.
  - Suppliers are grouped by contact and named as on the bill snapshot. A deleted contact is kept by name but isn't clickable.
  - Top five, then "Other". Shares are 1 dp of the period total.
  - 12M is one calendar year back.
- **Click to filter, kept in the URL:**
  - A column sets `?due=from..to` (an empty `from` means overdue): issued, unpaid invoices due in that period.
  - A supplier sets `?supplier=<contact id>`: that supplier's paid bills.
  - The table shows a removable chip and scrolls into view (`block: "nearest"`). Selecting again, or changing the 7D/30D range, clears it.
  - `ColumnChart` gained `onSelect` / `selectedKey` (columns become real buttons with `aria-pressed`) and per-column `barClass`. Overdue is `danger-300`, always labelled.
- **Same height:** both cards use a shared 160 px plot area (`PLOT_AREA`) and the same error height, so each is 298 px in every state (loaded, empty, loading, error). This was measured.
  - **Trade-off:** to fit six suppliers in that height, supplier rows are one line (name | bar | USDC and share, columns shared via CSS subgrid) and about 27 px tall. That's **below our 44 px touch target**, though above WCAG 2.2's 24 px minimum. It was accepted for equal heights. The same filter is reachable by searching the bills table.
- The explanatory footer lines were removed. The "estimate, not guaranteed income" and "actual USDC paid" notes moved into an `InfoTip` beside each title. An empty supplier chart shows ghost bars (hatched, `aria-hidden`), like the column chart's ghost columns.
- Demo fixtures gained six suppliers, nine paid bills over the past five months and four unpaid receivables, so both charts have something to show.

### Other
- Header USDC ticker: right after switching currency, the old price list (with no price for the new currency) showed "price unavailable · Retry" until the new one loaded. It now shows a spinner while that request is in flight. The error appears only if the request actually fails.
- Landing page copy updated to match what ships: the bill flow with supplier bill numbers and receipts, the two charts, wallet reconfirmation and duplicate-bill flags, the CoinGecko cross-check and the peg pause, and CSV export. No claims beyond those.
- **Checkout "Pays to" shows the business, not a wallet.** A raw Solana address up front read like "send money here" and confused payers. The card now shows the business name, address, email and tax ID (the invoice's frozen business snapshot), plus a line saying the Pay button sends to this business and matches the payment to the invoice.
  - The receiving wallet sits in a collapsed "Receiving wallet address" disclosure, still copyable so a payer can check it against their wallet's approval screen, with a warning that manual transfers aren't matched.
  - The editor's preview mirrors this for invoices.
  - Bills still show the supplier's wallet: there the user is the payer and checks it out-of-band.
- **Empty charts** show their label on a small frosted pill (`CHART_EMPTY_OVERLAY`: 60% white, `backdrop-blur-md`, hairline ring) over the ghost marks, shared by the column chart and the supplier chart.
- The editor's "Preview" label is the standard neutral `Badge` (no ring).
- **Currency switches use Torph:**
  - The header ticker and the Your Rates hero keep one `TextMorph`. It morphs straight to "… EUR" (the new currency) with a small spinner while the price loads, then into the new value. Before, the ticker showed a bare spinner and the hero held the old currency's value.
  - The two chart headlines morph too when their range changes.

## 2026-12-10: Performance pass (user request)

### Web
- **Every page and modal is its own chunk** (`lib/lazy-route.ts`, `router.tsx`), and so is the signed-in chrome (`SignedInLayout`, loaded by `AppShell` only after `AuthGate`). The entry bundle now carries only Privy, React, the router, the auth gate and the landing. First-load JS and CSS dropped from 676 KB to 545 KB gzipped (2.26 MB to 1.80 MB raw). The landing, public checkout and shared receipts no longer download the dashboard, forms, charts or avatars.
  - **What's left is almost all Privy** (viem, WalletConnect, libphonenumber and its own UI come in through `@privy-io/react-auth`'s static imports). Cutting further would mean loading Privy lazily, which costs a signed-in user an extra round trip before `ready`. Not done.
- **No waterfall for returning users.** `preloadForUrl` starts fetching the first URL's chunks while Privy initialises, but only when a Privy session key (`privy:token` / `privy:refresh_token` in localStorage, checked against @privy-io/react-auth 3.52) is present. That's a prefetch hint only: if Privy renames the keys we just lose the head start, because `AuthGate` still decides from `usePrivy()`. Public checkout and receipt chunks always preload.
- Once signed in, the layout prefetches the other page and modal chunks when idle (`requestIdleCallback`), so tabs and sheets open without a network wait. Modal routes have a `null` Suspense fallback and pages a skeleton.
- **`public/_headers`**: Workers Static Assets serves everything `max-age=0, must-revalidate` by default, so a repeat visit revalidated about 50 chunks. Hashed `/assets/*` are now `immutable` for a year. Fonts get 30 days, and flags, tokens and brand get 7 days, each with `stale-while-revalidate`. `index.html` keeps the default so deploys show up on the next load.

### Worker
- **`requireAuth` memoises the verified DID → app user per isolate** (5 min TTL, 1000 entries; `services/users.ts`). This saves one Hasura round trip on almost every authenticated request. The mapping is keyed by the verified token's DID, so it can't cross users.
  - The TTL bounds how long a manually deleted row, or a wallet/email written by another isolate, can go unnoticed.
  - `/api/me` refreshes the memo when it syncs identity.
  - Tests reset it through `resetUserMemo()` (the harness does this).
- **The KV fiat list is memoised per isolate for 5 minutes** (`services/market.ts`). It's read by every price, quote, currency check and invoice create. KV stays the shared source and the refresh rules are unchanged.
- **Independent reads now run in parallel.** `lib/parallel.ts` `allInOrder` throws the *earliest listed* failure, so the error a client sees doesn't depend on timing.
  - Invoice create (the fiat check, contact, bill reference and numbering count), draft update, and issue (bill reference, profile, contact).
  - Quote: the in-flight KV marker and prices.
  - `/me`: fee allowance alongside the Privy lookup, identity sync alongside balances.
  - Payment prepare: the Privy wallet alongside the quote, the recipient account lookup as soon as the quote arrives, and the transaction build alongside the balance check.
  - Submit: the quote alongside the intent read. The post-broadcast writes go out together.
  - Verify and reconciliation: signatures, recorded payments and the fee payer address together. The intent KV read runs alongside settlement, and the trailing `paymentsByQuote` is skipped when nothing new settled.
  - Settlement itself is unchanged: one Postgres function, with transactions verified one by one.

## 2026-12-10: Profile tabs, chart overlay without outline, contact modal touches

- **Profile & settings** is one scrolling column of titled sections, each heading with an icon: **Profile** (business details), **Records** (CSV export) and **Settings** (Solana wallet, Advanced, Log out). Segmented tabs were tried and dropped, so the sections stack row by row. The "Advanced" disclosure is gone; Log out lives at the bottom of Settings, and the account menu keeps its own Log out.
- **Block explorer preference** (Settings → Advanced): Solana Explorer (official, the default) or Solscan, as radio rows, stored per device in `localStorage` (`web/lib/explorer.ts`). Every explorer link is now built on the client from the signature or address and follows this choice: payment rows, checkout, Pay with USDC and receipts, including the downloaded receipt HTML. The wallet card gains a "View on Explorer" link for the address. Server DTOs still carry `explorerUrl` (Solana Explorer); the web UI no longer reads it except as the receipt default.
- **Removed the Devnet "Send test USDC" tool** from the UI (`SendTestUsdc.tsx` deleted; nothing else used it). The Worker's `/api/transfers` route and its tests are unchanged, so external transfers can still be recorded if the UI comes back.
- **Empty-chart overlay** is blur plus a near-opaque even fill, with no outline: `backdrop-blur-xl` over `bg-neutral-50/90` (`CHART_EMPTY_OVERLAY`). The more see-through white let the blurred ghost bars and pills show as uneven patches, so the box looked different on each chart; at 90% the fill is the same everywhere.
- **Sheet close button** is 40 px (`size-control`, the standard button height). A pseudo-element keeps the 44 px hit area, and the icon stays in the same place.
- Contact modal: the role is shown with the shared `Badge`, and the preferred currency gets its `CurrencyIcon`. The currency picker's search input reads "Search currency".
- **Profile & settings, second pass.**
  - The Profile section is a read-only card in the contact modal's layout: avatar, business name, login email, an Edit button, then the business details printed on invoices. Edit swaps the card for the form in place, with Cancel and Save.
  - The wallet address is a copyable field: an input-styled box with a Copy button and "View on Explorer" on its label row. This is the new `CopyField` in `CopyValue.tsx`.
  - The explorer rows show each explorer's logo: Solana's mark from the existing web3icons token set, and Solscan's own favicon at `public/brand/solscan.png`, used only to identify the link target.
  - Log out is a settings row.
  - Spacing: 32 px between sections, 12 px from a section title to its cards and between cards.
  - Icons in the modal render at 18 px. The SVGs keep their 24-unit viewBox, since changing the viewBox would crop the paths. The sheet close icon is now 18 px for every sheet.
  - `DetailItem` and `currencyName` moved to `components/ui` so the contact and profile cards share them.
- **Card title rows are centred on their action.** `CardHeader`, the two insight cards and the Stablecoin title centre the title vertically with the 32 px segmented tabs, which used to hang below a top-aligned title.
- **Table tool buttons** (Sort, Search, New, and compact pickers via `toolButtonClass`) use 12 px text on phones and 14 px from `sm`.
- **Sheets take initial focus themselves.** `showModal()` focused the first focusable element, the Close button, and phones drew its focus ring after a plain tap. The dialog is now `tabIndex={-1}` and receives focus unless the caller passes `initialFocus` (a confirm's Cancel, an editor's first field). Tab reaches Close next, and Esc still closes.
- **Chart empty messages are centred on the card**, not on the plot (which sits low in the card). A new `ChartEmptyOverlay` renders as a direct child of a `relative` card. `ColumnChart` takes `emptyOverlay={false}` so it draws only the ghost columns. This applies to Expected incoming USDC, Spending by supplier, and the Overview Earnings and Expenses cards.
- **Spending by supplier dropped its caption** ("N verified payments in … · USDC on Solana"). The headline keeps the same 48 px slot, so the card stays the same height as Expected incoming USDC.
- **Filler text removed** (user: "remove filler text, it's well understood").
  - **Removed:** the insight card captions (counts plus "USDC on Solana"); the headline slots shrink to one line and both cards stay 278 px. Also the descriptions under the contact Payments sections, the New contact sheet, the receipt's Download/share card and the profile Solana wallet card; the explorer row notes; the reporting-currency hint; and the date range repeated under the export period picker.
  - **Moved into InfoTips:** the export scope note and the Stablecoin footer.
  - **Kept:** safety and money notices (don't pay again while pending, private-key warning, public-link warning, verify wallets out-of-band, indicative-fiat notes in the invoice and payment flows) and the empty states.
- **Balance card: the "19.00 USDC · USD value indicative" line is removed** at the user's request. This **deviates from CLAUDE.md** ("show the actual USDC amount and network next to any fiat label, and label fiat values as indicative"). The headline keeps its "≈", and screen readers still hear "US dollars, indicative (19.00 USDC)". "Balance unavailable right now" still shows when the balance can't load.
- **"Your Rates" is now "Exchange Rates".** The small segmented control never wraps a label.
- **Exchange Rates currency picker** sits right after the value as its unit ("1 USDC = 4.41704 [MYR ▾]"), so the hero is the number alone (the code is screen-reader text). It uses a new `compact="prominent"` Picker trigger: 36 px, grey fill, darker border, ink semibold 14 px, with a 44 px hit area.
- **The USDC price currency picker moved into the balance card's first row**, at the end of the "1 USDC = …" pill, as a new `compact="chip"` Picker trigger: a 24 px dark chip (`brand-950` with white code and chevron, so it reads clearly as a control inside the white pill; user: "make the dropdown pill more obvious". It was a translucent `onDark` chip, then a grey one when the pill turned white) with the code and a chevron, and a 44 px hit area. The account menu no longer has the "USDC price in" row. The balance card is no longer clipped (`overflow-visible!`); its artwork layer clips itself to the card's corners, so the picker's menu can open past the card. Dropdown panels set their own `text-ink`, so they read the same when opened from a dark surface.
- **The Exchange Rates picker** (`compact="prominent"`) has a white fill with the darker border.
- **One dash pattern for every chart** (`components/ui/chart-style.ts`). Before, line-chart gridlines were 2/3, quote-band lines 4/4, the band's legend swatch was a CSS-dashed square, and the column charts drew a CSS dashed border per column that restarted at each column. Now:
  - Every dashed line uses `CHART_DASH` "3 3". Gridlines stay light at 1 px; the quote band stays darker at 1.5 px.
  - Legend items can be a dashed-line swatch (`dash`) drawn with the same pattern.
  - The column charts' zero line is one continuous dashed line.
  - The ghost hatch is one class (`CHART_GHOST_HATCH`, neutral-300), shared by the column charts and the supplier bars.
- **The Comparison tab no longer compares USDC with PYUSD.** It ranks the five currencies where 1 USDC gained the most in the last 24 hours ("Best for your USDC", `bestForUsdc`), as bars sized by the gain, each with its 24 h change and current rate.
  - It uses the same `/api/prices` data as the Global USDC prices list, so there are no extra CoinGecko calls.
  - A 7- or 30-day ranking was considered and not built: it would need a history call per currency (about 19), against CoinGecko's rate limits.
  - The Worker still fetches the PYUSD series in `/prices/usdc-history` (`COMPARE_COINS`), which the UI no longer shows. Removing it would save a CoinGecko call per history fetch.
- **The Stablecoin card's "Powered by CoinGecko" credit sits on the title line**, right after the title and its info tip, instead of on its own row. Its 44 px hit area comes from a pseudo-element. The info tip's Comparison note now describes the 24 h ranking; it still mentioned PYUSD.
- **The Stablecoin card is now "Stablecoin Data"** and its info tip is removed (user decision). "Powered by CoinGecko" sits 6 px after the title. The tip's price-safety explanation (fresh prices only, the peer cross-check, the peg pause, reference not guaranteed) no longer appears in the UI. The behaviour is unchanged and still documented here and in PLAN.
- **Contact rows show the contact's seeded avatar** (`UserAvatar seed={c.id}`, the same seed the contact modal uses) in place of the country flag or initial. The preferred-currency code still shows under the role badge on the right.
- **The Stablecoin Data card drops the USDC Peg view** (user decision). It now has two tabs, Exchange Rates and Comparison.
  - The Exchange Rates currency picker moved from beside the hero value into the header, right after the tabs. It is the smaller 32 px `compact="prominent"` trigger (the height of the small segmented control) with a 16 px flag.
  - On Comparison the picker is `invisible` and disabled: it keeps its space so the tabs don't slide, and it drops out of the tab order. The hero now reads "1 USDC = 4.41704 MYR" with the code visible.
  - The peg check itself is unchanged. Quotes still pause when USDC/USD leaves `USDC_DEPEG_MIN/MAX`; it just isn't charted any more.
  - The Worker still returns `usd` and `pegBand` in `/prices/usdc-history`, and `LineChart`'s `band` and the dashed legend swatch are now unused in the UI. Both are left in place for now.
- **The balance card's USDC price pill no longer shows the 24 h change** (user decision). It shows "1 USDC = {price}" and the currency picker only. The 24 h changes are still in Stablecoin Data (Global USDC prices and Comparison).
- **The Stablecoin Data currency picker sits before the tabs** (user decision). It is the left edge of the header controls, so its panel now opens from the trigger's left edge (new `panelAlign="start"` on Picker/CurrencySelect; the default stays `"end"`) and stays on screen at 390 px. On Comparison it is still invisible but keeps its space, so the tabs don't move. On a phone that leaves an empty gap before the tabs on Comparison.
- **Invoice and bill rows show the issue date as well as the due date** (user decision): "Issued {date}" over "Due {date}" ("Issue date" for drafts, whose date is only planned).
  - From `lg` they get their own column between the name and the amount. The amount column is at least 12 rem wide there, so the dates line up row to row for any usual amount.
  - Below `lg` there isn't room for a third column (at 640 px it crushed the name), so the dates sit under the amount, right-aligned.
  - Long amounts now wrap with `overflow-wrap: anywhere` instead of `break-word`. Before, a 17-digit worst-case total overflowed its column and overlapped the contact name on phones.

## 2026-12-14: Guest payments (Solana Actions, Blinks, QR) and wallet sign-in (user request)
The customer side of an invoice link used to need a Privy sign-in. That created a new, empty embedded wallet the customer had to fund first, and it quietly created an `app_users` row for them. Business users could only sign in with Google or email.

**Wallet sign-in (business users).**
- Privy adds `"wallet"` to `loginMethods`, which is Sign-In With Solana. It uses `externalWallets.solana.connectors = toSolanaWalletConnectors()` and lists Phantom, Solflare, Backpack and detected wallets.
- Privy stays the only auth provider. A wallet login gives the same Privy access token (`sub` = DID), so `requireAuth` is unchanged.
- **This overrides the 2026-12-06 "Google + email only" and "only `wallet_client_type=privy` counts" decisions.**
- `adapters/privy/users.ts` returns the embedded wallet when there is one. Otherwise it returns the first linked external Solana wallet. Privy links that wallet with a SIWS signature, and we still read it from Privy's server API, never from the client.
- `/api/me` exposes `wallet.kind` (`embedded` | `external`) and `wallet.client`.
- **The wallet a user signs in with is their business wallet** (user decision): invoice payments land there, and bills are signed in that wallet. `createOnLogin` stays `users-without-wallets`, so wallet-login users get no embedded wallet.
- An email/Google user who later links Phantom keeps the embedded wallet as their business wallet.
- Profile hides "Export private key" for external wallets. `PayWithUsdc` offers "Connect Phantom" when the signed-in wallet isn't currently connected.
- **Dashboard step (manual):** enable the Wallet login method with Solana in the Privy dashboard, and set allowed origins.

**Guests pay from their own wallet, no account.** One Solana Action backs every surface:
- `GET/POST/OPTIONS /api/actions/invoices/:token` (`routes/actions.ts`, `services/guest-pay.ts`).
- The GET is the Blink card: the indicative USDC from the cached price, with no quote row. It is also a valid Solana Pay transaction-request GET.
- The POST takes `{account}`, creates a **fresh quote at that moment** (the 60 s TTL starts when the wallet asks), and returns the transfer for that wallet.
- `public/actions.json` maps `/checkout/*` to the Action.
- Actions headers are `X-Action-Version: 2.4` and `X-Blockchain-Ids` (Devnet genesis), with CORS `*`.
- **Errors on Action routes** are `{ message, error: { code, message } }`: the spec needs the top-level `message`, and our standard shape is kept alongside it.

Where customers see it:
- **In-page checkout:** "Connect wallet" uses Privy `connectWallet()` (connect only, no login). Then `POST /api/public/invoices/:token/pay` returns the same build. The wallet signs (`useSignTransaction`), and `POST /api/public/payments/submit` broadcasts through our RPC (guest intents only, exact bytes). The page then polls `/payments/verify`.
- **Two taps:** a guest always sees the exact USDC and the fee before approving.
- **QR (desktop):** `solana:<https action URL>`, a Solana Pay transaction request, rendered with `uqr` (new dependency, zero-dep, ~10 KB). The phone wallet sends the transaction itself. While the QR is open, the page calls `POST /api/public/invoices/:token/sync` every 5 s. That runs `settleByReference` over the invoice's last 3 quotes from the last 30 minutes. The cron would also catch it within a minute.
- **Mobile without an injected wallet:** "Open in Phantom / Solflare" universal links reopen the page in the wallet's browser.
- **Blink link:** invoice detail has "Copy Blink link" (`https://dial.to/?action=solana-action:<url>&cluster=devnet`).
- **Not done:** native unfurling on X needs the Dialect Actions registry, and Phantom renders Blinks on X only for registered actions behind an opt-in experimental flag. That is mainnet-oriented and out of scope on Devnet.
- **Fallback:** "Sign in with email instead" keeps the embedded-wallet path. It now shows a "your wallet has no USDC yet" funding hint before the quote and refreshes the balance every 5 s.
- **Paid invoices get a customer receipt:** `GET /api/public/invoices/:token/receipt`, shown at `/checkout/:token/receipt`. It is the same receipt DTO with `kind: "invoice"` and roles swapped. **`reportingRate` is always null there:** the business's reporting valuation is private.

**Guest fee sponsorship, capped per invoice** (user decision):
- Guests have no DID, so sponsorship usage and the fee ledger are keyed `guest:<invoice id>`. `fee_sponsorships.privy_user_id` is text, so no migration was needed.
- Cap: `GUEST_SPONSORED_TX_DAILY_CAP` (5) sponsored transactions **built** per invoice per UTC day, plus the existing ATA cap and fee-payer balance floor. Usage is counted at build time because a Blink or QR wallet may broadcast the transaction itself.
- Past the cap, or when the SOL price is unavailable (we won't guess a cost), the guest pays the fee in SOL. Guests are never charged USDC.
- **The fee payer signs guest transactions first**, at build time, because the wallet may send it itself. Its signature covers exactly the server-built message: a USDC transfer from `account` to this invoice's recipient with this reference. The fee payer is never a token authority.
- A transaction that doesn't land costs nothing. `checkAndBroadcast` accepts `presignedBy` and requires that signature to still be there.
- The guest's ledger row is written **at settlement**: `settleByReference` checks the stored intent's `presignedSignature`. Dropped transactions never count as spend.
- Risk accepted: anyone holding an invoice link can make the platform sign up to the cap per day. Each signature is only useful for paying that invoice.

**Transfers pin `SetComputeUnitPrice(0)`.** Per Phantom's docs, Phantom adds priority fees to any transaction that has no signatures and no compute-budget instruction. That would break the "signed exactly what we prepared" check for external wallets. Zero is fine on Devnet. A mainnet move would price it, along with the sponsored fee.

**Copy:** the "no Devnet wording" rule (2026-12-10) is kept for labels. Guest instructions name Devnet only where the payer's wallet must be switched to it ("set to Devnet", faucet hints), as the existing faucet hints already did. The Blink card (rendered outside the app) says "Solana Devnet. Test tokens only."

**Not yet exercised for real:**
- Phantom wallet login.
- Connect-only payment.
- QR scan from Phantom mobile.
- A dial.to Blink payment.
- Privy `useWallets`/`useSignTransaction` with an external wallet while signed out.

All are covered by mocked tests only until they're run on Devnet through a tunnel (Blinks and phone wallets need public HTTPS).

## 2026-12-14: Pivot to lucky packets (user request)

**The product is now hosted lucky-packet draws.** Invoicing, bills, contacts, exports, the business dashboard, guest invoice checkout and the cash-out guide are **deleted, not hidden** (user: "Omit the invoicing part. we're pivoting fully now"). Every invoice-era entry above is superseded where it conflicts with this one. A tarball of the pre-pivot tree is in `.context/pre-pivot-snapshot.tar.gz` (local only). The plan is `docs/PLAN.md` (rewritten).

**Flow:** a host funds a fixed pool in **USDC or SOL** into a platform vault, sets max winners and an entry deadline, and shares one link (`/p/:token`). Visitors answer Yes/No; Yes signs in with Privy (email, Google or a Solana wallet) or enters through the **Blink**. The host approves entrants by hand, then runs **one draw**. Every approved entrant gets a random share, paid automatically from the vault, and the leaderboard ranks the wins.

**Custody: a platform vault** (user decision). `VAULT_SECRET` is a Devnet keypair, separate from `FEE_PAYER_SECRET`:
- The vault signs only server-built transfers: payouts that a committed draw created, and the refund of a cancelled or undrawn pool to the host's funding wallet. The fee payer pays fees and new-account rent and is still never a token authority.
- A hot key in a Worker secret is acceptable on Devnet only. Mainnet would need a custody program or a KMS, which is out of scope.
- **Automatic refunds** happen only for a cancelled packet, or one still open `PACKET_DRAW_GRACE_HOURS` (48) after its deadline. This is a packet-only exception to "no automatic refunds".

**Settlement assets: the configured USDC mint, or native SOL**, chosen per packet. Winners are paid in the pool's asset. No swaps, no other tokens. Minimum share: 0.01 USDC or 0.001 SOL; a SOL transfer to a new account must reach the rent-exempt minimum (890,880 lamports). A pool must cover `max winners × minimum`.

**The split** (`shared/money/lucky-split.ts`, user: "randomized … moderately fair"):
- Every winner gets the minimum. The rest is split by random integer weights in `[PACKET_SPLIT_SPREAD_LO, HI]` (400..1600), floored in bigint, with leftover base units handed out by largest remainder (random ties). Entrants are shuffled (Fisher–Yates) first. Randomness is `crypto.getRandomValues` with rejection sampling.
- Shares sum exactly to the pool, everyone's expected share is `pool / n`, and no win is more than 4× another (1600 / 400; the minimum floor absorbs rounding). The classic "double average" red-envelope method was rejected: it can hand one person almost everything.
- Trust: the draw is server-side randomness. A commit-reveal seed would be the stretch goal.

**CoinGecko: lucky coins** (user decision). Each win is themed after one of 12 fixed coins: USDC, USDT, PYUSD, SOL, BTC, ETH, BNB, XRP, ADA, DOGE, TRX, LINK (user: "limit the trendy coin to stablecoins, solana and 8 other bluechips"). At draw time `/coins/markets` ranks them by 24h change and the biggest win gets the best performer; themes cycle past 12 winners. No market data means no themes, never invented ones. The snapshot is stored on each payout. Also: pools can be sized in fiat (converted with a fresh price, rounded up, stale-price and depeg guards apply), and every amount carries an indicative fiat value. Payout value is captured at settlement and never rewritten. `GET /api/prices/assets?currency=` (new, public) feeds the host form's live conversion and the wallet card.

**Blinks** (`services/packet-actions.ts`, `routes/actions.ts`):
- `GET /api/actions/packets/:token` is the card: "Enter the draw" with a name parameter, plus "Open in app". It is disabled after the deadline or the draw.
- `POST …/enter` with `{account}` returns a **gas-free join transaction**: one SPL Memo the wallet must sign, with the platform fee payer pre-signed as fee payer. No funds move. The transaction id is the fee payer's signature, known before the wallet signs, so the entry is stored `unverified` with it as `proof_signature`. A confirmed status proves the wallet signed that exact message. `links.next` posts to `…/entered`, which confirms it; the cron finishes any the callback missed and drops expired ones.
- The memo uses **SPL Memo v2** (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`), the one wallets and explorers recognise. It is pinned explicitly because `@solana-program/memo` 0.16 defaults to a newer deployment (`Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH`) and exports this one as `LEGACY_MEMO_PROGRAM_ADDRESS_V3`. The instruction format is the same.
- `public/actions.json` maps `/p/*` to the Action, and `public/blink/packet.png` is the card icon. Solana Pay QR (`solana:<action url>`) uses the same endpoints.
- Bounds on fee-payer spend: at most 5 unverified attempts per wallet per packet, a waiting cap of `min(500, 5 × max winners)` per packet, and the public rate limiter. **The per-IP daily cap from the plan was dropped**: Blink proxies (dial.to, wallets) can share IPs, so it would block honest entrants.
- Native unfurling on X still needs the Dialect registry and is out of scope.

**Data model** (migration `1765009000000_lucky_packets`): it drops `invoices`, `invoice_items`, `contacts`, `quotes`, `payments` and `fee_sponsorships` (and every `settle_payment` overload), renames `app_users.business_name` to `display_name` and drops `billing_details`. New tables: `packets`, `packet_entries`, `packet_payouts`, and an append-only `vault_ledger`. Frozen columns are enforced by triggers. Five tracked functions each lock the packet row: `fund_packet`, `decide_entries` (ids as **jsonb**, because Hasura `uuid[]` function arguments are awkward), `run_draw` (refuses unless the approved set, the sum and every minimum match), `settle_payout` and `cancel_packet`. The `/api/transfers` route is gone too: it recorded wallet transfers as `payments` rows, which no longer exist.

**Payout safety:** signature and `attempts` are recorded before broadcast. A payout is requeued only once its blockhash has expired unseen (checked with `searchTransactionHistory`), and flagged for review after 5 attempts. An errored transaction is settled as review. Every 10 minutes the vault check compares on-chain balances with the ledger (owed minus in-flight) and logs a warning on a shortfall.

**Web:** routes are `/` (Hosting + Entered), `/host` (a routed modal), `/packets/:id` (fund, share, approve, draw, payouts, cancel), `/p/:token` (public, standalone) and `/profile` (a flat modal). The invoice tabs are gone; the balance card is now a wallet card (USDC + SOL, indicative total, "Host a packet"). Per the user: **no filler copy and no card inside a card**: sections inside a card or modal are split by hairlines. The win reveal animates colour only (`animate-reveal-ink`). Long lists are capped: entrants page at 20 with search, and the leaderboard shows the top 10 plus your own and any in review.

**Config:**
- New vars: `PACKET_MAX_ENTRANTS`, `PACKET_MAX_POOL_USDC`, `PACKET_MAX_POOL_SOL`, `PACKET_DAILY_CAP_PER_HOST`, `PACKET_DRAW_GRACE_HOURS`, `PACKET_SPLIT_SPREAD_LO/HI`.
- New secret: `VAULT_SECRET`; `FEE_PAYER_SECRET` is now required.
- Removed: the gas-sponsorship allowance, the quote TTL and the guest-payment vars.
- `bun run cf-typegen` needs Node ≥ 22.12 (wrangler); on Node 20 run `bunx --bun wrangler types`.

**Docs:**
- `CLAUDE.md`, `docs/PLAN.md`, `README.md` and the four project skills are rewritten for packets.
- The old invoicing plan is in git history.
- `GET /api/prices` and `/api/prices/usdc-history` still exist, but the SPA no longer calls them.

**Not yet exercised for real:**
- creating and funding a packet on Devnet;
- a Blink entry through dial.to, and a QR entry from Phantom mobile;
- the draw and its payouts, and a refund;
- the vault check.

Everything above is covered only by mocked route, service and job tests (209 tests). The test gaps are listed in the `solana-payments` skill. The migration has not been applied to the hosted database yet.

## 2026-12-14: Dev server hardened for tunnels
Previewing on a phone goes through a Cloudflare quick tunnel (`cloudflared tunnel --url http://localhost:5173`), which makes the Vite dev server public. Vite already refused `.env` and the Cloudflare plugin refused `.dev.vars`, but **`/.secrets` (the Nhost CLI secrets file), `.context/` and `.notes/` were served**. `vite.config.ts` now sets `server.fs.deny`, which replaces Vite's defaults, so it repeats them and adds `.dev.vars*`, `.secrets`, `.nhost/`, `.wrangler/`, `.context/`, `.notes/` and `.claude/`. All of these return 403 through the tunnel. Scootch's `/api/notes` stays reachable, so phone notes work. Stop the tunnel when you're done.

## 2026-12-14: Packet unveiling
The user wanted opening a win to look like a stop-motion reference: a green string-tie envelope, seen from above on a dark stage, that unwinds and unfolds to reveal a card of repeated words. They chose **real 3D with three.js** and a **green** envelope.

- **Dependency:** `three` 0.187.0 and `@types/three` 0.187.0, both pinned and approved by the user. It is a **lazy chunk**: `unveil-scene.ts` is only imported dynamically, and a winner's packet starts loading it before they tap Open. The chunk is about 566 kB (143 kB gzipped), and no entry chunk includes three.
- **Scene** (`features/packets/unveil-scene.ts`): paper flaps are `ShapeGeometry`, two faces per sheet, turned on their hinges. Shut flaps rest a few degrees open, so their edges cast a shadow. The string stays tied to the button: it unwinds while the flap is shut, rides on the flap as it opens, and trails out from under it. The card is a canvas texture: rows of the coin's name, then the coin, the label and the amount. The coin logo comes from CoinGecko's image CDN, which sends `Access-Control-Allow-Origin: *`; without it the card shows a monogram. The light is fixed and the camera is top-down and never moves.
- **three r187:** `PCFSoftShadowMap` was removed, so the scene uses `PCFShadowMap` with `shadow.radius`.
- **Light and backdrop:** the lighting is kept simple: one soft `SpotLight` key from the top left, aimed at the open envelope, plus a low ambient and a fill. Its pool lights the envelope and fades out across a matte charcoal backdrop, which is a real plane under the whole screen and catches the shadows. The canvas runs under the header and footer, so the backdrop has no edge. The camera stays straight down and pans to frame the envelope between them. While loading, and in the flat fallback, a CSS gradient matching the pool stands in.
- **Gotcha:** `NeutralToneMapping` subtracts the lowest channel from near-blacks, which turned the charcoal olive. The backdrop sets `toneMapped: false`; the paper is still tone mapped.
- **Motion exception:** the no-heaving rule (colour only, shapes stay still) still holds everywhere else. This is a one-shot animation of about 2.9 s that the user starts with a tap. It has Skip, nothing loops or idles afterwards, and with reduced motion the envelope is shown already open.
- **Fallbacks:** if WebGL or the chunk fails, the same card is shown flat in HTML. The overlay is a native `<dialog>`, and a status line announces the result to screen readers.
- **Gotcha:** each scene creates its own `<canvas>`. `dispose()` calls `forceContextLoss()`, and React StrictMode runs effects twice in dev, so a reused canvas handed a lost context to the second scene and it fell back to the flat card.
- **Once only:** a win opens with the envelope the first time. A flag in localStorage, `bayyare.packet-opened.<payoutId>`, then shows the result directly, with "Open again".
- **Dev only:** with `?data=` fixtures, the public packet page treats the viewer as signed in, so the win can be previewed without Privy.

## 2026-12-14: Pivot to a merchant mini ERP (user request)
The product changes again, the same day: lucky packets are removed. It is now a **mini ERP for small merchants**. Merchants log products (a catalogue with an optional stock count), ring up sales at a POS cart (a Solana QR, or cash, card or other logged by hand), see Shopify-style analytics, and export CSV records for their accountant. The user's choices were: remove packets entirely; POS cart plus manual logging; USDC, SOL and local stablecoins, with MYRC as the example; catalogue plus stock count, no variants. This entry **supersedes** the lucky-packets entry wherever they disagree. The packets tree is saved locally at `.context/pre-erp-snapshot.tar.gz`, which is not committed.

**Solana Pay transfer requests, not transaction requests.**
- The QR encodes `solana:<merchant wallet>?amount=&spl-token=<mint>&reference=&label=&message=`. SOL has no `spl-token`.
- The customer's wallet builds and sends the transfer itself. The server signs nothing and holds nothing, so the fee payer, the vault, the Blink/Actions routes, `public/actions.json` and both platform secrets (`FEE_PAYER_SECRET`, `VAULT_SECRET`) are gone. The customer pays the network fee.
- Any Solana Pay wallet works, and the wallet needs no public HTTPS URL.

**Settlement:**
- The server finds transfers by the request's `reference` (`getSignaturesForAddress`, oldest first). It verifies each one at `finalized` (`services/verify-payment.ts`): the transaction succeeded, the reference is present, the recipient is the merchant's wallet (or its ATA for the mint; ATAs are derived for the classic Token program only, so a Token-2022 mint would never verify, which is fine for USDC, MYRC and the test token), the mint is right, the amount was credited, and the payer is derived from chain data.
- It then records the payment with one Postgres function, `settle_sale_payment`, which locks the sale and gives a verdict of verified, underpaid or overpaid.
- At `confirmed` the UI shows "confirming". A sale is only Paid at `finalized`.
- The POS polls `POST /api/sales/:id/sync` every 3 s, and the cron (`jobs/sales.ts`) catches anything missed and expires stale requests.
- A matching payment on an expired or superseded request still settles if the sale is unpaid: sync and the cron look at requests created in the last 30 minutes (`SETTLE_WINDOW_MS`), so the window runs from the request's creation, not its expiry. A mismatch or a second payment goes to `review`. Refunds are off-app.

**Token registry (`src/shared/tokens.ts`):**
- `PayAsset = USDC | SOL | MYRC`.
- Each entry carries its decimals, CoinGecko id, peg currency, the env var holding its mint, and its peg band. Adding a local stablecoin takes one registry entry plus one env var.
- MYRC is `blox-myrc` on CoinGecko and pegged to MYR.
  - Its mainnet mint is `myrcAs6bpP2g5oGHZ3qpgrfZQAFkbo9KUHdqYDXMjGv`: 6 decimals on the classic SPL Token program, checked on mainnet RPC.
  - CoinGecko had it at about 0.988 MYR, so its band is **0.97–1.03** (`MYRC_DEPEG_MIN/MAX`).
  - MYRC has no Devnet mint. `scripts/devnet-test-token.ts` (`bun run devnet:token create | mint <mint> <wallet> <amount>`) creates a 6-decimal stand-in on the classic program, using `DEVNET_TOKEN_AUTHORITY_SECRET` from `.dev.vars`. That key is local only and never read by the Worker. MYRC is offered only when `MYRC_MINT` is set.
  - The RPC faucet is closed (`requestAirdrop` returns 410), so fund the authority at faucet.solana.com first.

**Pricing:**
- At charge time a payment request freezes `amount_base_units`: the fiat total divided by a fresh CoinGecko price, **rounded up** (`fiatToAssetBaseUnits`).
- A missing, stale or nonpositive price blocks the charge (503). A stablecoin outside its peg band blocks it with 409 `stablecoin_depegged`.
- **At par:** when the sale currency is the stablecoin's peg currency (a ringgit sale paid in MYRC, a dollar sale in USDC), the quote is 1:1. It is still issued only after a fresh, in-band price.
- Requests live for `PAY_REQUEST_TTL_SECONDS` (600). Switching asset supersedes the active request.
- A payment's fiat value is captured at settlement and never rewritten.

**Stock:** `stock_qty` is nullable (null means not tracked) and may go negative, since overselling happens. Stock is taken inside the DB function when a sale becomes paid: at record time for manual sales, at settlement for QR sales. Voiding a paid manual sale restocks it. A paid QR sale can't be voided. Prices always come from the DB, never the client.

**Data:** migration `1765010000000_merchant_commerce`. It drops the invoicing tables, the packet tables and their functions, keeps `app_users` (renaming `display_name` back to `business_name` where needed), and adds `products`, `sales` (per-owner `seq` shown as S-0001, frozen once paid), `sale_items`, `payment_requests` (immutable except `status`) and `payments` (immutable). The tracked functions are `record_sale`, `open_sale`, `replace_payment_request`, `settle_sale_payment`, `expire_payment_requests` and `void_sale`. The unapplied `1765009000000_lucky_packets` migration is deleted. **The new migration has not been applied to hosted Nhost.**

**API:**
- `/api/products`
- `/api/sales`: manual record, `checkout`, `:id/request`, `:id/sync`, `:id/void`
- `/api/analytics?from&to`: UTC days, paid sales in the base currency, a 5,000-row cap with a `truncated` flag, other currencies listed and left out
- `/api/exports/{sales,items,payments,products}.csv`: RFC 4180, BOM, a formula-injection guard, and 413 past 10,000 rows
- Also `/api/me`, `/api/profile` (`businessName`, `baseCurrency`), `/api/prices/assets` and `/api/currencies`

**Web:**
- Tabs are Overview, Sell, Sales and Products. Profile, products/:id and sales/:id are routed modals.
- **Overview:** period control; tiles for gross sales (full width on phones), orders with units, and average order; daily chart; channel and asset breakdown with exact token amounts; top products; low stock; recent sales.
- **Sell:** catalogue, cart with a custom item, payment method, and a QR sheet with an asset switch, countdown and live status. The cart persists in sessionStorage.
- Profile gained Export records.
- `Picker` no longer shows an empty icon disc for options without icons.

**Config:**
- Removed: `PACKET_*`, `FEE_PAYER_MIN_LAMPORTS` and both platform secrets.
- Added: `MYRC_MINT`, `MYRC_DEPEG_MIN/MAX`, `PAY_REQUEST_TTL_SECONDS` and `PRODUCT_MAX_COUNT`.
- Dependencies removed: `three`, `@types/three` and `@solana-program/memo`. `uqr` draws the QR.

**Tooling:** the vitest reporter crashed earlier on Node 20 (`Map.groupBy is not a function`). `bun run test` now passes as is, but if it recurs, run with `--reporter=json --outputFile=…`. `bun run cf-typegen` still needs Node ≥ 22.12; otherwise use `bunx --bun wrangler types`.

**Verified so far:**
- `check`, `typecheck`, `test` (191 tests) and `build` all pass.
- The Overview, Sell (QR sheet), Sales, sale modal, Products and Profile render with the `?data=` fixtures, screenshotted headless at 390 px.

**Not yet exercised for real:** anything against hosted Nhost (the migration isn't applied), a real Solana Pay scan and settlement on Devnet in USDC, SOL or test MYRC, the cron, and CSV downloads against real data.

**Corrections after a docs review (same day):**
- Only `replace_payment_request`, `settle_sale_payment` and `void_sale` lock the sale row. `record_sale` and `open_sale` lock the merchant's `app_users` row, which serialises sale numbering. `expire_payment_requests` is a plain bulk update.
- `up.sql` drops the old invoicing `app.payments` table, and the new merchant table has the same name. **Apply the migration once**: re-running it on a live schema would delete the merchant payments.
- The rate limiter (`PUBLIC_RATE_LIMITER`, 30 per minute per IP) was defined but never mounted. It now guards `/api/currencies/*` and `/api/prices/*`, with a test.
- A ringgit sale paid at par in MYRC is still valued at the market price captured at settlement (about 0.988 MYR), so the recorded value can sit slightly under the sale total. This is deliberate: never a fabricated price.
- `/api/prices` and `/api/prices/usdc-history` are still mounted, but the SPA doesn't call them.

## 2026-12-14: UI kit on shadcn/ui (user request)
The user asked to "use shadcn as the UI for the components, and restyle it to our aesthetics".
- **Setup:** shadcn v4 (`components.json`, style `radix-nova`) on **Radix**, chosen over Base UI for maturity.
  - Generated files go to `src/web/components/ui/shadcn/`, not `ui/`, because `button.tsx` and our `Button.tsx` collide on macOS's case-insensitive filesystem.
  - The root `tsconfig.json` gained `paths` only so the CLI finds the aliases; `tsc -b` still uses the referenced projects.
- **Dependencies added:** `radix-ui`, `class-variance-authority`, `cn` (shadcn's clsx + tailwind-merge replacement), `tw-animate-css`, `cmdk`, `react-day-picker`, `date-fns`, plus `shadcn` as a **dev** dependency for `shadcn/tailwind.css` (its data-* variants). Not added: Geist (Katagami stays) and `lucide-react`; generated files use our MingCute icons, plus a new `MoreIcon`.
- **Styling:**
  - shadcn's semantic variables are bridged onto our tokens at the end of `styles.css`. Radii, fonts and the `--color-chart-*` tokens are deliberately not overridden: shadcn's init would have replaced our chart colours and font.
  - Every generated file is restyled: 40 px controls with 44 px hit areas, the ink focus outline, our radii and shadows, no `dark:` classes.
  - Overlay motion matches what we had before: sheets slide up and fade, menus and popovers fade with a 0.97 scale, snappy 160 ms, none under reduced motion.
- **APIs kept:** our PascalCase components keep their props and exports, so pages didn't change. The one exception is `Calendar`'s internal props. `Dropdown.tsx` and the hand-rolled calendar grid helpers were deleted. Charts stay custom, since shadcn's chart needs Recharts.
- **`cn` is configured** (`createCn` in `src/web/lib/utils.ts`, with a test) for our custom tokens. With the defaults it silently dropped `border-hairline` next to a border colour, and read `text-label` as a colour, so `text-ink text-label` lost the ink.
- **Lint:** `biome.json` relaxes five upstream-pattern rules for `ui/shadcn/**` only.
- **Behaviour changes:**
  - Confirm dialogs have no X and ignore backdrop taps (Esc and Cancel still say no).
  - Esc closes only the top layer.
  - Focus returns to whatever opened a sheet.
  - `InfoTip` is a popover (works on touch).
  - SegmentedControl arrows move focus without selecting (Radix radiogroup).
  - Text inputs stay 44 px tall.
  - The empty-state icon no longer floats.
  - Disclosure is no longer found by in-page search.
- **Verified:** check, typecheck, test (199) and build all pass. Headless screenshots at 390 and 1280 px (gallery, Overview, Sell, Sales, sale sheet, Products, Profile) match the previous look, and agents checked keyboard paths (combobox, calendar, sheets, confirm).
- **Not verified:** Privy's export-key window opened from inside a modal sheet (the page behind may stay inert), and `SortMenu`, which no page uses.

## 2026-12-15: Tablet-first layout, left rail (user request)
The user asked for a left sidebar "since it's like a mini ERP". Then they said the main device is a tablet on a counter stand, with "tappable and fast" ergonomics: "big card buttons and 3 grid column", pointing at a tablet POS photo. This replaces the mobile-first `max-w-md` shell.
- **Rail:** shadcn `Sidebar` (`ui/shadcn/sidebar.tsx`, restyled), rendered by `components/layout/AppSidebar.tsx`.
  - From 768 px (`use-mobile.ts`) it is a fixed 96 px rail, always open: `SidebarProvider` is controlled with `open` and a no-op `onOpenChange`, so there's no collapse state and no Cmd+B.
  - Items are 64 px tiles with the icon over the label, lime when active, in this order: Sell, Overview, Sales, Products, Export. The account avatar sits at the bottom and opens Profile & settings and Sign out.
  - Labels are always visible, because touch has no hover tooltips.
  - Below 768 px the rail is a drawer from the left (Sheet), opened by the menu button next to the wordmark.
- **Removed:** the header's tab menu and account chip. The header now holds only the phone menu row and the wallet card on Overview and Profile.
- **Export** is a routed modal at `/export` (`ExportModal`, wrapping `ExportRecords`) reached from the rail. It moved out of Profile.
- **Till (`/sell`):** three columns on tablets: rail, product tiles, cart. It takes the full screen height with no footer, and the tiles and cart lines scroll independently.
  - Tiles are at least 112 px: name, price, SKU, stock, and the count already in the cart.
  - The grid uses a container query: 2 columns on a portrait tablet or a phone, 3 on a landscape tablet, 4 on desktop.
  - The first tile is "Custom item" (it opens `CustomItemSheet`; it used to be an inline form in the cart). The last tile links to New product.
  - The cart has 48 px payment-method tiles (two by two), 48 px asset choices, and a 56 px Charge button that shows the total.
- **Other pages** sit in a centred `max-w-6xl` column next to the rail.
- **Verified:** check, typecheck, test (199) and build pass. Headless screenshots (with demo fixtures) at 1180×820, 820×1180 and 390×844 cover the till, the custom item sheet, the account menu, the phone drawer, Overview and Products. Not checked on a real iPad.

## 2026-12-15: Merchant migration applied to hosted Nhost (user go-ahead)
Live mode showed "Couldn't reach the database": Hasura answered every Worker query with `validation-failed`, because hosted still had the invoicing schema. The user approved backing up and applying the migration.
- **Backup** in `.context/backups/` (local, not committed):
  - every row of every `app` table: app_users 2, contacts 2, invoice_items 5, invoices 5, quotes 7, payments 0, fee_sponsorships 0;
  - the app functions;
  - the full Hasura metadata export.
- **Applied** with `.context/scripts/apply-merchant-commerce.ts`:
  - untracked the invoicing tables (untracking `payments` with cascade also dropped the `settle_payment` function tracking);
  - ran `up.sql` once through `run_sql` (the script refuses to run if `app.sales` already exists);
  - tracked the 5 tables with their custom names, the 11 relationships and the 6 functions as mutations.
  - `get_inconsistent_metadata` came back consistent.
- **Checked:**
  - Admin can query all 6 tables, and both `app_users` rows are intact.
  - The anonymous role and `x-hasura-role: user` get "field not found" and "no mutations exist".
  - All 26 GraphQL operations in `adapters/nhost` validate against the live schema (graphql-js `validate` on an introspection).
  - The `nhost:metadata` export matches the hand-written metadata apart from whitespace and relationship order.
- **Not yet checked:** a signed-in round trip through the UI (add product → sell → Overview → export). That is the next step in PLAN §7.

## 2026-12-15: Product photos, and the rail reordered (user requests)
**Photos** ("the inventories should have images"):
- **Storage:** each product may have one photo, stored in Postgres as a data URL (`products.image_data` plus `image_updated_at` as its version; migration `1765020000000_product_images`, additive). R2 or Nhost Storage would mean new infrastructure (Nhost Storage is out of scope), and a public image URL would break the "no public data routes" rule.
- **Upload:** the browser centre-crops the picture to a 384 px square and encodes it as WebP (JPEG where WebP isn't supported), at about 5–40 KB (`lib/product-photo.ts`). The picker uses `accept="image/*"`, so tablets and phones offer the camera.
- **Validation:** the Worker accepts only JPEG, PNG and WebP data URLs of at most 200,000 characters whose bytes match the declared type (`shared/product-image.ts`, with tests). SVG is never accepted because it can carry script. The DB enforces the same shape with a check constraint. The route has a 256 KB body limit and returns 413 above it.
- **Routes:** `PUT` and `DELETE /api/products/:id/image`, plus `GET /api/products/images?ids=…` (at most 100 ids, owner-scoped, `no-store`).
- **Loading:** product lists carry only `imageVersion`, never the image. Tiles ask for their photos, and the asks made within one frame are batched into a single request. Each photo is cached under its version.
- **Where photos show:** till tiles (photo on top, 3:2), cart lines and the Products list (48 px thumbnails), and the editor (Add / Change / Remove / Undo, uploaded on Save). Products without a photo show their initials.
- **Mock photos:** the dev fixtures use emoji-on-tint SVGs, clearly fake and dev only. The tote bag is left without one to show the fallback.
- **Verified:** check, typecheck, test (208, including 5 new route tests and the byte-check unit tests) and build. Headless screenshots at 1180×820, 820×1180 and 390×844. A real upload in Chromium: a 1200×800 PNG became a 384×384 WebP of 4.3 KB, saved and showed on the till.

**Rail:** the user asked for Overview, Shop, Sales, Products, Export, with no logo on the rail. "Sell" is renamed "Shop" with MingCute `shop` icons, and Products uses `package_2`. The phone drawer keeps the wordmark. The URL stays `/sell`.
- **Hosted:** `1765020000000_product_images` applied on 2026-12-15 with the user's go-ahead, after a backup (`.context/backups/hosted-app-pre-product-images-2026-12-15.json`: 1 product, 1 sale, 7 payment requests from the user's live testing, all untouched). Metadata is consistent and all 28 adapter operations validate against the live schema. Anonymous and `user` roles still see nothing. Not yet checked: a live upload from a real tablet.

## 2026-12-15: Overview hero is "Sales today"; one lime per screen (user requests)
- **Overview hero:** the "Your wallet" card (balances and the SOL price pill) is replaced by **Sales today** (`features/home/TodayCard.tsx`), which sits under the Overview title.
  - It shows today's paid gross in the base currency, the order count and the change vs yesterday. When anything came in on Solana it adds the actual asset amounts, with "Solana" (CoinGecko isn't needed for this).
  - Buttons: New sale (→ till) and View sales.
  - It uses the same `/api/analytics` query as the "Today" range.
  - The header now only holds the phone menu row. `features/market/display-currency.ts` was removed with the price pill.
- **Overview title:** 24 px (`text-2xl`).
- **Lime:** in the cart, only the primary action (Show QR / Charge) is lime. The picked payment method and asset are dark grey (`neutral-800`, white text).

## 2026-12-15: Live CoinGecko prices in the dev demo (user request)
The user asked for the CoinGecko API to power the `?data=` demo. The fixtures' merchant data (products, sales, balances) stays fake and labelled, but prices are now real:
- **How:** in every mode except `worst`, the fixtures call the Worker's real public routes with plain `fetch`, since `api()` would send them back into the fixtures. `/api/prices/assets` uses the same CoinGecko client and key as production, and `/api/currencies` returns CoinGecko's supported_vs_currencies filtered to ISO 4217. Prices are memoised for a minute per currency, because the route allows 30 requests a minute per IP.
- **Quotes:** demo QR checkouts and asset switches quote from the live price, rounded up to base units. They refuse prices that are missing or stale, and stablecoins outside their peg bands (the bands are mirrored from `wrangler.jsonc`), with the real error codes. MYRC in a ringgit sale is 1:1 at par. The seeded sale history is priced at today's live price.
- **Fallbacks:** `worst` keeps its extreme made-up prices for stress testing. If CoinGecko is unreachable, demo QR checkout shows `price_unavailable` instead of using a fake price. A fixture QR sale still never turns paid.
- **Verified in Chromium** at 2026-12-15 02:49 UTC: a 9.00 MYR cart quoted 2.154365 USDC (live 4.17757 MYR/USDC), 0.038776044 SOL (live 232.10 MYR/SOL) and 9.00 MYRC at par (live 0.9977 MYR, inside the 0.97–1.03 band).

## 2026-12-15: Grey page wash, soft shadows, no "Other" at the till (user requests)
- **Page wash:** the top-of-page gradient is neutral grey (`--color-page-wash: #ebebeb`) instead of lime.
- **Segmented controls:** the track has a faint inner shadow (`shadow-segment-track`). The active segment has a soft lift (`shadow-segment`, lighter than a button's) and, on lime, a faint ring. The till's asset picker uses the same lift on its dark-grey pick. All shadows were softened again at the user's request.
- **Cards:** every `Card` and the till tiles have a soft shadow (`--shadow-card`). New shadow tokens are registered in `lib/utils.ts` so `cn` merges them.
- **Till:** "Paid with" offers Solana QR, Cash and Card in one row. "Other" is gone from the till UI, but the API's `other` channel stays, so older sales and exports still show it.
- **The Overview's Sales today card wears the merchant's Loops avatar instead of the risograph seigaiha** (user decision, 2026-12-15).
  - The same DiceBear Loops pattern and seed (Privy id) as the sidebar avatar, through a new `useLoopsArt(seed)` in `UserAvatar.tsx`. It returns the SVG plus its seeded background colour.
  - That colour, one of Loops' twelve dark 700-shades, all at least 4.5:1 against white, fills the card. The pattern sits at the right at full card height and fades out toward the text with a CSS mask. On phones it's cropped to the right 34 % so it stays clear of the text.
  - Secondary text is white at 85 %. That is at least 4.08:1 on the lightest colour (amber-700); every primary line stays full white.
  - Until `/me` loads, the card is a plain neutral-800 fill with no pattern.
  - The tiles turn slowly, using DiceBear's own keyframes (26–43 s per turn), as in the sidebar avatar. Under reduced motion it's a still SVG.
  - Removed: `SeigaihaPattern.tsx`, `riso-seigaiha.ts` and the `riso-yellow`/`riso-teal` tokens. They're archived in `.context/riso/archive-2026-12-15/`.

## 2026-12-15: Overview sparklines, Orders note removed, "View all sales" footer

- Each Overview stat tile (Gross sales, Orders, Average order) has a decorative `Sparkline` (`components/ui/Sparkline.tsx`) under the number, drawn from `analytics.daily` (average = gross ÷ orders per day, 0 on a day without orders). Hover, tap or focus it (then ←/→) for a tooltip with that day's date and value, the same interaction as `LineChart`. A one-day range (Today) draws a dashed baseline so the tiles keep one height.
- The Orders tile has no note anymore (the units · previous-period line was filler).
- Recent sales: the header "All sales" link became a full-width "View all sales" button in the card footer (secondary, not lime).
- **Overview charts get x-axis dates, 3–4 per chart** (user decision, 2026-12-15). `tickIndices(length, count)` in `components/ui/chart-ticks.ts` (tested) always picks the first and last day plus evenly spaced days between, labelled "Dec 9" (`tickDate`).
  - The stat-tile sparklines take an optional `tick` per point. They show 3 labels in a narrow tile and 4 from 14 rem (a container query). The end labels sit flush with the tile edges.
  - The Sales column chart labels the same 4 days. It used to label every day up to 10 days and nothing beyond that.
- **"How customers paid" is gone from the Overview** (user decision). Its row is now Recent sales beside Top products; Low stock follows. Recent sales loads on its own, so it still shows while the analytics load or fail.
  - The per-channel and per-asset split is no longer on screen. The analytics API still returns `byChannel`/`byAsset`: the Sales today card uses `byAsset`, and the CSV export carries the payments.
- **Overview charts use the primary colour** (user decision). The Sales columns are `brand-400`. The sparklines draw a `chart-lime` (brand-700) line over a `brand-400` fill: lime alone on white is about 1.2:1, too faint for a 2 px line. `Sparkline` gained `areaColor` for this. The stat tiles now show exactly 3 x-axis dates (first, middle, last); the Sales chart keeps 4.
- **The cart's − and + sit on one neutral surface** (`bg-neutral-100`, `rounded-control`) with the quantity between them, so they read as one stepper. The buttons stay 44 px, and their hover is `neutral-200`. Remove stays a bare icon button at the right.
- **Sales and Products pages open with the period's analytics above their tables** (user decision, 2026-12-15). Both have a title and the same period control as the Overview (default 7 days), and both read the one `/api/analytics` response per period, so there's no new endpoint.
  - The period applies to the analytics only; the tables still list everything.
  - **Sales:** tiles for Gross sales, Orders (both with the change vs the previous period), Average order and Items sold (with items per order). Then Orders per day beside "How customers paid": each channel's share of gross sales as a lime bar and %, plus what arrived on Solana per asset in exact amounts. That card moved here from the Overview.
  - **Products:** tiles for Items sold, Best seller, Active products and Low stock (red when something's oversold). Then Top products, with each one's share of sales as a bar, beside Low stock, which shows "Nothing is running low." when empty.
  - No per-day item counts exist, so Items sold has no trend line rather than borrowing the orders one.
  - The tables are now "All sales" and "All products".
  - The shared pieces live in `features/commerce/periods.ts` (ranges, `rangeDates`, `change`, `share`, tested) and `features/commerce/AnalyticsCards.tsx`. The Overview uses them too.
  - `StatCard` gained `text` for a name value such as the best seller: it wraps to two lines and then ellipsises, where the morphing figure would run off the tile.

## 2026-12-15: Lime "Paid" badge, dark "Sales today" card

- The `success` badge tone (used by "Paid") is lime: `brand-900` text on `brand-300`, 7.65:1 (AAA for small text); 7.30:1 on the `brand-400` hover. A step lighter than the primary button's `brand-400`, so a badge never reads as a button. Callouts and `StatCard`'s success tone stay emerald.
- The Overview's "Sales today" card is always dark (`neutral-900`) instead of the account avatar's colour. The avatar's Loops pattern stays at the right in greyscale at 35% opacity, so its own coloured background doesn't clash with the dark card.

## 2026-12-15: Phone header: wordmark left, white "Menu" button right

- Below 768 px the header has the wordmark on the left and a labelled white (secondary) "Menu" button on the right (44 px tall, `aria-expanded`), replacing the unlabelled sidebar-icon trigger on the left. The drawer opens from the right edge to match (`<Sidebar side>` is "right" on phones, "left" for the rail). New `MenuIcon` (three bars, drawn to match MingCute's line style).

## 2026-12-15: Sales page: Shopify-style chart cards, 2 per row; modals fit their content

- **The Sales page analytics are six chart cards, 2 per row from 768 px, 1 per row on phones** (user decision, after a Shopify reference; `features/sales/SalesCharts.tsx`). Each card has a title, the figure with a change chip (↗ `success-700` / ↘ `danger-700`, also written out for screen readers), a chart with a y-axis, dashed gridlines and dated x ticks, and a legend. They replace the stat tiles and the "How customers paid" card on that page; the Overview and Products pages are unchanged.
  - Gross sales: columns per day with the previous period beside them (`brand-200`). Orders and Average order: lines with the previous period dashed in grey. Items sold: columns per day plus "N per order".
  - How customers paid and Received on Solana are donuts (`components/ui/DonutChart.tsx`). Received on Solana lists the **exact** USDC/SOL/MYRC amount with "Solana · ≈ fiat".
  - The donut segments use a lime ramp (`brand-300/500/800` and `neutral-400`). This is a deliberate brand choice. Neighbouring steps are not colour-distinct for everyone, so the legend text identifies each segment, and hovering or focusing a legend row fades the other segments.
  - The comparison series is drawn only when the previous period has the same number of days as this one. The "Today" range shows a one-day note instead of a line.
- **The analytics API gained `daily[].units` and `previousDaily`** (`{ date, gross, orders, units }[]`, aligned by index with `daily`). The service runs a second paid-sales query for the previous range in the same `Promise.all`. `previousDaily` is `[]` when that period is over the row cap, and the UI then drops the comparison. The route test covers the alignment.
- `ColumnChart` gained `compareValue`, `formatY` (y gutter plus gridlines) and `evenAxis`. `LineChart` gained dashed series, `zeroBased`, `evenAxis`, `formatAxis` and `xTicks`. `chart-ticks.ts` gained `niceMax` and `compactMoney`; `compactMoney` formats the decimal string, so money is never a JS number. Both are tested.
- Bar charts use the slightly darker `brand-500` (user decision); lines stay `chart-lime`.
- **Routed sheets (sale, product, profile, export) fit their content** (user feedback: "huge whitespaces"). `Sheet size="lg"` went from a fixed `h-[92dvh]` / `sm:h-[min(90dvh,52rem)]` to `min-h-[min(16rem,92dvh)]` with the same values as a max height. The body still scrolls once content passes the cap. Measured at 1180 px: sale 441 px, export 256 px, new product 566 px.

## 2026-12-15: Products chart cards and table, chart tooltips and empty states, cart icons, styled QR

- **Chart cards:** the figure sits right under the title. The card body's top padding is cut to 6 px when a card has a figure; the Overview's Sales chart gets the same.
- **Tooltips list each series on its own row** when a chart has two or more: the date, then each series' legend swatch (dashed for the previous period), name and value. The value column is right-aligned. This is `TipRows` (`components/ui/ChartTooltip.tsx`). `LineChart` uses it for every multi-series chart; `ColumnChart` takes an optional `tip` per datum. The accessible `label` is unchanged.
- **Empty chart cards match their content.** Column charts keep their hatched ghost columns. Line charts draw a ghost line (`LineChartGhost`, neutral, aria-hidden) under the "No sales yet" overlay. Donut and list cards (How customers paid, Received on Solana, Product revenue, Top products, Low stock) show an icon, a title and an optional hint (`CardEmpty`, a compact bare `EmptyState`). The one-day "Today" trend uses the same pattern. `EmptyState` gained `className`.
- **The Products page uses the Sales page's 2-per-row chart cards** (user decision). It replaces the 4 tiles and the Top products / Low stock lists:
  - **Product revenue:** gross sales with the change chip, plus the top 5 products as rows, each with its revenue, a `brand-500` share bar, units sold and its share of sales.
  - **Sales trend:** items sold per day as a line, with the previous period dashed. It's 240 px tall because it sits beside the five-row revenue list.
  - **Low stock:** full width, two columns of rows from tablet width. Each row has a bar of stock against twice its low mark, in `warning-500`, or `danger-500` at 0 or below.
  - The Active products count tile is gone; the table footer still shows the count.
- **"All products" is a real `<table>`** with the columns Product (photo, name, SKU), Price, Sold (in the selected period) and Stock. The name link stretches over the whole row, so each row is one tap target and one tab stop.
  - Stock reads "—" (not tracked), "Out" or the count. When oversold it reads "Oversold N", or "−N" on a phone; screen readers hear the words either way.
  - Phones drop the photo and use tighter cell padding, so all four columns fit at 390 px.
- **Analytics API: new `productSales`**, `{ productId, units, gross }[]` for every catalogue product sold in the period (custom lines left out). It feeds the table's Sold column. The same loop computes it as `topProducts`, without the top-5 cut. The route test covers it.
- **Cart:**
  - The line photo is as tall as the content beside it (84 px: name, unit price and the 44 px stepper).
  - New icons: the payment-method tiles (QR, cash, card), the Charge / Show QR button (the method's icon), Show QR on the pending-sale callout, and a cart on the empty state.
  - "Loading assets…" has a spinner.
  - The new MingCute icons are `QrCodeIcon`, `CashIcon`, `CardIcon`, `CartIcon`, `ChartPieIcon`, `ChartLineIcon` and `BoxIcon`.
- **"Waiting for payment" has a spinner**, which replaces the pulsing dot. It is grey while waiting and green while confirming; an expired request keeps a still grey dot. A spinner turns, which our rule against moving shapes would otherwise rule out. The user asked for it, and it signals a live wait, not decoration.
- **The QR uses `qr-code-styling` instead of `uqr`** (user request; 48 KB, the library Solana Pay's reference `createQR` uses).
  - It draws an SVG with rounded modules, round finder eyes and the requested token's logo in a cleared middle patch.
  - Error correction is "Q", so the code reads past the logo without making the long URL as dense as "H" would. The QR box grew from 240 to 288 px.
  - Chrome's `BarcodeDetector` decoded the rendered QR back to the exact `solana:` URL. `uqr` was removed.
- **The product editor opens with a header row** (user reference). A square photo tile sits on the left: a dashed "Add image" tile when there's no photo, otherwise the photo, which you tap to change, with Remove / Undo under it. Beside it, the product name in large type mirrors the Name field as you type (grey "Product name" while empty; aria-hidden, since the field is what gets announced). The Name field is a regular labelled input above SKU (user decision). The SKU, price and stock fields follow as before. The global iOS-zoom input rule (`max(16px, 1em)`, unlayered) beats `text-*` on an input, so the name's size sits on its wrapper. New `ImageIcon` (MingCute pic).
- **Empty states centre in their card.** A chart card stretched to its row's height now grows its body (`flex-1`), and `CardEmpty` fills it, so the icon and title sit in the middle of the card instead of near the top.
- The "Sales today" card's **View sales** button is the white secondary button (user request), beside the lime New sale. It was a ghost link with white text.
- **Empty-state icon tiles are grey** (user request): `bg-neutral-100` with a `neutral-600` icon and no outline, instead of the lime tint. Lime stays for actions.
- **Every chart tooltip is a small card, not an inline line** (user request). It shows the date over a hairline, then one row per figure: the legend swatch, the name in `neutral-300` and the value in white semibold, right-aligned. The box is roomier (`px-3 py-2.5`, min 10 rem, `rounded-card`, `shadow-xl`; `CHART_TOOLTIP_CLASS` in `ChartTooltip.tsx`). The Overview Sales chart lists Gross sales and Orders; the Sales page bars always list their series (plus the previous period when there is one); line charts use rows even with a single series.

## 2026-12-15: Pay with Solana tokens, settled to the merchant in USDC; Card removed (user request)
Customers can pay at the till with **JUP, PUMP, BONK, WIF or ZEC** (a curated list, `src/shared/swap-tokens.ts`). The merchant always receives an **exact USDC amount**. User decisions: Devnet lookalike pools; a curated list; USDC, SOL and MYRC stay direct. This reverses two earlier rules: CLAUDE.md listed swaps as out of scope, and the 2026-12-14 ERP entry chose transfer requests partly so that no public endpoint was needed. Unchanged: **no keys, no funds, no custom program.**
- **One customer-signed transaction: "swap, then pay exactly".** The QR is a Solana Pay **transaction request**, `solana:https://<host>/api/pay/<reference>` (spec checked 2026-12-15). When scanned, the Worker builds an unsigned v0 transaction. The customer is the fee payer and the only signer. Its instructions, in order:
  1. compute budget;
  2. create the customer's and the merchant's USDC accounts (idempotent);
  3. swap **ExactIn** X tokens into the customer's own USDC account, minimum out ≥ N;
  4. `transferChecked` **exactly N USDC** to the merchant, with the request's `reference` as a read-only static key (never in a lookup table).

  A short swap fails the whole transaction. Surplus USDC from the buffer stays with the customer. N is the unchanged USDC quote (peg band and at-par rules included). X is computed fresh at scan time: `N × usdcUsd / tokenUsd × (1 + SWAP_SLIPPAGE_BPS + SWAP_BUFFER_BPS)`, rounded up to the token's base units.
- **Routes.**
  - **Mainnet: Jupiter Swap API V2 `/build`** (ExactIn only; `maxBytes` 880 and `maxAccounts` 40 leave room for our instructions; lookup tables from `addressesByLookupTableAddress`). If its `otherAmountThreshold` is short of N, X is scaled up once and rebuilt. Not V1 ExactOut, which is unmaintained, and not Ultra, which signs and sends its own transaction.
  - **Devnet: Orca Whirlpool `swapV2`** on our own lookalike pools (`@orca-so/whirlpools-client`, Codama on `@solana/kit`, no WASM). Jupiter isn't on Devnet, and the real tokens don't exist there.
- **Live rate and liquidity guards** (refused with 409 `swap_unavailable`, or 503 `price_unavailable` / `price_stale`).
  - One batched CoinGecko on-chain call for the **real Mainnet mints**, also on Devnet: `/onchain/simple/networks/solana/token_price/{mints}?include_total_reserve_in_usd=true`, memoised for 30 s.
  - The token's last trade must be within `SWAP_MAX_TRADE_AGE_SECONDS` (900; it was `PRICE_MAX_AGE_SECONDS` until the Devnet pools entry below), and its total pool reserve ≥ `SWAP_MIN_LIQUIDITY_USD` (250,000).
  - USDC must be inside its peg band.
  - The route's price impact must be ≤ `SWAP_MAX_PRICE_IMPACT_BPS` (Jupiter), and its implied price within `SWAP_MAX_PRICE_DEVIATION_BPS` (300) of CoinGecko's. On Devnet that check is the pool's spot price: drift means "re-sync the pools".
  - On Devnet, the pool's USDC vault must hold N, and the swap's output at the pool's current liquidity, after its fee, must cover N (`whirlpoolSwapOut`).
  - The on-chain endpoint needs a key (keyless returns 401), so tokens are offered only with `COINGECKO_API_KEY` set.
- **`/api/pay/:reference` is public**, the one exception to "no public data routes": the customer's wallet has no session.
  - It answers only for an active, unexpired swap request on an unpaid sale; anything else is 404 or 410.
  - The reference is 32 random bytes. The route reveals only the shop's name and a transaction that pays that sale.
  - It uses CORS `*`, `rateLimit("pay")` and `cache-control: no-store`. Errors carry a top-level `message` that wallets show.
  - The link uses `PUBLIC_APP_URL` when set (https only), otherwise the request's origin.
- **Settlement:** `verifySwapPayment` treats the transaction's fee payer as the payer. The usual "signer whose USDC went down" check fails here, because the customer's USDC nets to zero or more. The merchant's USDC account must receive exactly N and the reference must be present. `paid_base_units` is the payer's drop in the token. The cron, the 30-minute window and the review rules are unchanged.
- **Data:** migration `1765030000000_swap_payments` (additive; applied to hosted on 2026-12-15, see "Swap and tax migrations applied" below).
  - `payment_requests` gains `pay_token`, `pay_mint`, `pay_decimals`, `pay_estimate_base_units`, `pay_price_usd` and `pay_price_at`. They're all null, or all set with `asset = 'USDC'`.
  - `payments` gains `paid_token`, `paid_mint` and `paid_base_units`.
  - `open_sale` and `replace_payment_request` share a new `app.insert_payment_request`. `settle_sale_payment` gains a trailing `p_paid_base_units default null`.
- **ZEC is the OmniBridge Zcash** `A7bdiYd…QaS` (8 decimals), the only liquid Zcash on Solana. zenZEC holds about $2k of reserves and would always fail the liquidity guard.
- **Devnet setup: `bun run devnet:swap`** (`scripts/devnet-swap-pools.ts`, local only, using `DEVNET_TOKEN_AUTHORITY_SECRET`).
  - `create` mints a same-decimals lookalike per token and opens an Orca Devnet pool (tick spacing 64) against the app's Devnet USDC at the live CoinGecko price, with a USDC-heavy position about 3 % deep. It prints the JSON for `DEVNET_SWAP_TOKENS`.
  - `status`, `sync` (swap back to the live price), `fund` and `mint` (give a test customer tokens) maintain the pools.
  - The liquidity math (`sqrtPriceAtTick`, `liquidityForAmount*`, `amountsForLiquidity`) is in `shared/money/swap.ts` with tests.
  - **Not run on Devnet yet:** the authority wallet has no Devnet SOL or USDC.
- **Till UI:** the asset row gains an **"Other"** segment (screen readers hear "Other token"). It's a different thing from the removed "Other" payment method. Picking it shows token chips (logo over ticker, 56 px) and picks the first token.
  - The QR shows "≈ 4.15 JUP" with "You receive 2.045455 USDC · Solana" under it, and "Scan with Phantom or Solflare on Devnet."
  - Sale detail, the done screen and the Sales list show what the customer paid ("4.10 JUP → 2.045455 USDC"). `payments.csv` gains Paid with token, Paid token amount and Paid token mint.
  - JUP and ZEC use the web3icons logos (`@web3icons/core` 4.0.62, MIT, like USDC and SOL; user request, 2026-12-15). web3icons has no PUMP, BONK or WIF, so those use the projects' logos as CoinGecko serves them (`coin-images.coingecko.com`, 128 px JPEG inside an SVG with a circular clip, so they stay round in the QR's centre too).
- **Demo data:** `/api/prices/assets` also returns `swapPrices`, 1 swap token in the currency, from the same CoinGecko call, so `?data=demo` estimates are live. They're for display only: real quotes use the on-chain prices. Every fourth demo USDC QR sale is paid with a token. Fixture QR sales still never turn paid.
- **Card removed as a payment option** (user request). `ManualChannel` is `cash | other`, so the API rejects new card sales with 400. `SaleChannel` and the DB check keep `card`, so older card sales still display, total and export.
- **Also fixed:** the Worker's explorer links treated `mainnet-beta` as a cluster. Privy's signing RPC now follows `VITE_SOLANA_NETWORK` instead of always using Devnet.
- **Exercised for real:** only the live CoinGecko calls (`/api/prices/assets` swap prices and `devnet:swap status`). The Devnet end-to-end needs the authority funded, `devnet:swap create` and a public URL for the phone wallet; it is still to do. **The Mainnet (Jupiter) path is covered by mocked tests only.**

## 2026-12-15: Store tax at checkout, and first-run onboarding (user request)
This lifts "no tax calculation" (CLAUDE.md, PLAN §1, the `money-math` skill) for **one store-wide rate**. Still out of scope: tax filing, e-invoicing (MyInvois and the like), several rates per store or per product, and US state and local rates.
- **Settings** live on `app_users`: `country`, `tax_enabled` (default off: most small merchants aren't registered), `tax_name` (1–20), `tax_rate` numeric(6,3) above 0 and at most 100, `tax_inclusive` and `tax_registration_no` (≤ 40). They're set in onboarding step 2 and in a new Profile "Tax" section, through `PATCH /api/profile` (`taxSettingsInput`).
- **Presets** (`shared/tax-presets.ts`, dated `TAX_PRESETS_AS_OF`): picking a country fills in its currency and its usual tax name, rate and price display. They're suggestions the merchant can edit, not tax advice, and the UI says "Check with your accountant."
  - Examples: MY SST 6 % added at checkout (F&B service tax; other services are 8 %, and the note says so); SG GST 9 % included (IRAS requires GST-inclusive prices); JP 10 % included; ID PPN 11 %; VN 8 % until 31 Dec 2026; the EU and UK VAT included; US "Sales tax" with no rate.
  - No live tax-rate API is authoritative, so it's a small table we own rather than a dependency.
- **Math** (`shared/money/tax.ts`, `applyTax`): tax is computed **once per sale** on the line total, rounded half-up to the currency's minor units.
  - Added at checkout: `tax = round(lines × r / 100)` and `total = lines + tax`.
  - Included in prices: `tax = round(lines × r / (100 + r))`, `subtotal = lines − tax`, and the total is unchanged.
- **Checkout:** `priceCart` reads the settings from the DB, never from the client, and the sale's total includes tax. The QR amount converts that total, and tax applies to every channel and to custom items.
- **Data:** migration `1765040000000_store_tax` (additive; applied to hosted on 2026-12-15, right after `1765030000000_swap_payments`, which it needs because its `open_sale` calls `app.insert_payment_request`).
  - The first apply failed and rolled back: PL/pgSQL ends an `IF` condition at the first `THEN`, so the `CASE` in `insert_sale_lines` is now parenthesised. Dropping and recreating `record_sale` / `open_sale` silently untracked them in Hasura, so they were re-tracked with the same config (see the `nhost-schema-change` skill).
  - `sales` gains `tax_amount` (default 0) and a snapshot: `tax_name`, `tax_rate`, `tax_inclusive` and `tax_registration_no`. The subtotal is derived (`total − tax_amount`), so old rows need no backfill (the `sales_freeze` trigger blocks UPDATEs on paid sales) and there's no generated column.
  - `record_sale` and `open_sale` gain a trailing `p_tax jsonb default null`. `insert_sale_lines` checks the lines against the subtotal when tax is added, or against the total when it's included.
- **Reporting:** Overview gross sales, daily sales and average order are **before tax** (as Shopify does), with a new `totals.tax`. How customers paid (by channel and by asset) includes tax, because that's what was collected. The product revenue of an inclusive sale is scaled down by its tax. `sales.csv` gains Subtotal, Tax name, Tax rate (%), Tax included in prices, Tax and Tax registration no.
- **UI:** the cart, the QR, the done screen and the sale detail show Subtotal / tax / Total, or one "Incl. GST 9 %" line for inclusive prices, and the registration number where the sale has one.
- **Onboarding:** `OnboardingGate` (inside `AuthGate`) shows a full-screen flow until the merchant has a store name. Privy sign-in is step 1; then store (name, country, currency, tax, with a sample receipt beside it), wallet (the Privy address and the assets customers can pay in) and first product (optional), ending on the till.
  - The step is kept in `sessionStorage` so a reload resumes it. Step 2 moves on before its save lands, so the new store name doesn't end the flow early; Back from the wallet reopens step 2.
  - Privy's login modal header reads "Sign in or create your store".
- **Dev:** `?data=first-run` ("New" in the toggle) is a merchant with no store name, for walking the onboarding. The fixtures' profile PATCH uses the real schema. `GET /me` and `/profile` now return copies, because handing out the dataset's own object let the PATCH change React Query's cache in place, and the save never re-rendered.
- **Exercised:** the fixture flow, headless at 1180×820 and 390×844 (store with Malaysia SST → Back → wallet → product → till showing MYR 9.00 + SST 6 % 0.54 = MYR 9.54). Unit and route tests cover the math and the Worker path. On hosted, every Worker GraphQL operation validates against the new schema, and the anonymous and user roles are still denied. **A real Live-mode sale with tax hasn't been run yet.**

## 2026-12-15: Swap and tax migrations applied to hosted Nhost (user go-ahead)
The user said "apply to db." Live mode had been failing again, because the Worker selects the `pay_*`, `paid_*` and `tax_*` columns.
- **Backups first:**
  - `.context/backups/hosted-app-pre-swap-tax-2026-12-15.json` has every `app` row: 4 users, 5 sales, 7 sale items, 20 payment requests, 0 payments and 1 product.
  - `.context/backups/hosted-functions-metadata-pre-swap-tax-2026-12-15.json` has the 14 function definitions, the column list and the Hasura metadata export.
- **Order:** `1765030000000_swap_payments`, then `1765040000000_store_tax`, because the second one's `open_sale` calls `app.insert_payment_request`.
- **Fix on the way:** the first store_tax apply failed with "syntax error at end of input", and `run_sql` rolled it back whole. The cause was a `CASE` inside an `IF` condition in `insert_sale_lines`, which needed parentheses (see the store tax entry above). It applied cleanly once fixed.
- **Re-tracked:** dropping and recreating the functions silently untracked `open_sale`, `record_sale` and `settle_sale_payment`, even though `get_inconsistent_metadata` stayed empty. They were re-tracked as mutations with their old config.
- **After the apply:**
  - Each function has exactly one signature.
  - The metadata is consistent.
  - All 29 adapter GraphQL operations validate against the live schema; 16 failed before.
  - Row counts are unchanged.
  - The anonymous and `user` roles still see no tables and no mutations.
- **Metadata:** `bun run nhost:metadata` differs from the checked-in yaml only in formatting (trailing spaces, `{}` on its own line, relationship order), so the hand-written files were kept.
- **Not yet exercised:** a real Live-mode sale on hosted (QR, swap token or tax).
- **Line charts draw comparison (dashed) lines under the solid ones, with the shared 3/3 dash** (it was 4/4). Where both are flat at 0 they sat on the 0 gridline as a mottled olive-grey line that read like a heavier axis; now the solid line shows cleanly on top. Every gridline was already the same `chart-grid` grey; the dark line along 0 is data (days with nothing sold), so it stays.

## 2026-12-15: Devnet swap pools created; CoinGecko last-trade fix (user request)
The user asked for the test token pools, with CSu6UJGFT8PGVCL1g3F9FGAgy8h3CD2HNLVt5Yo1bmDJ as the setup wallet. They put its key in `.dev.vars` (`DEVNET_TOKEN_AUTHORITY_SECRET`) themselves and funded it with 5 SOL and 20 Devnet USDC.
- **Pools:** `bun run devnet:swap create 3.5` made a lookalike and an Orca pool (tick spacing 64) for each of JUP, PUMP, BONK, WIF and ZEC, at the live CoinGecko price, with 3.48 USDC of depth each. The addresses are in `DEVNET_SWAP_TOKENS` (`wrangler.jsonc` and `.dev.vars`). The log is in `.context/devnet-swap-create-2026-12-15.log`.
- **Script fixes found on the way:**
  - The public Devnet RPC rate-limits, and its balance read had been treating any error as "0 USDC". Now only a missing account counts as zero, and reads are retried.
  - Its WebSocket refused connections mid-run, so transactions are now confirmed by polling over HTTP.
  - `create` checks SOL (≈ 0.25 per pool) and USDC up front.
  - PUMP and BONK got their depth through `fund` after interrupted runs. Each pool has one position.
- **CoinGecko finding:** `/onchain/simple/networks/solana/token_price` returns `last_trade_timestamp` **only with `include_inactive_source=true`**. The docs list the field but not the switch. Without it, every quote was refused as "hasn't traded recently". Active tokens get the same price either way.
  - The timestamp also lags. Sampled live, it was 1–7 minutes behind for JUP, PUMP, BONK, WIF and ZEC, and 30 minutes behind for USDC. A 300 s limit would refuse at random.
  - So swap tokens get their own limit, `SWAP_MAX_TRADE_AGE_SECONDS` = 900. The protection that matters stays: the route must price within 300 bps of CoinGecko, and the swap's minimum output must cover N, or the transaction reverts.
  - The test harness now leaves out the timestamp unless the switch is sent, so removing the switch fails 13 tests.
- **Exercised for real (simulation, nothing sent):** `.context/scripts/simulate-swap.ts` ran the Worker's `buildPayTransaction` against the live pools and Devnet `simulateTransaction`, paying 7mqx… from CSu6….
  - Every token simulated cleanly at 1, 2 and 2.5 USDC: an 885-byte transaction, about 46–57k CU, and the merchant's USDC up by exactly N.
  - At 3 USDC only PUMP passes; the others are refused with "Not enough … liquidity". ZEC is refused at 2.5. So with this depth, **a token sale tops out at about 2–2.5 USDC**.
  - Each sale moves its pool, so run `devnet:swap sync` between sales. Sync needs USDC in the setup wallet, which has about 2.6 left.
- **Not yet exercised:** a real scan from a phone wallet (that needs a public URL for `/api/pay`), and settlement of a swap payment on hosted.
- **Logo** (the user's design, 2026-12-15): a lime (`#D7FF2A`) chevron-and-Y on deep green (`#00531E`), in `LogoMark.tsx` and `public/favicon.svg`. `apple-touch-icon.png` (180 px) and the Privy logo (`public/brand/privy-logo.png`) were re-rendered from it. It shows beside the wordmark in the phone header, the phone drawer and `Logo` (landing, onboarding). It is not on the tablet rail (user decision). Its lime is a touch different from the UI lime (`brand-400` `#DBFA3D`); the UI keeps its own.
- **Making a QR shows a QR-shaped placeholder** (user request): three ghost corner eyes and faint dotted modules on the real QR's square, pulsing in colour only, with a spinner pill ("Generating MYRC QR…"). It shows both while the sale first loads and while switching asset or token. The amount line becomes a placeholder bar too, so the previous asset's amount never shows beside the new choice. This replaces the list skeleton and the grey "Getting a new QR…" box.

## 2026-12-15: The QR is a full-screen counter split, with the CoinGecko credit (user request)
- **Why:** the QR sat in a side sheet over the till. The rail, the products and the cart stayed in view, and the code was 288 px. The user wanted everything hidden so the QR is the focus. Of three options in an artifact (takeover, counter split, customer screen), the user picked **counter split**.
- **Layout** (`QrCharge.tsx` on the new `FullScreen`, a Radix Dialog that covers the whole app and fades in and out):
  - **Stage** (dark, for the customer): the shop name, the amount (for a swap token, "≈ 36.89 JUP" and "Shop receives 6.60 USDC · Solana"), the QR on a white tile, then the status and the wallet hint. The code stays dark on white, because wallets read it best.
  - **Panel** (white, for the merchant): sale number and status, order lines, subtotal and tax, total, rate, "Pay with", expiry, then **Cart** (back to the till; the sale stays open) and **Cancel sale**.
  - Landscape tablet: stage | 24rem panel. Portrait tablet: stage over a two-column panel, with a long order scrolling in place. Phone: stage, then the panel below it, plus a close button on the stage.
  - The stage is a CSS size container, so the QR grows to what fits, up to 32rem: about 500 px on a 1180×820 tablet, up from 288.
- **Rate and credit:**
  - The panel shows the quote's rate ("1 USDC = MYR 4.1783"; at par it says so). For a swap token it also shows the token's USD price ("1 JUP ≈ $0.1815").
  - Under the rate is **"Powered by CoinGecko"** with the gecko logo (`CoinGeckoCredit.tsx`, `public/brand/coingecko.svg`), linking to coingecko.com, per CoinGecko's attribution guide.
  - `formatUsdcRate` (from the 2026-12-10 USDC prices list, no longer used) is now `formatRate(price, currency)`: four significant digits below 10, so a meme coin's price shows.
- **Logos:** web3icons has no PUMP, BONK or WIF, so those three use CoinGecko's coin images, resized and embedded in a round SVG. JUP and ZEC come from web3icons (`public/tokens/ATTRIBUTION.txt`).
- **Exercised:** dev fixtures (`?data=demo`, `?data=huge`) at 1180×820, 820×1180 and 390×844, with direct USDC and a JUP swap, using live CoinGecko quotes. Not yet tried with a real wallet scan from the full screen.

## 2026-12-15: Bayyare site wordmark

The supplied 140 × 20 SVG is the shared site wordmark on the landing page, in onboarding, and in the phone header and menu. The square mark remains the favicon and home-screen icon. The desktop rail starts with navigation.

## 2026-12-15: Pay-with tabs, token cards, and the till ↔ QR transition (user request)
- **Pay with** is now segment tabs on one track: **Solana QR | Cash**. The picked tab is dark grey; lime stays on Show QR / Charge.
- **Tokens are small cards** (`PayChoice.tsx`), one per supported token with logo over ticker, in a 4-column grid:
  - USDC, SOL and MYRC are paid directly; JUP, PUMP, BONK, WIF and ZEC are swapped into USDC.
  - The **"Other" segment and its chip row are gone** (this replaces the till-UI bullet of the swap entry above). `AssetChoice.tsx` was deleted.
  - Picking a swap token adds one line: "You receive USDC. Their wallet swaps the JUP as they pay."
  - The picked card gets an ink ring, not a fill. The same grid is on the QR screen's panel.
- **Transition** (motion is opacity only; shapes stay still):
  - **Show QR opens the full screen at once.** While the checkout runs, the screen shows the cart's lines and totals ("New sale"), a QR placeholder ("Generating JUP QR…") and amount bars. When the sale returns, the QR and the amount fade in where the placeholders were, so nothing moves.
  - If the checkout fails, the screen fades back to the cart, which shows the error. If it's closed meanwhile, the sale waits behind "Show QR".
  - On entry, the screen fades in, then the stage content (60 ms), then the panel (120 ms), so the eye lands on the QR first. Reduced motion keeps only the screen fade. A new QR (switching token) fades in over its placeholder.
  - **On exit the screen keeps its last frame while it fades** (it used to go blank or vanish when the sale was cleared). `QrCharge` now stays mounted in `SellPage`.
  - **Paid:** the stage shows "Paid" (success colours, for the customer too) for 1.5 s, then the till shows the receipt. "Done" skips the wait. If the screen is hidden, the till shows the receipt at once.
- **Exercised:** dev fixtures at 1180×820, 820×1180 and 390×844 (cart, open frames, swap token, cancel fade-out). **Not exercised:** the Paid moment, because fixture sales never turn paid; it needs a real Devnet payment.

## 2026-12-15: Onboarding: store icon, first product required, wallet last, other coins opt-in (user requests)
- **Order:** Sign in → Store → Product → Wallet. The wallet step is last, and its button reads "Start selling". Back buttons have an arrow; on phones they show only the arrow (the word stays for screen readers), so three actions fit on one row.
- **Stepper:** it lives inside the form panel, and the panel has no outline. Done and current bars are ink; the current one carries a light band sweeping left to right on a loop (`animate-step-shimmer`, a background-position sweep, colour only; off under reduced motion). This replaced a one-off fill wipe (user feedback).
- **Preview:** every step has the same left/right layout. The right column builds up the store: its icon, name and terms (country, currency, tax), then a hairline and the product tiles, then a hairline and how customers pay. It replaces the sample receipt, so the inputs map onto the preview. It isn't a card: the tiles are the cards, so nothing nests. Its first line sits on the panel's first content line.
- **Store icon:** a square tile beside the store name (one column of the 4-column form grid) opens a grid of 16 emoji (`shared/store-icons.ts`, an allowlist the API validates). Photo upload can replace it later. It's also editable in Profile.
- **First product required:** step 3 asks for exactly one product (with its options), shown live in the preview as it's typed (`ProductForm` gained `onDraft`). Continue saves it and moves on; coming back edits that product instead of adding a second. The store step's preview shows no products yet. The copy says "You can add more later in Products." (Revised the same day from "add as many as you like".)
- **Phones and portrait tablets** (below `lg`): the preview column is hidden. The form panel shows the store's header (icon, name, terms, tax) under the stepper instead, flat and divided by a hairline, so no card sits in the panel. The product and coin lists aren't repeated there because the form already shows them. (This replaced "preview above the panel" from earlier the same day.)
- **Other Solana coins:** an accordion row with its own switch on the wallet step and in Profile. It lists the swap tokens and notes "you receive USDC".
  - Saved as `app_users.accept_swap_tokens` (default true, so existing stores keep today's behaviour). Off hides "Other" at the till, and `checkout` / `switchAsset` refuse a `payToken` with 409 `swap_disabled`.
  - `/me` still lists the routed tokens, so the setting can show its options.
- **Wallet address field:** grey fill, no border (`CopyField filled`).
- **Data:** migration `1765050000000_store_profile` (additive: `store_icon`, `accept_swap_tokens`, no function changes). It was **applied to hosted on 2026-12-15** with the user's go-ahead, after a backup (`.context/backups/hosted-app-users-pre-store-profile-2026-12-15.json`).
  - After the apply: metadata is consistent and all six sale functions are still tracked. The 4 existing stores read `store_icon` null and `accept_swap_tokens` true. The anonymous and user roles are still denied. The adapter's FindAppUser, GetAppUser and UpdateProfile operations validate against hosted.
- **Exercised:** the `?data=first-run` flow, headless at 1180×820 and 390×844 (icon, Malaysia SST, a product added, the coins row opened and switched off, Back, Start selling, the till). Route tests cover the new profile fields, the icon allowlist and the swap refusal.

## 2026-12-15: Product options with extra prices (user request; narrows the "no product variants" rule)
The user asked for variations for products such as T-shirts or food, and chose **options with a price change** over plain labels or full variants with their own stock.
- **Shape:** a product has up to **2 option groups** (`OPTION_LIMITS`: 2 groups, 10 choices, names of 20 characters at most), e.g. Size: Regular / Large, Milk: Dairy / Oat. Each choice may add an **extra price** (`priceDelta`, ≥ 0, at the currency's minor units, checked by `assertPriceFits` like the price, and re-checked when the currency changes). Names are unique within their list, case-insensitively.
- **Stock stays per product.** There are no per-variant SKUs or stock counts; that would need a variants table and is still out of scope.
- **Till:** tapping a product with options opens a sheet (`OptionSheet`). Each group's first choice is preselected, and the Add button shows the price. The same product with different choices gets its own cart line (`p:<id>:<choices>`); the tile badge counts them all.
- **Server pricing:** a cart line carries `options` (the choice names, one per group in order), and only product lines may. `priceCart` prices it from the DB, unit price = product price + the choices' extras (`shared/product-options.ts optionsExtra`). A missing, extra or unknown choice is a 400 `invalid_option`. The sale line is named "T-shirt · XL / Black" (`optionLineName`), shortened to the 80-character `sale_items.name` limit. Sale lines keep their own name and price, so editing options never changes a past sale, and the sale functions are unchanged.
- **Data:** migration `1765060000000_product_options` adds `products.options jsonb not null default '[]'`, checked to be an array of at most 2. The Worker validates the inner shape; the adapter maps `price_delta` ↔ `priceDelta` and drops malformed groups on read. **Applied to hosted on 2026-12-15** with the user's go-ahead, after a backup (`.context/backups/hosted-products-pre-product-options-2026-12-15.json`). After the apply: metadata is consistent, all six functions are still tracked, the existing product reads `options = []`, the anonymous and user roles are still denied, and validate-gql reports 29 adapter operations valid and 0 invalid.
- **Editing:** the shared `ProductForm` (Products modal and onboarding) has an Options section: Add option, then choice rows with an extra price and Add choice. Blank rows are ignored.
- **Exercised:** unit tests (`product-options`, cart), route tests (create/validate/re-check options, pricing, invalid choices) and dev fixtures (Iced latte: Size + Milk; Kopi O: Type; Tote bag: Colour). Against hosted, only the schema was checked (validate-gql); no live till sale with options has been run yet.


## 2026-12-15: One-minute QR, page-title icons, Profile label on the rail (user requests)
- **QR lifetime:** `PAY_REQUEST_TTL_SECONDS` is now 60 (was 600), and the code fallback matches. The countdown shows seconds. A matching payment on an expired request still settles within the 30-minute window, so a slow wallet isn't lost; the merchant just gets a fresh QR sooner. Dev fixtures use the same 60 s.
- **Page titles** (Overview, Sales, Products) show their rail icon at 22 px before the title (`PeriodHeader icon`, also on `PageHeader`).
- **Rail account button** (tablets and up) shows the avatar over a "Profile" label, like the other rail items. The phone drawer row is unchanged.
- **Custom item tile** (picked from three mockups): shaped like a product tile, with a dotted photo slot, a plus and "Any price" where a price goes, so the till grid stays even. A soft band of ink sweeps through the still dots every 4.5 s (`.dot-sweep`, colour only); hovering turns the band and the plus lime. Static under reduced motion.

## 2026-12-15: Previous logo restored (user request)
The site logo is back to the mark (`LogoMark`, the lime chevron-and-Y on deep green, same drawing as the favicon) beside "BAYYARE" in the display face, replacing the 140 × 20 `public/brand/bayyare.svg` wordmark everywhere `Logo` is used (landing, onboarding, phone header and menu). The SVG file stays in `public/brand` but is unused.

## 2026-12-15: Full-screen phone menu (user request)
Below 768 px the Menu button opens a full-screen menu instead of the 18 rem drawer from the right. Its top row repeats the page header: the logo on the left, and a "Close" button where "Menu" was. Then come 56 px rows with 24 px icons and large labels, and the account row at the bottom. It fades in place, with no edge slide. It is still the shadcn `Sheet` (focus trap, Escape, scroll lock), and picking a destination closes it. The tablet and desktop rail is unchanged.

## 2026-12-15: Phone till carousel and cart sheet, display rounding, no "Solana" filler, lime controls (user requests)
- **Phone till (below 768 px):**
  - The products are swipeable pages of 2 × 2 tiles. Scroll-snap makes a swipe land on a page, the next page peeks in at the edge, and a pager underneath has previous, next and "2 / 5".
  - The "New product" tile is replaced by a 48 px plus button beside the search.
  - The cart is a bottom sheet (`Sheet`, side bottom). Minimised, it's a bar showing the count and total. Tapping the bar expands it; the handle or the chevron minimises it. Inside the sheet the cart drops its card styling (no card inside a card).
  - The sheet closes when the QR screen opens and reopens on the receipt.
  - Tablets keep the grid with the cart beside it.
- **Shop page** has a visible "Shop" title with its rail icon, like the other pages. The till search is capped at 24 rem from tablets up and has a white fill.
- **Crypto amounts in the UI** show at most 2 decimals, rounded up so they never understate what's asked. Amounts under 1 keep 2 significant digits instead, so "0.054321 SOL" reads "0.055 SOL", not "0.06". This lives in `formatAssetAmount` and `swapTokenLabel`, with unit tests. QR payloads, the API, the DB and CSV exports keep the exact base-unit amounts.
- **"Solana" no longer follows amounts** (QR screen, receipt, sale detail, Overview's Sales today line, the Sales chart). Everything settles on Solana, so the label was filler. This narrows CLAUDE.md's "show the network next to any fiat value" rule. The network is still named where a wallet has to be on it (the scan hint, the wallet step).
- **Controls:** the on/off switch fill and the radio (block explorer) are lime at `brand-500`, one step darker than the brand fill for contrast. The radio is a lime ring around an ink dot. The period tabs on the page background have a white track.
- **Header icons** on page titles are `neutral-500`. **Phone menu** rows line up with the logo (8 px inset plus 8 px padding).
- **Cart sheet gestures (follow-up):** swipe the minimised bar up to expand it. Drag the open sheet's handle down to minimise it: it follows the finger and minimises past 80 px, otherwise it settles back. Tapping the bar, the handle, the backdrop or Esc still works. In dev, the `?data=` toggle sits above the bar on phones so it no longer intercepts taps.
- **QR screen on phones:** Cart and Cancel sale (or Done) are pinned to the bottom of the screen instead of sitting below the QR and the order. They're rendered outside the panel because its entry animation keeps a transform, which would anchor a fixed bar to the panel instead of the screen.
- **Tests:** `vitest.config.ts` gains the `@web` alias so pure web helpers (`commerce/format`) are unit-tested in workerd too.

## 2026-12-15: Sheets stay above the phone keyboard (user report)
On iOS, focusing a field in a bottom sheet (Custom item, for example) left the sheet under the keyboard, with the field hidden behind the keyboard's toolbar. iOS Safari doesn't resize the page for the keyboard; only the visual viewport shrinks.
- `lib/keyboard-inset.ts` (installed in `main.tsx`) listens to `visualViewport` and sets `--keyboard-inset`, `--visual-height` and `data-keyboard` on `<html>`.
- Every `Dialog`/`Sheet` panel (`dialogPanelClass`, so all bottom sheets and confirms) and the cart sheet carry `keyboard-aware`. While the keyboard is up, they sit on top of it and fit in the visible height, and the focused field scrolls into view inside them.
- `index.html` adds `interactive-widget=resizes-content`, so Android Chrome resizes the page itself.
- **Exercised:** a simulated 336 px keyboard at 390×664: the sheet's bottom edge lands on the keyboard. **Not yet on a real iPhone.**

## 2026-12-15: Export is a page (user request)
`/export` is now a page in the signed-in shell, like the other rail items, instead of a routed sheet over the page behind it. `features/export/ExportPage.tsx` has the page header and a single full-width "CSV records" card, rendered by `ExportRecords` (moved from `features/profile`). "Download CSV" sits at the right of the card header, and the period picker sits below. `ExportModal` is gone, and `modalFallbackPath` no longer treats `/export` as a modal URL. Profile & settings, a sale and a product are still routed sheets.

## 2026-12-15: New landing page: Figma wireframe, 3D aluminium till (user request)
The signed-out landing (`features/landing`) is rebuilt as hero → features → supported coins → footer.
- **How we got here:** five art directions were prototyped on a dev-only `/dev/landing` route: Module (a three.js QR field), Thermal (a receipt that prints), Night counter (a 3D tablet on a dark counter, in three looks), Collage (the user's lime moodboard) and Plain. The user picked **Plain**, which follows their Figma wireframe (file "hakatun", frame 32). The prototypes and their screenshots are archived in `.context/landing-directions/` (not in git), and the dev route is gone.
- **Layout:** a white hero with a centred "Sell anywhere / with Bayyare POS" and the user's sub-copy. Below them, a 3D stage with Start selling under it. A dark band (#021609) peeks in at the bottom of the first screen, carrying Features (a 2×2 grid) and Supported coins. The footer is white. Katagami Text only; no condensed display face on this page.
- **3D till, interactive** (`tablet-scene.ts`, `stall-props.ts`, three.js; superseded the first scroll crossfade the same day at the user's request): the hero is a **market stall**: a wooden counter top, a dark cloth front in the features band's #021609 so the two meet seamlessly, and the stall's six products modelled in 3D (iced latte, kaya toast set, teh tarik, nasi lemak, roti bakar, kopi O). The till's product photos are renders of those same models on the same wood (`renderProductPhotos`, a short-lived second WebGL context), so the counter and the screen always match. The device faces the viewer in brushed aluminium: a tablet, or a **phone with its own portrait layout below 640 px** (the scene is rebuilt when the breakpoint changes). Screens are drawn at 2× their logical size for sharp text. Visitors use the till directly: tap a product to add it, Clear, Show QR, then "Customer pays (demo)" → Paid → New sale. State lives in a pure reducer (`till.ts`, tested); cart totals reuse the real money code (`quoteCart` in `content.ts`). Taps raycast to the screen's UV and map to hit areas drawn by `tablet-screens.ts`. A lime **"Try me"** sticker sits on the device's top-left corner; it rings everything tappable for 1.6 s (colour only), and from the keyboard it opens the till's buttons. **Start selling** sits under the sub. There is no scroll animation and no loop; the screen redraws only when the till changes. Keyboard and screen-reader users get the same actions as visually hidden buttons that appear on focus, with a live summary of the cart. Every screen says "Example"; the demo pay button never touches a wallet or the API. Without WebGL, a QR of the site stands in. Any QR on the page encodes the site's origin, never a payment request. All models are procedural three.js geometry (no generated or downloaded assets).
- **Coins:** "Get paid in" shows USDC, SOL and **local stablecoins** as one group. MYRC is not named on the landing (user request). "Customers can also pay with" shows JUP, PUMP, BONK, WIF and ZEC, each tagged "→ USDC". Both lists derive from the registries (`content.ts`, tested). Logos are the projects' official images from CoinGecko, 256 px, in `public/tokens/logos/` (see `ATTRIBUTION.txt`). The app's own token SVGs are unchanged.
- **Example sale:** computed with the real money code at a fixed, labelled example rate (MYR 4.1776 per USDC): MYR 32.33 with 6% tax, which asks for 7.738894 USDC (shown rounded up as 7.74 USDC by `formatAssetAmount`).
- **Dependencies (user-authorised, landing only):** `gsap` (core + ScrollTrigger, for the one-shot fades in the features band), `three` (+ `@types/three`), and `qrcode-generator` (already in the lockfile through `qr-code-styling`). `LandingPage` is a lazy chunk loaded by `AuthGate`, preloaded by the router when Privy has no stored session, and the tablet scene is a second chunk loaded after the landing paints. So the entry and signed-in chunks carry neither GSAP nor three.js.
- **Copy:** the sub is the user's, with "table" corrected to "tablet". The footer names Solana Devnet and says fiat values are indicative.


## 2026-12-15: Two-minute QR, "Open in wallet" link, USDC QR checks (user requests)
- **QR lifetime:** `PAY_REQUEST_TTL_SECONDS` is now 120 (was 60), and the code fallback and dev fixtures match. A minute was too short for a customer to unlock a wallet, switch it to Devnet and scan. The 30-minute settle window is unchanged.
- **Direct link:** the Solana Pay docs suggest offering a direct link next to the QR on mobile. The QR stage now shows an "Open in wallet" link (`href` = the request's `solanaPayUrl`) under a live QR, on touch screens only (`pointer-coarse`). Desktops have no wallet app to open a `solana:` link.
- **Phantom (Devnet) called a USDC QR "invalid / unsupported".** We checked our side: the URL for sale S-0011 is spec-valid; `USDC_MINT` (`4zMMC…`) is Circle's Devnet USDC (classic Token program, 6 decimals; on Mainnet that address is not a mint); the merchant's USDC ATA exists; no transaction reached the reference; the styled QR decodes back to the exact URL at 320 and 480 px (version 13; it didn't decode at 200 px with jsQR). Still open: a SOL QR in Phantom, the same QR in Solflare, and whether the payer holds Devnet USDC. Separately, merchant `9FKc…` has no USDC ATA, so spec-following wallets will reject its USDC QRs.

## 2026-12-15: The Overview converts sales in other currencies (user report + request)
A cash sale didn't show on the Overview: the merchant's base currency was USD but the product (Iced Latte) was priced in MYR, so the sale was in MYR, and the analytics left out every sale outside the base currency (only a small "aren't included" notice said so). The user wants merchants to price entries in any currency, with totals in their preferred one.
- **Products and sales keep any supported fiat**, as before. A sale's currency, amounts and tax snapshot are never rewritten.
- **`/api/analytics` converts** each paid sale outside the base currency into it (total, tax and line totals) before summing. The previous period's converted sales are added to its base-currency aggregate when its rows are complete.
- **Rate:** `getFiatRates` (`services/market.ts`) makes one `/simple/price` call for USDC in the base currency and every other code. USDC-in-base ÷ USDC-in-code is CoinGecko's own fiat cross rate (USDC's own price cancels out). It is the **current** rate, not the rate on the sale's day: figures are indicative (≈), like every fiat value here. It is memoised for 30 s and needs a fresh price (`PRICE_MAX_AGE_SECONDS`). If CoinGecko is down or stale, the Overview still loads, and those sales are left out and listed as before.
- **Response:** new `converted: { currency, rate, orders }[]` and `ratesAt`. `otherCurrencies` now lists only currencies with no rate. The Overview, Sales and Products notices say "Includes sales in MYR at today's rate (1 MYR ≈ 0.2245 USD)." The dev fixtures don't convert.
- **Not done:** a rate snapshot per sale at the time of sale (it would need a migration and changes to `record_sale`/`open_sale`). The CSV export is unchanged: each sale in its own currency.


## 2026-12-15: Phantom dropped the reference; transaction requests for every QR and amount matching (user request: "go for both")
- **What happened, on Devnet:** Phantom (Testnet mode) scanned the SOL QR for sale S-0013 and paid exactly 0.034430004 SOL to the shop wallet (`2kb2VmCV…`, finalized 09:46:42 UTC), but the transaction holds only the payer, the shop, System and ComputeBudget. The reference wasn't in it, so settlement (by reference only) never saw it.
- **Our link was not the cause:** `encodeURL` from `@solana/pay` 1.2.0 (the docs' SDK, now on `@solana/kit` 8.6) builds the same URL as `transferRequestUrl`, differing only in `+` vs `%20` for spaces, after the reference. Its `findReference` searches by reference like our settlement. We kept our own code: the SDK's `encodeURL` takes the amount as a JS `number` (against the money rules), and its `validateTransfer` defaults to `confirmed` and accepts `>=` amounts, both looser than ours. No dependency was added.
- **Fix 1, transaction requests for direct payments** (`services/pay-transaction.ts`, `routes/pay.ts`): on a public https origin every QR is `solana:https://<origin>/api/pay/<reference>`, as swaps already were. The POST builds an unsigned v0 transaction for the customer's wallet (fee payer and only signer): for SPL, the merchant's ATA created idempotently, then `transferChecked` of exactly N; for SOL, a system `transfer` of exactly N; the reference is a read-only key on the transfer, which comes last. `/api/pay` now answers for any active request of an unpaid sale, not only swaps. On localhost a direct QR stays a transfer request, since a phone can't reach it. **Exercised:** route tests, and both transactions built from the real builder for `DHudi…` → `7mqx…` and simulated on Devnet (`sigVerify: false`): SOL OK (150 CU, 252 bytes), USDC OK (9,117 CU, 420 bytes). **Not yet exercised:** a real phone wallet fetching a transaction request (needs a public URL: deploy, or `PUBLIC_APP_URL` with a tunnel).
- **Fix 2, amount matching** (`settleByAmount` in `services/settlement.ts`, `amountMatch` in the nhost adapter): relaxes the "found by its reference" rule, recorded in CLAUDE.md. When nothing carries the reference, a direct request of an unpaid sale also accepts a finalized transfer into the merchant's wallet (SOL) or ATA (SPL) made after the request, of **exactly** its amount, carrying no request's reference, whose signature isn't recorded anywhere, and only when it is the merchant's one unpaid request asking that asset and amount in the 30-minute window. Anything else is left alone (an unreferenced under- or overpayment can't be told apart from unrelated money). Swaps never use it (we build them, so they always carry the reference). Cost: one more `getSignaturesForAddress` per open request per sync, plus `getTransaction` for transfers after the request.
- **Exercised for real:** the local scheduled job (`/cdn-cgi/handler/scheduled` on the dev server) settled S-0013 from that Phantom transfer by amount: paid, payer `DHudi…`, ≈ MYR 7.99, `paid_at` 09:46:42. The `AmountMatch` query was run against hosted first (one candidate, no reference hit, not recorded).

- **First deploy (user request, to test the payment flow on a phone):** `gecko-payments` → https://gecko-payments.imannasri2012.workers.dev (version `d4e5c780`), cron `* * * * *`. Wrangler 4.171 needs Node ≥ 22.12, so it ran as `bun run build && bunx --bun wrangler deploy --secrets-file <tmp json>`. Only the seven required secrets plus `DEVNET_SWAP_TOKENS` were uploaded (never `DEVNET_TOKEN_AUTHORITY_SECRET` or the other local-only keys), and the temp file was deleted. The `CACHE` KV namespace was provisioned by the deploy. Smoke-tested: health, live prices, `/api/pay` (410 for an old request), 401 without a session, the SPA. The deployed origin must be in Privy's allowed origins for sign-in.

## 2026-12-15: QR amount: fiat total first, crypto underneath (user request + bug fix)
- The QR screen's amount now leads with the sale total in the shop's currency (`MYR 4.77`, large). Under it is what the wallet pays, smaller and muted: `0.021 SOL` with its token icon, or for a swap token `≈ 4.16 JUP`, then "Shop receives 1.15 USDC".
- **Bug fixed:** after switching tokens, the old amount stayed on screen above the new one ("1.92 USDC" over "0.035 SOL"). The amount line and the "Open in wallet" link were siblings keyed by the same Solana Pay URL. With duplicate keys, React couldn't remove the old line. The amount is now keyed `amount:<url>`.

## 2026-12-15: No startup wait, and passkey sign-in (user requests)
- **No splash, no waiting on Privy.** A green splash was tried first and then dropped at the user's call ("we shouldn't even have the splash"). Instead, nothing waits for Privy to start: `AuthGate` treats a visitor as signed in while Privy starts only if it might restore a session (`features/auth/session-hint.ts`: `privy:token`/`privy:refresh_token` in localStorage, or a `privy-session` cookie), so a returning merchant gets the app frame at once, and a new visitor gets the landing at once. If the session turns out gone, the landing replaces the frame.
- **API calls wait for Privy instead** (`lib/privy-ready.ts`, resolved by `PrivyReadySignal` in `AppProviders`; `lib/useApi.ts` awaits it before `getAccessToken`). A private call that still has no token then fails locally as a 401 (`lib/api.ts`), so a stale session sends no requests. Public calls (prices, currencies) use plain `api()` and are unaffected.
- **No profile wait for a known store** (`features/onboarding/step.ts`, `onboarding:store-set-up` in localStorage): once a browser has seen a named profile, the app opens without waiting for `/api/profile`. The gate still switches to onboarding if the profile that arrives is unnamed (say, another account on the same browser). A first start still waits for the profile.
- `FullPageLoading` is now a blank page (no spinner or text) for the short chunk waits that remain.
- **Exercised** on a production build (`vite preview`): a new visitor goes blank → landing at about 0.37 s; a stale-session visitor at about 0.27 s, with no API requests. The dev server's dependency pre-bundling was stuck at the time (requests for `.vite/deps` never finished), so the dev server wasn't used. A real signed-in start wasn't exercised headless.
- **Email code every time:** Privy sessions last 30 days by default (refresh token; set under User management > Authentication > Advanced in the dashboard) and survive reloads and restarts. The code is only asked again after signing out, after expiry, or on a different origin (localhost, the workers.dev URL and a tunnel each keep their own session). To skip it entirely: `"passkey"` is added to `loginMethods`, and Profile & settings has an "Add a passkey" button (`useLinkAccount().linkPasskey()`; it shows "Passkey saved" once linked). The user must turn Passkey on in the Privy dashboard's login methods. A passkey is bound to the site's domain. Google sign-in is also one tap with no code. **Not exercised:** a real passkey link or sign-in.

## 2026-12-15: Startup splash instead of "Loading…" (user request, picked from three styles)
- **Why there was a wait:** `AuthGate` showed a spinner until Privy was `ready` (it fetches the app config from `auth.privy.io` and checks for a session first): about 0.3 s warm and 0.9 s cold on the live site.
- **No wait for new visitors:** Privy can only restore a sign-in from a refresh token (`privy:refresh_token` in localStorage, or its `privy-session` cookie). Without one the visitor is signed out for sure, so the landing renders before Privy is ready (`features/auth/session-hint.ts`, shared with the router's prefetch). Privy's `login()` waits for `ready` by itself, so an early Sign in tap is safe.
- **Green brand splash:** `#splash` in `index.html` (inline styles, so it paints before any JS or CSS): deep green `#00531E` with the lime mark at 96 px, and a soft lime sheen sweeping through the mark's ink, clipped to its shape (colour only; off under reduced motion). Every startup wait (`FullPageLoading`: Privy for a returning user, the landing chunk, the profile, the app chrome) holds it from `useLayoutEffect` (`lib/splash.ts`), and it fades out (200 ms) once nothing has held it for 60 ms, so it stays up across back-to-back waits instead of blinking. `main.tsx` releases it after the first frame for pages with no wait.
- **Exercised:** on the dev server, a new visitor went splash → landing at about 0.4 s and a returning (stale-session) visitor at about 0.5 s, each with one fade and no blink. The sheen frames were captured. A `<use>` inside a `clipPath` must point at a shape, not a group, so the mark is one path.
- **Loading frame matches the loaded one (follow-up):**
  - While the QR is made or remade, the amount shows the real sale total, with a skeleton for the crypto line (and for "Shop receives" on a swap token) at the exact line heights.
  - The panel holds a placeholder Rate block of the same height, one rate line for direct and two for a swap, so Pay with no longer jumps.
  - Measured at 1180×820, loading vs loaded, for USDC and JUP: the amount block, QR, Pay with and Expires in sit at identical positions.

## 2026-12-15: The landing's till plays a recording of the real Sell flow (user request)
- **What:** the 3D device on the landing loops a ~16 s video of the real app's Sell screen: an iced latte with options, a croissant and a kopi O, then Show QR (Solana QR, USDC), Paid, and New sale. Tablet landscape and phone portrait each have their own recording (`public/landing/till-{tablet,phone}.{mp4,webm}`, H.264 for Safari and most browsers, VP9 for Chromium builds without H.264; under 1 MB each). The scene picks the format with `canPlayType`.
- **Attract mode, a tap takes over:** the first tap on the screen, Try me, or focus on a till key switches the screen to the interactive canvas till. After 20 s without input it goes back to the video, restarted from the beginning. Under reduced motion there's no video. If the video can't play (autoplay blocked, decode error), the till stays. Rendering stays on demand: one render per decoded video frame (`requestVideoFrameCallback`) while it plays. Playback pauses when the hero is offscreen or the tab is hidden. Screen readers hear "Example video of a sale on the till." until they use the till keys.
- **How it's made:** `bun run record:till` (local only, needs `bun run dev`) drives `/sell?data=demo&record=1` with Playwright (`playwright-core`, devDependency; it uses the cached Chromium headless shell). It films Chrome's screencast at 2× and encodes with ffmpeg. A lime ring marks each tap. Re-run it whenever the Sell screens change.
- **Dev-only record mode (`?record=1`), an exception to "fixture QR sales never turn paid":** in record mode the fixtures settle an open QR sale 2.5 s after its request opens (`settleForRecording`), with a FAKE finalized payment, so the film can reach Paid. The QR on screen encodes only the site's origin, never a payable request. The dev data toggle is hidden and an "Example" badge sits on every frame. All of it is behind `import.meta.env.DEV` and absent from production builds. Prices in the film are the live CoinGecko quotes at recording time, labelled Example.


## 2026-12-15: Ghost buttons get a light grey fill (user request)
The `ghost` button variant is no longer text-only: it's `neutral-100` with ink text, `neutral-200` on hover, press or open, and still has no border. This applies everywhere it's used: the options editor (Add choice, remove ×), the product photo actions, Export, the date picker's Today and the sidebar trigger.

## 2026-12-15: Loading performance, first data without waiting for Privy

- A returning merchant's first API calls (profile, page data) no longer wait for Privy to start. Until Privy is ready, `useApi` sends the access token Privy stored at the last visit (`storedAccessToken()` in `features/auth/session-hint.ts`) if it has more than 60 s left. It's the token Privy's `getAccessToken` would return anyway, and the Worker verifies it in full, so this removes a wait, not a check. If the server answers 401, the call waits for Privy and retries once (a 401 means the Worker did nothing, so writes are safe to retry). Once Privy is ready it owns tokens again (refresh, sign-out).
- Storage format, checked against `@privy-io/js-sdk-core` in react-auth 3.52: localStorage values are JSON; tokens are under `privy:token` or `privy:<id>:token`, where `<id>` is in `privy:active-user`. `mightBeSignedIn()` now checks the per-user keys too.
- Token logos (`public/tokens/logos`, shown at 56 px or less) were resized from 256 px to 128 px: 336 KB → 136 KB on the landing.
- Measured, not changed: Privy is about 570 KB gzip in the entry (51 modulepreloaded chunks, including funding/MFA modules Privy imports statically). Privy also fetches a ~190 KB WalletConnect wallet list on every load; `externalWallets.walletConnect.enabled: false` would stop it, but Privy marks that option experimental and it could break wallet login on phones, so it's left on until it can be tested with a real wallet.

## 2026-12-15: The landing's till cycles photos of the real Sell screens instead of a video (user request)
- **What:** replaces the recorded video (entry above). Until a visitor touches it, the 3D till cycles three photos of the real app's Sell screens, unzoomed: each is the app at the full viewport width (user request; earlier crops zoomed 1.35× and then 1.05×): the shop with the cart (3.2 s), the customer's QR (3.2 s) and the paid sale (2.6 s), then loops. Each crop is centred on the part that matters, at the device screen's aspect, and stamped "Example". The first tap, Try me or till key hands over the canvas-drawn interactive till, and it returns to the cycle after 20 s idle.
- **Cross-fade (user request, replacing a short-lived upward sweep):** each screen change, in the demo and in the visitor's till, cross-fades over 480 ms (smoothstep ease). Colour only, so the "shapes stay still" rule holds. Under reduced motion there's no cycle and no fade.
- **Features section (user request):** the four features are now cards with a gradient from light grey (`#ececea`) at the top to white, which starts right where the title ends (3.5rem, 4rem from `sm`), ink text, on the dark band. Each shows a screenshot of that page of the real app with demo data (Products, the Shop till with a cart, Overview, Export with the period picker open) peeking in from the card's bottom-right corner. No "Example" pill on them (user request, an exception to labelling example figures): the shots are plainly app screenshots, and their alt text ends "Example data.". They replace the hand-drawn vignettes. `bun run capture:screens features` writes them to `public/landing/features/*.jpg` (1200×750, 53–105 kB).
- **How the photos are made:** `bun run capture:screens` (local only, needs `bun run dev`) drives `/sell?data=demo&record=1` with Playwright (`playwright-core`, devDependency, the cached Chromium headless shell) at 3× and writes `public/landing/screens/{tablet,phone}-{till,qr,paid}.jpg` (78–188 kB each) and the feature shots. It replaces `record:till`. The dev-only `?record=1` mode stays (it hides dev chrome, makes the QR encode the site only and settles the fixture sale so it reaches Paid); the App's "Example" badge is gone, the landing stamps each photo instead. Re-run whenever the Sell screens change.

## 2026-12-15: "Powered by" tents and a Solana sticker on the landing table (user request)
- **What:** two folded table-tent cards stand either side of the till's stand ("Powered by" Solana Pay with the Solana mark, left; CoinGecko, right; a Privy card was tried first and dropped to put Solana and CoinGecko first, user decision), and a die-cut black "WE LOVE SOLANA" sticker with the Solana mark lies on the table in front of it (`powered-signs.ts`, `solana-sticker.ts`). Same art direction as the café props: flat-shaded, small nearest-filtered painted faces, shading baked into the paint. On a phone the tents stand in front of the side props, where there's room.
- The Solana mark is drawn from the paths in `public/tokens/solana.svg` (`solana-mark.ts`, shared with the sticker); CoinGecko uses `public/brand/coingecko.svg`. The canvas is `aria-hidden`; the footer keeps the text credits.
- The sticker lies flat and the camera looks down at about 19°, so its mark and lettering are painted about 2× tall (like road markings) to read upright from there.

## 2026-12-15: Hero load performance (user request)
Measured on the production build (`vite preview`) with throttling (150 ms latency, ~1 MB/s, 4× CPU slowdown, 1194×834).
- **Landing preload from index.html:** a build-only Vite plugin (`landingPreload` in `vite.config.ts`) injects a tiny inline script. When there's no stored Privy session (the same keys as `mightBeSignedIn`), it modulepreloads the landing chunk and its imports, preloads the hero's tape image (`fetchpriority=high`), and modulepreloads the 3D scene's chunk at low priority. Before, these waited for the entry and Privy's chunk to load and run. Signed-in visitors still download none of it.
- **Scene:** shaders compile with `renderer.compileAsync` (parallel where the browser supports it), with no frame drawn until they're ready. The product photos for the canvas-drawn till (in their own scene, from clones of the models) are made only when that till is first shown, or when the page goes idle 4 s after the first frame. The screen photos load one at a time, the one on screen first.
- **Result:** LCP (the tape) went from 4.2–5.0 s to ~3.0 s, and the scene's first frame from ~12.3 s to 8.5–10.2 s. The heading (~3.0 s) is still bound by the app entry plus Privy's chunk, which every page needs. Privy's lazy chunks and WalletConnect's wallet list (~1.5 MB) still compete for bandwidth on the landing. Changing that means changing how auth starts, so it was left alone.

## 2026-12-15: Supported coins is a feature card (user request)
The coins section is no longer its own dark band. It's the first card of the features grid, full width (`md:col-span-2`), with a one-line description (`COPY.coinsBody`), in the same light grey-to-white style, with "Supported coins" titled like the other cards and the two groups (get paid in; customers can also pay with) side by side in equal columns from `lg`, split by a faint hairline (horizontal when stacked). No "→ USDC" tag under each swap coin (user request): the group's note already says it's swapped to USDC. Each coin shows only its logo and symbol, with no grey name under it (user request: filler). The local group reads "Local Stablecoins". The footer has no links (user request), so `#coins` is only an anchor now.
- **Features heading (user request):** "Features" in "Bayyare POS Features" carries the hero's tape strip, tinted a darker green than the hero's (`sepia → hue-rotate(75deg) → saturate(2.4) → brightness(0.42)`), lighter than the band's `#021609`, so the lime title stays legible on it. Static.
- **Footer trimmed (user request):** the Devnet/indicative line and the Features and Coins links are gone. The bottom row is the logo on the left and the credits (CoinGecko, Privy, ©) on the right. No fiat value appears in the footer, so it needs no indicative note.

## 2026-12-15: The lime Paid screen is the QR success state; a readable wallet message (user request)
- **Paid screen:** when a QR sale is paid while its full-screen view is open, the whole view turns lime (`brand-400`): a black disc with a lime check, a big "Paid" (`tracking-[-0.045em]`), the asset amount (with the swap token first for a swap; no network label, user request), "Sale S-#### · ≈ total", any low stock, **New sale** (ink) and View transaction. It is the landing till's Paid screen made real (`PaidScreen` in `QrCharge.tsx`). It **stays until New sale** (or Esc/back, which does the same): the old 1.5 s beat and the hand-back to the `SaleDone` card are gone for this case. New sale lands on an empty till with no receipt card. A payment that lands while the QR view is hidden still hands back at once to the `SaleDone` card in the cart. Cash and other manual sales keep the `SaleDone` card. The landing canvas's drawn Paid tightens "Paid" the same way (canvas `letterSpacing`), and `public/landing/screens/*-paid.jpg` were re-captured from the new screen (the till and QR shots were left as they were).
- **Wallet message:** the label stays the store name. The message was a bare "Sale S-0011"; it now reads "Order S-0011 · 8.50 MYR" in a transfer request, and "Order S-0011 · 8.50 MYR · pay 1.914333 USDC to <store>" (swap: "· pay 4.15 JUP → 2.05 USDC to <store>") in a transaction request. `orderLine` lives in `services/sale-number.ts` (with `saleNumber`, re-exported from `services/sales.ts`) so `swap.ts` and `pay-transaction.ts` can use it without an import cycle. The pay-by-reference query now also selects the sale's `currency` and `total`. Neither string is written on-chain; wallets only display them.

## 2026-12-15: Missing files are a 404, not the SPA page (blank app after a deploy)
- **Symptom:** right after a deploy the live app was blank for some visitors: "Failed to load module script … MIME type of text/html". A different handful of `/assets/*.js` came back as HTML on each load for a few minutes, then everything served normally.
- **Cause:** while a new version spreads, an edge still on the old version doesn't have the new chunk names, and `not_found_handling: "single-page-application"` answered them with `index.html` (200). `_headers` gives `/assets/*` `max-age=31536000, immutable`, so a browser that loaded in that window keeps HTML in place of a script and stays blank until its cache is cleared. A tab opened before a deploy hit the same thing when it lazy-loaded a chunk that no longer exists.
- **Fix:** `assets.not_found_handling` is `"none"` with an `ASSETS` binding. A request that matches no asset and isn't `/api/*` reaches the Worker (`src/worker/spa-fallback.ts`): app routes get `index.html` (still revalidated on every load), and anything under `/assets/` or with a file extension gets a `no-store` 404, so a bad answer can't be cached. The SPA reloads itself once on `vite:preloadError` (at most every 10 s), so a stale tab picks up the new build. Only cache misses run the Worker; real assets are still served straight from the asset store.
- **Rename once:** browsers (and maybe edges) that cached HTML for a chunk keep it for a year under that URL, and most chunk names don't change between deploys. The client build now uses 10-character hashes (`vite.config.ts` → `environments.client`) instead of 8, so every file got a new URL once and nobody has to clear their cache.

## 2026-12-15: The hero's 3D scene survives a lost WebGL context (user report: "3D scene abruptly disappears")
- **Cause, reproduced in Chromium with `WEBGL_lose_context`:** the browser can drop a page's WebGL context at any time (GPU reset, memory pressure on tablets, too many live contexts, a backgrounded tab). If it never came back, the canvas stayed blank for good (Chrome even draws its broken-canvas icon). If it did, three.js re-uploaded the plain textures but not the PMREM environment, which is a render target: the aluminium turned black and the props went flat. Also, `compileAsync` never settles if the context dies mid-compile (the completion status reads null), so a scene could wait for its first frame forever. And a phone ↔ tablet switch (rotating a phone, resizing across 640 px) showed an empty table until the new scene compiled.
- **Fix:** `scene-host.ts` owns the canvases. A lost context is never patched in place: the host drops that scene and builds a fresh one on a new canvas, after 0.8 s, doubling each time, at most 4 a minute (then it waits for the minute to pass), and only while the tab is visible. A new scene replaces the old one only from inside its first render, so a device switch never blanks. The host keeps a 2D copy of the last good frame (the poster, copied 400 ms after the last frame drawn) and shows it only while no scene is on screen, so an outage shows a still of the till. The QR fallback is still for no WebGL at all (the first build fails and there's no poster). The scene also gives up waiting on `compileAsync` after 2.5 s, and redraws when the tab becomes visible again.
- **Exercised** headless (Chromium, dev server): a loss that's never restored (poster, then a rebuilt scene with correct materials), a loss that's restored, six losses in a row (rebuilds, then the poster holds), and four device switches (no blank frame). Not yet checked on a real iPad or phone.

## 2026-12-15: Footer credits (user request)
"Sign-in by Privy" is gone from the footer. The left side is the logo with "Made by Iman Nazri" under it; the right side is the CoinGecko credit and ©. Supersedes the footer line in "Supported coins is a feature card".

## 2026-12-15: Privy loads in its own chunk; the Overview needs one less round trip (user request: "improve the privy provider loading" and the Overview analytics)
- **Privy left the entry.** `PrivyProvider` used to wrap the whole app in `AppProviders`, so every visitor downloaded and ran Privy before anything rendered (51 entry files, 1.99 MB raw / 591 KB gzip). It now lives in `providers/PrivyRoot.tsx`, loaded with `lazyRoute`. The entry is 13 files, 550 KB raw / 156 KB gzip. Supersedes "Changing that means changing how auth starts, so it was left alone" in "Hero load performance".
- **`AuthRoot` replaces `AuthGate`** and sits above the routes (`features/auth/AuthRoot.tsx`). The landing renders outside Privy. `PrivyRoot` is mounted in its own slot beside it, so it stays mounted when the landing swaps for the app on sign-in or back on sign-out. The signed-in route tree (`router.tsx`, now its own chunk) renders inside it and still uses `usePrivy` directly. The landing reads `useAuth()` (`auth-context.ts`), which `PrivyBridge` fills from `usePrivy`.
- **When Privy loads:** for a returning merchant (`mightBeSignedIn`), straight away, alongside the first page's chunks (`pages.ts` → `preloadForUrl`), and the app renders before Privy has started, as before. For a signed-out visitor, after `load` once the browser is idle, or at the first tap on Log in / Start selling. A tap before Privy has started waits and opens the login only if no session came back (`requestLogin`).
- **Page chunk declarations** moved from `router.tsx` to `pages.ts`, so the entry can preload them without importing the route tree. Unknown paths now show the landing when signed out (they used to render nothing). In dev, `/dev/*` skips sign-in like `?data=`.
- **Measured** on `vite preview`, landing, cache off, 150 ms latency, ~1 MB/s, 4× CPU slowdown, 1194×834, 3 runs each: the heading and LCP went from 3.1–3.3 s to ~1.5 s. A tap on Log in as soon as the button shows still opens Privy at ~5.7 s (Privy's own download). Exercised headless on the dev server: a tap before Privy loaded (its chunk held back 4 s) opens the login, a tap after idle opens it in ~0.2 s, `?data=demo` renders the app, and a stale stored token shows the app and then the landing once Privy rules the session out.
- **Overview analytics:** the profile (the base currency) is now read in the same round trip as the paid-sale rows (`allInOrder`), not before them. The previous period's base-currency totals come from its rows when they're complete (≤ `ANALYTICS_ROW_CAP`). The `sales_aggregate` query runs only past the cap. That's one sequential Hasura round trip fewer per request, and one query fewer. The client's refetch timer went from 1 to 5 minutes. Sales made on the device already invalidate it, and React Query refetches when the tab regains focus.

## 2026-12-15: The hero sits in a pop-up crowd, not on white (user request)
- **What:** behind the till, the hero shows a still of a pop-up shop at night (warm white gallery, angled ceiling joists, clothes racks, a plywood counter with our name) and a small crowd on either side of the till. It is PS2-style (tiny render, vertex snap, fog, 15-bit dither), with every face blurred, a warm film grade with muted colour, a soft 2 px CSS blur so it reads as shallow focus behind the sharp till, and heavy film grain over it (an opaque SVG noise tile in overlay blend at 35 %, sharp at screen resolution because grain baked into the still is softened by the blur). Modelled on a reference photo the user supplied; nothing from it is copied. Explored first as mockups: three PS2 scenes, a moody dreamscape version, hand-drawn and Notion-style crowds; the user chose this one.
- **How:** two pre-rendered WebP stills, `public/landing/backdrop/{tablet,phone}.webp` (103 KB and 35 KB), made by `bun run render:backdrop` (local only: bundles `scripts/hero-backdrop/scene.ts` with the repo's `three`, renders it in headless Chrome, seeded so it is deterministic). No live 3D, nothing new in the bundle, nothing moves. `HeroBackdrop.tsx` sits in the till's stage box and hangs the still from the stage's top edge (the row where the stage starts in each render), so the crowd stands just above the props at every viewport; the image runs up behind the heading and the section clips it. A soft radial haze keeps the black heading legible. The section colour is the still's top edge (`#b1aca4`) for any uncovered strip.
- **Wide screens zoom out:** the tablet still (640 px and up) uses a 64° camera field of view (the phone still keeps 62° on its tall frame), so the room sits further back behind the till. It is rendered 272 columns wider on each side than its framing (the camera's view offset extends the frame to the whole room; four extra shoppers stand in it). The room is drawn at the 1024 px scale at every width from 1024 up: past 1024 the still stops growing and the extra columns fill the width, so wider screens see more of the room while the till keeps growing. It scales up again only past ~2270 px.
- **The right wall has a door and a long window (user request: "too empty"):** in the empty stretch just past the rightmost shoppers (where the user pointed), a plain door with a push plate and a lit exit sign, then one long, low framed window onto the street at night (unlit dark-blue glass, a warm glow low down, two street lamps). They're added without drawing from the seeded RNG, so the rest of the room is unchanged.
- **Backdrop URLs carry a content hash:** `/landing/*` is cached for a week (`public/_headers`), so after the first idle deploy a returning browser paired its cached still (every shopper baked in) with the new idle strips and showed each idler twice. `render:backdrop` now writes the stills' and strips' URLs with `?v=<sha256 prefix>` into the generated `hero-backdrop-crowd.ts` (`STILLS`, `IDLERS`), so every render gets fresh URLs. Static assets ignore the query, so the files themselves keep their names.
- **The crowd idles (user request; the one exception to "shapes stay still"):** nobody walks (a strolling version with motion blur was tried first and dropped for this). Nine shoppers on the tablet still and four on the phone's do something small in place on 6–7 s loops, staggered: sip a drink, look around, shift their weight, nod and gesture. People are jointed at the hips, neck and shoulders for it. `bun run render:backdrop` leaves the idlers out of the still and bakes each loop at 8 frames a second through the same grade (without baked grain, which would double the bytes; the CSS grain and blur hide it). It keeps only the pixels that differ from the still, so anyone in front still covers them, and lays the frames side by side in one strip per person (`public/landing/backdrop/idle/`, 91 KB on the tablet, 39 KB on the phone). Where they sit goes into `src/web/features/landing/hero-backdrop-crowd.ts` (generated). HeroBackdrop shows each strip through a one-frame window and steps it with `steps()` on a transform. The hidden device's strips are lazy and never load. Reduced motion shows the first frame, the rest pose.
- Checked at 2560×1440, 1920×1080, 1440×900, 1280×860, 1024×768, 820×1180, 390×844 and 360×740.

## 2026-12-15: Products can be deleted; All sales shows 10 per page (user request)
- **Row menu:** each row of the All products table has a ⋯ menu: Edit (opens the product sheet), Archive or Restore, and Delete. Archive asks first (as in the sheet); Restore doesn't. Delete asks with a red confirm.
- **Delete is a real delete,** not an archive (user chose this over "delete = archive"): `DELETE /api/products/:id` → `services/products.deleteProduct` → `adapters/nhost/products.deleteProduct`, filtered by `owner_user_id` (another merchant's id is a 404). Sale lines already keep their own name, SKU and price, and `sale_items.product_id` is `on delete set null` (the frozen-item trigger allows that one change), so sales history, totals and exports don't change. An open sale's line for a deleted product just stops taking stock when it's paid, and the product's past sales leave the Products "top products" view. No migration needed.
- **All sales** pages at 10 instead of 20.

## 2026-12-15: The store icon is a Loops pattern, not an emoji (user request)
- **What:** the store-icon picker (onboarding and Profile) offers twelve DiceBear "Loops" patterns, the library the account avatar already uses, instead of sixteen emoji. One per Loops background colour, named for it (Rose … Slate), shown still in the grid. "Use default" goes back to the account's own pattern (seeded with the Privy id). Supersedes the emoji list in "Onboarding: store icon, first product, wallet last".
- **One avatar everywhere:** the chosen pattern is the merchant's avatar in the sidebar, the Profile header, the onboarding store preview and the Overview's Sales today card (`useAvatarSeed`: the picked icon, else the Privy-id pattern; nothing while the profile loads, so the default never flashes first).
- **Data:** `store_icon` holds the pattern's seed (`loops-22` etc., from `src/shared/store-icons.ts`; fits the existing 1–16 character check, so no migration). Stores that saved an emoji read back as no choice (`knownStoreIcon` in the profile service) until they pick a pattern, so their next save isn't rejected. The seeds are fixed: changing one changes every store that chose it.

## 2026-12-16: A production build without VITE_PRIVY_APP_ID fails (user report: "Missing VITE_PRIVY_APP_ID" on the live site)
- **Cause:** a deploy on 2026-12-15 was built from a fresh checkout that had no `.env`. Vite inlines `VITE_*` at build time, so the live bundle had no Privy app id and showed the "Missing VITE_PRIVY_APP_ID" screen instead of signing in.
- **Fix:** `requireClientEnv()` in `vite.config.ts` throws during `vite build` when `VITE_PRIVY_APP_ID` is empty, so a build like that stops before it can be deployed. Dev is unaffected. A deploy from a separate checkout must copy `.env` (and `.dev.vars` for `vite preview`) into it first.

## 2026-12-16: The env templates are no longer tracked (user request)
`.env.example` and `.dev.vars.example` are gitignored and removed from the repo (the local copies stay). README → Setup now lists the keys for `.env` and `.dev.vars` instead, and the build guard's message points there.
