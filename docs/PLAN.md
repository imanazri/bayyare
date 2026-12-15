# Plan: a mini ERP for small merchants, paid on Solana

The scope baseline. `docs/decisions.md` overrides it where they differ (see its last entry, "2026-12-14: Pivot to a merchant mini ERP"). The invoicing and lucky-packets plans this replaces are in git history and in `.context/pre-erp-snapshot.tar.gz` (local, not committed).

## 1. Product

A merchant runs a small shop from their phone:
- **Products:** a catalogue with an optional stock count. No variants.
- **Sell:** a POS cart. The customer pays by scanning a Solana Pay QR (USDC, SOL or MYRC directly, or a curated token swapped into exact USDC), or the merchant logs cash or other by hand. Card was removed on 2026-12-15; old card sales still display.
- **Overview:** Shopify-style analytics for a period.
- **Export:** CSV records for the merchant's accountant. Records only, no tax filing.
- **Tax:** one optional store-wide rate, added at checkout or included in prices, snapshotted on each sale (decisions.md, 2026-12-15).

**Payments:** Solana Pay *transfer requests* straight into the merchant's own wallet, in USDC, SOL or MYRC (a Malaysian ringgit stablecoin, the example local stablecoin). The app holds no funds, keeps no keys and signs nothing. Solana Devnet only.

**CoinGecko's part:**
- **Quotes.** A sale is priced in fiat. At charge time the fiat total is converted to the asset with a fresh CoinGecko price, rounded up.
- **Peg guard.** A stablecoin outside its peg band can't be charged.
- **Valuation.** Every on-chain payment is valued in the sale currency at settlement, and every crypto amount shows an indicative fiat value.

## 2. Flows

1. **Add a product** (`/products`, `/products/:id` modal): name, optional SKU, price (fiat, defaults to the base currency), optional stock count and low-stock mark. Archive hides it from the till.
2. **Sell** (`/sell`): pick products, adjust quantities, add a custom item. The cart persists in sessionStorage. Products in one sale must share a currency.
3. **Charge:**
   - **Solana QR:** `POST /sales/checkout` prices the cart from the DB, quotes the chosen asset and returns the sale with a payment request. The QR opens full screen as a counter split: a dark stage for the customer (exact token amount, network, the QR, live status) beside a merchant panel (order, total, the rate with "Powered by CoinGecko", asset switch, countdown, cancel). Switching asset supersedes the request with a fresh quote.
   - **Swap token:** the same checkout with `payToken` (JUP, PUMP, BONK, WIF, ZEC; asset USDC). The QR is a transaction request to `/api/pay/:reference`; the stage shows ≈ the token amount and the exact USDC the shop receives.
   - **Cash, other:** `POST /sales` records the sale paid at once and takes stock.
