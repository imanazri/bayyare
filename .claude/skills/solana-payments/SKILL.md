---
name: solana-payments
description: How QR payments work on Solana in this app — Solana Pay transfer and transaction requests straight into the merchant's own wallet (USDC, SOL or MYRC), amount matching for wallets that drop the reference, per-request references, finding transfers by reference, finalized-only verification, settle_sale_payment verdicts, the 30-minute settle window, review cases, the sales cron, request TTL and superseding, associated token accounts, the MYRC mint and the Devnet test-token script, and the no-keys rule. Use for any work in src/worker/adapters/solana, services/solana-pay, verify-payment, settlement, pay-config, sales (checkout, switchAsset), jobs/sales, scripts/devnet-test-token.ts, or the Sell QR sheet.
---

# Solana payments

Check the current docs with the `solana-mcp` tools and the Solana Pay spec (docs.solanapay.com) before writing new integration code. The decisions and their history are in `docs/decisions.md` (2026-12-14, "Pivot to a merchant mini ERP").

## The model
- **Transfer requests, not transaction requests.** The QR encodes where to pay and how much. The customer's wallet builds, signs and sends the transfer itself, and pays the network fee.
- **No keys.** The Worker holds no Solana keys, signs nothing, holds no funds and builds no transactions. There is no fee payer, no vault and no Actions/Blink route. Any Solana Pay wallet works, and the wallet needs no public HTTPS URL.
- **Recipient:** the merchant's own wallet, the copy on `app_users` synced from Privy by `/api/me` (`user.walletAddress`). Never from the request. No wallet yet → 409 `wallet_missing`.
- **Refunds** are off-app. A paid QR sale can't be voided.

## Config
- **Vars** (`wrangler.jsonc`): `SOLANA_NETWORK` (`devnet`), `USDC_MINT` (Circle Devnet USDC), `MYRC_MINT` (empty = MYRC not offered), `PAY_REQUEST_TTL_SECONDS` (120).
- **Secret:** `SOLANA_RPC_URL`. Never log or return it.
- **Accepted assets** (`services/pay-config.ts` → `payConfigFromEnv`): SOL always; an SPL asset only when its mint var holds a valid base58 address. `mintFor` throws 400 `asset_unavailable` otherwise. Only the configured mint counts, never a token just because it is labelled USDC or MYRC.

## Assets (`src/shared/tokens.ts`)
| Asset | Decimals | Kind | Mint | CoinGecko id | Peg |
|---|---|---|---|---|---|
| USDC | 6 | spl | `USDC_MINT` | `usd-coin` | USD, 0.99–1.01 |
| SOL | 9 | native | none | `solana` | none |
| MYRC | 6 | spl | `MYRC_MINT` | `blox-myrc` | MYR, 0.97–1.03 |

- MYRC's mainnet mint is `myrcAs6bpP2g5oGHZ3qpgrfZQAFkbo9KUHdqYDXMjGv` (classic SPL Token, 6 dp). It has no Devnet mint.
- Adding a local stablecoin: one registry entry, one mint var, one peg band pair, and the asset in the DB `check` constraints.

## The QR (`services/solana-pay.ts`)
```
solana:<merchant wallet>?amount=<decimal>&spl-token=<mint>&reference=<ref>&label=<business>&message=Sale%20S-0042
```
- `transferRequestUrl` omits `spl-token` for SOL. `amount` is trimmed of trailing zeros (no exponent, no trailing dot). Text is percent-encoded (`%20`, not `+`).
- `label` is the business name (or "Shop"). `message` is the sale number.
- **Reference:** `newReference()` is 32 random bytes as a base58 address, fresh per payment request and unique in the DB. Wallets add it as a read-only, non-signer key, so it needn't be a keypair.
- **Which link** (`toRequestDto` in `services/sales.ts`): on a public https origin (`isPublicHttps(payBaseUrl)`; `PUBLIC_APP_URL` or the request's origin) every QR, direct or swap, is a **transaction request** `solana:https://<origin>/api/pay/<reference>`. The wallet POSTs its account and signs the unsigned transaction we return, so it can't drop the reference. A direct one (`services/pay-transaction.ts`) is the merchant's ATA created idempotently (SPL only, the customer pays the rent), then `transferChecked` / system `transfer` of exactly N, last, with the reference as a read-only key. On localhost (a phone can't reach it) a direct QR stays the transfer request above.
- The QR screen also shows the same link as an "Open in wallet" button on touch screens (Solana Pay docs: offer a direct link on mobile).

## Payment requests (`services/sales.ts`)
- `checkout` prices the cart from the DB, quotes the asset (`priceForQuote` + `fiatToAssetBaseUnits`, see the `money-math` skill) and calls `open_sale`, which inserts the sale and its first request.
- A request freezes the asset, mint, decimals, `amount_base_units`, reference, recipient, network, price, `price_at`, `at_par` and `expires_at` (now + TTL). Only its status changes.
- `POST /sales/:id/request` (`switchAsset`) quotes again and calls `replace_payment_request`: the active request becomes `superseded`, an expired sale goes back to `awaiting_payment`, and a new request is inserted. Allowed only for a QR sale that is `awaiting_payment` or `expired`.

## Settlement (`services/settlement.ts`)
`syncRequest(req)`:
1. `getSignaturesForAddress(reference, { commitment: "finalized", limit: 10 })`, processed **oldest first**. Errored signatures and ones already recorded are skipped.
2. `getTransaction(sig, { commitment: "finalized", encoding: "jsonParsed", maxSupportedTransactionVersion: 0 })`.
3. Verify it (below). A `failed` verdict is logged and ignored; nothing is recorded.
4. Value it at a fresh price in the sale currency (null when stale or missing).
5. `settle_sale_payment` records it in one Postgres transaction, idempotent per signature.

**Amount matching** (`settleByAmount`; decisions.md 2026-12-15): Phantom on Devnet paid a transfer request's exact amount but left the reference out. When nothing finalized carries the reference, a direct (non-swap) request of an unpaid sale (`awaiting_payment`/`expired`), created within the window, also scans the last 20 finalized signatures of the merchant's wallet (SOL) or ATA (SPL), oldest first, made at or after the request. A transfer counts only if the verifier (with `reference: null`) says **verified** (exact amount; never an under/overpayment), no key in it is any request's reference, its signature isn't recorded anywhere, and the merchant has exactly one unpaid request (this one) asking that asset and amount in the window (`amountMatch` in the nhost adapter). Otherwise it is left alone.

If nothing finalized, it checks `confirmed` (limit 5) and returns `"confirming"` so the UI can say "Payment seen, confirming…". A sale is only Paid at `finalized`. A client-submitted signature is never used.

## Verification (`services/verify-payment.ts`, pure)
A transfer counts only if **all** of these hold:
- [ ] `meta.err === null`.
- [ ] The account keys include the request's reference.
- [ ] **Token (USDC, MYRC):** the merchant's ATA for the request's mint is in the keys, its post token balance for that mint is owned by the merchant, and the credit is post − pre (> 0). The ATA is derived with `associatedTokenAddress` (classic Token program only).
- [ ] **SOL:** the merchant's lamports went up; the credit is post − pre.
- [ ] **Payer:** derived from chain data, never given. Token: a signer whose account of that mint was debited. SOL: the non-merchant signer debited the most.
- [ ] Amount: exact → `verified`; otherwise `review` with `underpaid` or `overpaid`.

Failure reasons: `transaction_failed`, `reference_missing`, `recipient_not_credited`, `wrong_recipient_owner` (also what a look-alike mint gives), `payer_not_found`.

## `settle_sale_payment` outcomes
| Sale status | Exact amount | Wrong amount |
|---|---|---|
| `awaiting_payment` or `expired` | payment `finalized`; request `paid`, other active requests `superseded`; sale `paid`; stock taken | payment `review`; sale `review` (`underpaid`/`overpaid`) |
| `void` | payment `review`; sale `review` (`paid_after_void`) | same |
| `paid` or `review` | payment `review` (`extra_payment`); sale keeps its status, `review_reason = extra_payment` | payment `review` (`underpaid`/`overpaid`); sale keeps its status, `review_reason = extra_payment` |

The verdict ignores the request's own status, so a payment on an expired or superseded request still pays an unpaid sale.

## The 30-minute window
`SETTLE_WINDOW_MS` = 30 min. Sync and the cron only scan requests **created** in the last 30 minutes. A payment arriving later against an older request is never found by the app.

## The cron (`jobs/sales.ts` → `runSalesJobs`, every minute)
1. `expire_payment_requests(now)`: active requests past `expires_at` → `expired`; QR sales with no active request left → `expired`.
2. List up to 60 requests from the window (newest first) and run `syncRequest` on each. For a paid sale only its paid request is scanned, so a second payment on it is still flagged.

Each step catches its own errors. Nothing depends on the POS screen staying open.

## The POS (`features/sell/QrCharge.tsx`, `features/commerce/queries.ts`)
- Polls `POST /sales/:id/sync` every 3 s while the sale is `awaiting_payment` or `expired`, also in the background.
- Shows the QR (`qr-code-styling`), the exact token amount and network, ≈ fiat, a countdown and live status. The asset switch is disabled while a payment is confirming.
- "Scan with a Solana wallet on Devnet" is one of the few places Devnet is named.
- The UI never marks a sale paid. It shows what the server reports.

## Devnet test MYRC (`scripts/devnet-test-token.ts`)
- Run locally, never in the Worker: `bun run devnet:token create`, then `bun run devnet:token mint <mint> <wallet> <amount>`.
- It creates a 6-decimal mint on the classic SPL Token program with `DEVNET_TOKEN_AUTHORITY_SECRET` (in `.dev.vars`) as fee payer and mint authority, and mints to the wallet's ATA.
- Fund the authority at faucet.solana.com first. The RPC faucet is closed (`requestAirdrop` returns 410).
- Put the printed mint in `MYRC_MINT` (`.dev.vars` locally, `wrangler.jsonc` for deploys).