4. **Settle (QR):** the POS polls `POST /sales/:id/sync` every 3 s. It shows "confirming" at `confirmed` and Paid only at `finalized`. The cron catches anything the screen missed. Stock is taken when the sale becomes paid.
5. **Sales** (`/sales`, `/sales/:id` modal): list, filter by channel and status, see items, payments and explorer links. Void a manual sale (restocks) or an unpaid QR sale. A paid QR sale can't be voided; refunds are off-app.
6. **Overview** (`/`): period control; gross sales, orders with units, average order; daily chart; channel and asset breakdown with exact token amounts; top products; low stock; recent sales.
7. **Export** (the rail's Export item, a page): `sales`, `items`, `payments` and `products` CSVs for a date range.

**Limits:** 50 lines per sale, 9,999 units per line, `PRODUCT_MAX_COUNT` (2,000) products per merchant. A payment request lives `PAY_REQUEST_TTL_SECONDS` (120 s).

## 3. Payments

- **QR:** `solana:<merchant wallet>?amount=&spl-token=<mint>&reference=&label=&message=`. SOL has no `spl-token`. The customer's wallet builds and sends the transfer and pays the network fee.
- **Assets** (`src/shared/tokens.ts`): USDC (6 dp, `USDC_MINT`), SOL (9 dp, native), MYRC (6 dp, `MYRC_MINT`, `blox-myrc`, pegged to MYR). MYRC is offered only when `MYRC_MINT` is set. On Devnet it is a test token made by `scripts/devnet-test-token.ts`.
- **Quote:** fiat total ÷ fresh price, rounded up to the base unit. At par when the sale currency is the stablecoin's peg currency, still only after a fresh, in-band price. Missing or stale price → 503; outside the peg band → 409 `stablecoin_depegged`.
- **Settlement:** find transfers by the request's `reference`, verify each at `finalized`, then `settle_sale_payment` gives the verdict: verified, underpaid or overpaid. A matching payment on an expired or superseded request still settles within 30 minutes if the sale is unpaid. A mismatch or a second payment goes to `review`.
- **Swap tokens** (`src/shared/swap-tokens.ts`; decisions.md, 2026-12-15): a transaction request (`solana:https://<host>/api/pay/<reference>`). The Worker builds one customer-signed transaction: swap ExactIn (Jupiter V2 on Mainnet, our Orca pools on Devnet), then `transferChecked` exactly N USDC to the merchant with the reference. Guards: fresh CoinGecko on-chain price of the real token, reserve ≥ `SWAP_MIN_LIQUIDITY_USD`, price impact, deviation from CoinGecko, and on Devnet the pool's depth.
- Details: `.claude/skills/solana-payments`.

## 4. Data model

Migration `1765010000000_merchant_commerce`, schema `app`, admin-only (no Hasura role permissions). It drops the invoicing tables and any packet tables, and keeps `app_users` (`business_name`, `reporting_currency` as the base currency, the wallet copy synced from Privy).
- **`products`:** owner, name, SKU (unique per owner), `unit_price` + `currency`, `stock_qty` (null = not tracked; may go negative), `low_stock_at`, `archived_at`, and an optional photo (`image_data`, a ≤ 200 KB JPEG/PNG/WebP data URL, with `image_updated_at` as its version; migration `1765020000000_product_images`).
- **`sales`:** owner, per-owner `seq` (shown as S-0001), channel (`solana_qr`, `cash`, `card`, `other`), status (`awaiting_payment`, `paid`, `expired`, `void`, `review`), `review_reason`, currency, total, note, `occurred_at`, `paid_at`, `voided_at`. Only lifecycle columns change after insert (trigger). Manual sales are always `paid` or `void`.
- **`sale_items`:** sale, product (nullable for custom lines), name and SKU snapshots, unit price, qty, line total. Immutable.
- **`payment_requests`:** sale, asset, mint, decimals, `amount_base_units`, unique `reference`, recipient wallet, network, price, `price_at`, `at_par`, `expires_at`, status (`active`, `paid`, `expired`, `superseded`). Immutable except status; paid stays paid.
- **`payments`:** sale, request, unique signature, asset, mint, amount, payer, block time, status (`finalized`, `review`), review reason, and the value at settlement (currency, price, amount, time). Immutable.
- **Functions** (tracked as mutations): `record_sale`, `open_sale`, `replace_payment_request`, `settle_sale_payment`, `expire_payment_requests`, `void_sale`. Details: `.claude/skills/nhost-schema-change`.

## 5. API (all under `/api`)

| Route | Auth | Purpose |
|---|---|---|
| `GET /health`, `GET /currencies` | public | Health check; the fiat currency list |
| `GET /prices/assets?currency=` | public | 1 unit of each payable asset in a fiat currency |
| `GET /me` | user | The session user, wallet, balances and accepted assets |
| `GET`/`PATCH /profile` | user | `businessName`, `baseCurrency` |
| `GET`/`POST /products`, `GET`/`PATCH /products/:id` | user | Catalogue; `archived` in the PATCH body archives |
| `GET /sales`, `GET /sales/:id` | user | List (date, channel, status, number search) and detail |
| `POST /sales` | user | Record a manual sale (paid at once) |
| `POST /sales/checkout` | user | Open a QR sale and its first payment request |
| `POST /sales/:id/request` | user | Switch asset or requote (supersedes the active request) |
| `POST /sales/:id/sync` | user | Find and settle payments by reference |
| `POST /sales/:id/void` | user | Void a manual sale or an unpaid QR sale |
| `GET /analytics?from&to` | user | Overview data: UTC days, paid sales in the base currency, 5,000-row cap with `truncated` |
| `GET /exports/{sales,items,payments,products}.csv?from&to` | user | RFC 4180, BOM, formula-injection guard, 413 past 10,000 rows |

`GET /prices` and `GET /prices/usdc-history` are left over from invoicing. The SPA no longer calls them.

## 6. Config and keys

- **Secrets:** `NHOST_GRAPHQL_URL`, `NHOST_ADMIN_SECRET`, `COINGECKO_API_KEY`, `PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `SOLANA_RPC_URL`, `CRON_SECRET`. No Solana keys.
- **Local only:** `DEVNET_TOKEN_AUTHORITY_SECRET` in `.dev.vars`, read by `scripts/devnet-test-token.ts`, never by the Worker.
- **Vars** (`wrangler.jsonc`):
  - Solana: `SOLANA_NETWORK`, `USDC_MINT`, `USDC_DECIMALS`, `MYRC_MINT` (empty = MYRC off).
  - Prices: `PRICE_MAX_AGE_SECONDS`, `USDC_DEPEG_MIN/MAX` (0.99–1.01), `MYRC_DEPEG_MIN/MAX` (0.97–1.03), `COINGECKO_API_TIER`, `STABLECOIN_PEG_TOLERANCE`.
  - Sales: `PAY_REQUEST_TTL_SECONDS`, `PRODUCT_MAX_COUNT`.
- **Cron:** every minute (`jobs/sales.ts`): expire stale requests and sales, then settle requests from the last 30 minutes by reference.

## 7. Gate: Devnet end to end

Built and covered by mocked route, service and unit tests. Nothing has run against hosted Nhost or on-chain yet. Record each result in `docs/decisions.md`, and don't claim a step works until it has run.

**Setup**
- [x] Back up the hosted DB (2026-12-15: `.context/backups/`). Keep the user's own `app_users` row.
- [x] Get the user's explicit go-ahead.
- [x] Apply `1765010000000_merchant_commerce` to hosted Nhost, track the tables and the 6 functions, and check `get_inconsistent_metadata`.
- [x] Run `bun run nhost:metadata` and diff it against the hand-written metadata.
- [ ] Fund the `DEVNET_TOKEN_AUTHORITY_SECRET` wallet at faucet.solana.com, run `bun run devnet:token create`, and set `MYRC_MINT`.
- [ ] Mint test MYRC to the paying wallet (`bun run devnet:token mint <mint> <wallet> <amount>`). Get Devnet USDC from faucet.circle.com.
- [x] Back up, get the go-ahead, and apply `1765030000000_swap_payments`, then `1765040000000_store_tax`, to hosted Nhost; re-export metadata (2026-12-15).
- [x] Get Devnet USDC for the authority, run `bun run devnet:swap create`, set `DEVNET_SWAP_TOKENS` (2026-12-15: 5 pools, 3.5 USDC each).
- [ ] `bun run devnet:swap mint JUP <customer wallet> 100` for the paying Phantom wallet.

**Run** (local `bun run dev`, paying from Phantom mobile on Devnet)
- [ ] Create products, one with stock tracked.
- [ ] QR sale in USDC: scan, pay, see "confirming", then Paid.
- [ ] QR sale in SOL.
- [ ] QR sale in test MYRC on a ringgit sale (at par).
- [ ] Switch asset on an open sale; the old QR is superseded.
- [ ] QR sale paid with a swap token (JUP lookalike) from Phantom: needs a public URL for `/api/pay` (deploy or tunnel). The merchant's USDC rises by exactly N; `payments.csv` shows the JUP amount.
- [ ] Cash sale.
- [ ] Void the cash sale; stock comes back.
- [ ] Stock decrements on paid sales.
- [ ] The cron settles a payment with the POS screen closed.
- [ ] Overview shows the sales, the channel and asset breakdown and low stock.
- [ ] CSV exports open in a spreadsheet.

## 8. Known limits

- **Payer identity:** anyone can pay a QR. The payer is whoever signed the transfer, read from chain data.
- **Refunds:** off-app. A paid QR sale can't be voided.
- **Overpayment and underpayment** go to `review`; a human resolves them off-app.
- **Valuation:** CoinGecko prices are indicative. A sale paid at par is still valued at the market price at settlement.
- **Other currencies:** products and sales may be in any supported fiat. The Overview converts sales outside the base currency at CoinGecko's current rate (indicative, ≈), and lists only those with no fresh rate (decisions.md, 2026-12-15).
- **Token-2022:** the merchant's ATA is derived on the classic Token program only (USDC, MYRC and the test token all use it).