## Paying with a swap token (`services/swap.ts`, `routes/pay.ts`; decisions.md 2026-12-15)
- Curated tokens in `src/shared/swap-tokens.ts` (JUP, PUMP, BONK, WIF, ZEC with their **Mainnet** mints). The merchant only ever receives USDC.
- Checkout or switch with `{ asset: "USDC", payToken }`. The request is a normal USDC request (N, reference, recipient) plus `pay_*` columns: the token, its mint on this network, and an indicative estimate with its price.
- The QR is a **transaction request**: `solana:https://<PUBLIC_APP_URL or origin>/api/pay/<reference>`. GET returns `{label, icon}`. POST `{account}` returns `{transaction, message}`: an unsigned v0 transaction with the customer as fee payer and **only signer**. Its instructions are compute budget, both USDC ATAs (idempotent), the swap ExactIn (min out ≥ N), then `transferChecked` exactly N USDC to the merchant's ATA with the **reference as a read-only static key**.
- **Routes:** Mainnet uses Jupiter V2 `/build` (`adapters/jupiter.ts`; `JUPITER_API_KEY` optional), rebuilding once if `otherAmountThreshold` < N. Devnet uses `swapV2` on our own Orca pools (`adapters/solana/orca.ts`, `DEVNET_SWAP_TOKENS` JSON `{SYMBOL: {mint, pool}}`).
- **Guards** (409 `swap_unavailable`, 503 `price_unavailable`/`price_stale`): CoinGecko on-chain price of the real token (last trade within `SWAP_MAX_TRADE_AGE_SECONDS`, 900 s; the request needs `include_inactive_source=true` or CoinGecko omits `last_trade_timestamp`), reserve ≥ `SWAP_MIN_LIQUIDITY_USD`, USDC in its peg band, impact ≤ `SWAP_MAX_PRICE_IMPACT_BPS`, route or pool price within `SWAP_MAX_PRICE_DEVIATION_BPS` of CoinGecko, and on Devnet a vault and depth check (`whirlpoolSwapOut` ≥ N).
- **Verification** (`verifySwapPayment`): the payer is the fee payer. The merchant's USDC ATA must be credited exactly N and the reference present. `paid_base_units` is the payer's drop in the token. Then the same `settle_sale_payment` (with `p_paid_base_units`).
- **Devnet pools** (`scripts/devnet-swap-pools.ts`, `bun run devnet:swap`): `create` makes same-decimals lookalikes and Orca pools (tick spacing 64) at the live CoinGecko price with a USDC-heavy position; `status`, `sync` (swap back to the live price), `fund` and `mint` maintain them. The authority needs Devnet SOL (several tick arrays at ~0.07 SOL each) and Devnet USDC from faucet.circle.com.
- Phantom and Solflare support transaction requests. A phone wallet needs a public https URL, so a local dev server needs a tunnel.

## Test cases
Mocked RPC, Hasura and CoinGecko live in `src/worker/test/harness.ts`, with rows in `test/rows.ts`. Swap fakes (a Whirlpool account encoded with Orca's codec, an RPC handler, a transaction decoder) are in `test/swap-fakes.ts`. Swap coverage: `routes/pay.test.ts` (label, CORS, 404/410, 400s, the composed transaction, every guard), `services/swap.test.ts` (Jupiter composition, rebuild, impact and deviation), `services/verify-swap-payment.test.ts`, and the `payToken` checkout in `routes/sales.test.ts`.

**Covered:**
- `verify-payment.test.ts`: exact token payment with a new ATA, balance delta on an existing ATA, under- and overpaid → review, failed transaction, look-alike mint, foreign ATA owner, nothing received, no signer debited, missing reference, unsigned debit; SOL exact, short, and the failure cases.
- `solana-pay.test.ts`: amount trimming, token URL with percent-encoding, SOL without `spl-token`, distinct references, explorer links.
- `routes/sales.test.ts`: USDC quoted from a fresh price, rounded up, paid to the merchant's wallet; MYRC at par after an in-band price; depeg and stale blocks; wallet missing; exact finalized payment settled with its value; short payment → review; confirmed-not-final reported without settling; recorded signatures skipped; no void of a paid QR sale; cross-merchant 404.

**Not covered yet:**
- the cron (`runSalesJobs`) and `expire_payment_requests`;
- a second payment on a paid sale, and a payment after void;
- a payment on an expired or superseded request settling in the window;
- Token-2022 mints (not supported: the ATA is derived on the classic program).

Nothing here has run on Devnet yet. The end-to-end run is the gate in `docs/PLAN.md` §7. Don't claim a flow works until it has run.
