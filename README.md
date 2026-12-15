# Bayyare

**Bayyare is a POS app that lets merchants sell anywhere with their phone or tablet, and accept payments in cash, USDC, SOL, local stablecoins or other crypto coins.**

**Live:** https://bayyare.imannazri.com (Solana Devnet, test tokens only)

![A sale on Bayyare: add items with options, show the QR, paid](docs/media/sell-flow.gif)

<sub>A sale at the till: items with options, the Solana Pay QR and the Paid screen. Demo data, recorded from the app's own dev fixtures.</sub>

## What it does

- **Sell anywhere.** A till for a tablet on the counter or a phone in the hand: product tiles, a cart, store tax, then charge.
- **Take any payment.**
  - **Cash:** one tap at the till. The sale is paid at once and stock goes down. It shows up in the Overview and the exports next to the crypto sales, and voiding it restocks the items.
  - **USDC or SOL:** the customer scans a Solana Pay QR for the exact amount, priced live from CoinGecko.
  - **Local stablecoins:** MYRC (Malaysian ringgit) is the example. A ringgit sale paid in MYRC is 1:1. Each extra stablecoin is one registry entry and one env var.
  - **Other coins:** JUP, PUMP, BONK, WIF or ZEC. The customer's wallet swaps them and pays the merchant an **exact USDC amount** in the same transaction.
- **Run the shop.** Products with photos, options (Size, Milk…) and stock counts. Shopify-style Overview, Sales and Products analytics. CSV exports for the accountant.
- **No custody.** Money goes straight from the customer's wallet into the merchant's own wallet. Bayyare holds no funds and no keys, and never signs for anyone.

## Screenshots

Demo data from the app's dev fixtures (`?data=demo`). Prices and QR amounts are live CoinGecko quotes.

| | |
|---|---|
| ![Till: product tiles and the cart](docs/media/till.jpg) | ![QR: the customer's side and the merchant's panel](docs/media/qr.jpg) |
| **Shop.** The till on a tablet: tiles, cart, tax, cash or Solana QR, and the coin to pay in. | **QR.** The exact USDC amount, the CoinGecko rate, the coin switcher and the expiry. |
| ![Paid screen](docs/media/paid.jpg) | ![Overview](docs/media/overview.jpg) |
| **Paid.** Shown once the transfer is finalised on Solana, with low-stock alerts and the transaction link. | **Overview.** Sales today, gross sales, orders, average order and daily sales. |
| ![Sales analytics](docs/media/sales.jpg) | ![Products analytics](docs/media/products.jpg) |
| **Sales.** Charts against the previous period, and how customers paid (cash, Solana QR). | **Products.** Top products by revenue, units sold and low stock. |

<p>
  <img src="docs/media/phone-till.jpg" alt="Till on a phone" width="240">
  <img src="docs/media/phone-qr.jpg" alt="QR on a phone" width="240">
  <img src="docs/media/export.jpg" alt="CSV export" width="420">
</p>

<sub>On a phone: the till carousel and the QR, with "Open in wallet". Right: CSV export.</sub>

## How the CoinGecko API is used

CoinGecko is the price source for every amount the customer pays. All calls go through the Worker (`src/worker/adapters/coingecko/client.ts`); the browser never calls CoinGecko itself.

- **QR quotes: `/simple/price`.** At charge time the sale total (in any fiat the merchant uses) is divided by a fresh price for USDC, SOL or MYRC and rounded **up** to the coin's smallest unit. A price that is missing, nonpositive or older than `PRICE_MAX_AGE_SECONDS` blocks the charge.
- **Peg guard.** A stablecoin outside its band can't be charged: USDC 0.99–1.01, MYRC 0.97–1.03 MYR. When the sale is in the coin's own currency (a ringgit sale paid in MYRC), the quote is 1:1, but only after a fresh, in-band price.
- **Swap payments: `/onchain/simple/networks/solana/token_price/{mints}`**, called once for all the swap tokens with `include_total_reserve_in_usd` and `include_inactive_source`. It prices JUP, PUMP, BONK, WIF and ZEC by their real Mainnet mints. A token is refused if:
  - its pool reserves are under $250k;
  - its last trade is older than 15 minutes;
  - the swap route's price is more than 3 % away from CoinGecko's.

  We found that `last_trade_timestamp` only comes back with `include_inactive_source=true`.
- **Currencies: `/simple/supported_vs_currencies`**, filtered to ISO 4217. It sets which base currencies a merchant can pick, and the last good list is cached in Workers KV.
- **Mixed-currency analytics.** The Overview converts sales priced in other currencies to the base currency with one `/simple/price` call, using USDC as the cross rate.
- **Value at settlement.** Each payment records its fiat value, with a timestamp, when it settles, and that value is never rewritten. Every crypto amount in the UI carries an indicative (≈) fiat value.
- **Credit.** The QR screen shows the rate with "Powered by CoinGecko". `COINGECKO_API_TIER` switches between Demo and Pro (they use different base URLs and headers). The on-chain endpoint needs a key, so swap tokens are offered only when `COINGECKO_API_KEY` is set.

## How Solana is used

- **Solana Pay QR.** On the live https site every QR is a **transaction request** (`solana:https://<site>/api/pay/<reference>`). When it's scanned, the Worker builds an unsigned transaction. The customer's wallet pays the fee and is the only signer. On localhost, where a phone can't reach the server, direct payments fall back to a plain **transfer request** (`solana:<wallet>?amount=…&spl-token=…&reference=…`).
- **Coins.** USDC (Circle's Devnet mint), native SOL and MYRC (a 6-decimal Devnet stand-in that we mint ourselves). The merchant's wallet is their **Privy embedded Solana wallet**.
- **Swap to USDC in one transaction.** For JUP, PUMP, BONK, WIF or ZEC the transaction runs, in order:
  1. compute budget;
  2. create both USDC accounts (idempotent);
  3. swap the token into the customer's own USDC account;
  4. `transferChecked` **exactly N USDC** to the merchant, carrying the sale's reference.

  If the swap comes up short, the whole transaction fails. On Devnet the swap goes through our own Orca Whirlpool pools of lookalike tokens (`bun run devnet:swap`). On Mainnet it would use Jupiter's Swap API, which is covered by mocked tests only.
- **Settlement.**
  - The Worker finds the payment by its `reference` (`getSignaturesForAddress`) and checks it at **finalized**: it succeeded, it went to the merchant's wallet or token account, it's the right mint, and the full amount was credited.
  - One Postgres function then marks the sale paid and takes stock.
  - The till polls every 3 s, and a Cron Trigger every minute catches anything it missed.
  - Some wallets drop the reference (Phantom did on Devnet). For those, a transfer of **exactly** the requested amount still settles the sale, but only if it's the merchant's one open request for that amount.
- **No keys.** There's no platform wallet, no vault and no custom program. The customer signs, and the merchant receives.
- **Client.** The Worker uses `@solana/kit` throughout (not web3.js v1 or `@solana/pay`).

## Setup

### Prerequisites
- [bun](https://bun.sh) ≥ 1.3
- Node ≥ 22.12 for `wrangler types` (on Node 20, use `bunx --bun wrangler types`)
- Accounts and keys:
  - **Privy:** an app with Solana embedded wallets; add `http://localhost:5173` to its allowed origins.
  - **CoinGecko:** a Demo or Pro API key.
  - **Nhost:** a project (Postgres + Hasura): its GraphQL URL and admin secret.
  - **Solana:** a Devnet RPC URL (`https://api.devnet.solana.com` works).
- A Cloudflare account, for deploys only.

### Run it locally
```sh
bun install
cp .env.example .env              # public VITE_* vars (Privy app id, network)
cp .dev.vars.example .dev.vars    # Worker secrets: fill in the keys above
bun run dev                       # http://localhost:5173  (API: /api/health)
```

`.env.example` lists every variable with no values. Only the two `VITE_*` ones go in `.env`, because they ship to the browser. Secrets go in `.dev.vars` (gitignored) and are never given a `VITE_` prefix.

**Database:** apply the SQL in `nhost/migrations/default/` in order through Hasura (`run_sql` with the admin secret), then track the tables and functions as in `nhost/metadata/`. Step-by-step notes are in [`.claude/skills/nhost-schema-change/SKILL.md`](.claude/skills/nhost-schema-change/SKILL.md). `1765010000000_merchant_commerce` is apply-once.

**Try the UI with fake data:** in dev, add `?data=demo` to any page (also `worst`, `empty`, `one`, `huge`, `error`, `first-run`). The merchant data is fake and labelled as such; the prices are live from CoinGecko. The component gallery is at `/dev/components`.

### Optional: test MYRC and swap pools on Devnet
MYRC has no Devnet mint, and the swap tokens don't exist on Devnet.
1. Put a Devnet keypair in `DEVNET_TOKEN_AUTHORITY_SECRET` (`.dev.vars` only, never read by the Worker), then fund it at faucet.solana.com.
2. `bun run devnet:token create` prints a mint. Set it as `MYRC_MINT`, then `bun run devnet:token mint <mint> <wallet> 500`.
3. `bun run devnet:swap create 3.5` makes a lookalike token and an Orca pool for each swap token at the live CoinGecko price. Paste the JSON it prints into `DEVNET_SWAP_TOKENS`. Use `bun run devnet:swap sync` to re-price the pools between sales.

### Deploy (Cloudflare Workers)
```sh
bunx wrangler login
bunx wrangler secret put NHOST_ADMIN_SECRET   # repeat for each name in wrangler.jsonc → secrets.required
bun run deploy                                # on Node 20: bun run build && bunx --bun wrangler deploy
```
For the phone-wallet flow, the site must be on public https (`PUBLIC_APP_URL`, or the request's own origin), and that domain must be in Privy's allowed origins.

## Scripts
| | |
|---|---|
| `bun run dev` | Vite dev server with the Worker running in workerd |
| `bun run check` / `format` | Biome lint + format check / autofix |
| `bun run typecheck` | `tsc -b` across the app, worker and node configs |
| `bun run test` | Vitest inside workerd (use `bun run test`, not `bun test`) |
| `bun run build` | Client assets + Worker bundle into `dist/` |
| `bun run deploy` | Build and `wrangler deploy` |
| `bun run cf-typegen` | Regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |
| `bun run nhost:metadata` | Mirror the hosted Hasura metadata into `nhost/metadata/` |
| `bun run devnet:token …` | Create and mint the Devnet test MYRC |
| `bun run devnet:swap …` | Devnet lookalike swap tokens and Orca pools (`create`, `status`, `sync`, `fund`, `mint`) |
| `bun run capture:screens` | Re-shoot the landing page's app screenshots (needs `bun run dev`) |

## Configuration
- **Public (browser):** `.env` holds `VITE_PRIVY_APP_ID` and `VITE_SOLANA_NETWORK`.
- **Worker secrets:** the names are listed in `wrangler.jsonc` → `secrets.required`. Locally they go in `.dev.vars`; in production use `wrangler secret put`.
- **Worker config, not secret** (`wrangler.jsonc` → `vars`):
  - the network and the USDC and MYRC mints (MYRC is offered only when `MYRC_MINT` is set);
  - price freshness, the peg bands and the CoinGecko tier;
  - the QR lifetime (`PAY_REQUEST_TTL_SECONDS`, 120 s);
  - the swap guards (`SWAP_*`);
  - `PUBLIC_APP_URL` and `DEVNET_SWAP_TOKENS`.

## Stack and layout
One Cloudflare Worker serves the **Vite + React SPA** as static assets and the **Hono API** under `/api/*`. A Cron Trigger settles QR payments and expires stale ones every minute.

| Service | Role |
|---|---|
| Privy | Login and the merchant's embedded Solana wallet |
| CoinGecko | Quotes, peg checks, swap-token prices, currency list, valuation |
| Solana (Devnet) | Solana Pay transaction and transfer requests; Orca pools for swaps |
| Nhost Postgres + Hasura | Data, server-side only, one transactional function per sale state change |

```
src/shared   pure isomorphic code: money math, token registries, currencies, tax, zod schemas
src/web      React SPA: features/{home,sell,sales,products,export,profile,onboarding,landing,auth,commerce}
src/worker   Hono API: routes → services → adapters (coingecko, solana, jupiter, nhost, privy), jobs/
nhost/       migrations + Hasura metadata
scripts/     Devnet test token, Devnet swap pools, metadata export, landing screenshots
docs/        PLAN.md (scope), decisions.md (every decision and deviation), media/ (README images)
.claude/     CLAUDE.md rules live at the root; project skills for coding agents live here
```

## What we built in December

The repo started on **5 Dec 2026**, so everything here was built from 1 Dec onwards. The day-by-day record is [`docs/decisions.md`](docs/decisions.md).

- **5–6 Dec: foundations.**
  - One Worker serving Vite + React and a Hono API on Cloudflare.
  - CoinGecko prices.
  - Spikes, each verified for real: Privy login with embedded Solana wallets, a Devnet USDC transfer checked on-chain, and Nhost connectivity with `requireAuth`.
  - The first product: USDC invoicing for small businesses (invoices, bills, quotes, settlement, a dashboard, a landing page).
- **7–10 Dec: the engine and the look.** A settlement abstraction, design tokens and a component set, Overview charts, CSV exports and a performance pass.
- **14 Dec: two pivots.** First to lucky packets, then, the same day, to the **merchant POS / mini ERP** this README describes. The UI kit moved to shadcn/ui on Radix, restyled.
- **15 Dec: the POS, end to end.**
  - Tablet-first till with a left rail.
  - Product photos and options.
  - Store tax and first-run onboarding.
  - Pay with other coins, swapped to exact USDC: Orca pools on Devnet, Jupiter on Mainnet.
  - The full-screen QR counter split with the CoinGecko credit.
  - Transaction requests for every QR, plus amount matching.
  - Analytics across currencies.
  - Hosted database migrations.
  - Deploy to Workers on a custom domain.
  - A new landing page with a 3D till.

## How we made it

**The pivot.** On 14 Dec we dropped invoicing. A small café or market stall doesn't send invoices; it rings up a cart while the customer waits. So we started again from the counter. The goal was a POS that works on whatever device the merchant already has, takes cash like any till, and takes whatever coin the customer holds, while the merchant gets paid in something stable, in their own wallet.

**The first cut was deliberately simple.**
- **Payments:** Solana Pay transfer requests straight to the merchant's wallet. That deleted the platform fee payer, the vault and every server key from the packets version.
- **Coins:** a small token registry (USDC, SOL, MYRC), where each coin carries its decimals, CoinGecko id, peg currency and peg band.
- **Money:** prices always come from the database, never the client. Amounts are `decimal.js` for fiat and `bigint` base units for tokens, never JS numbers.
- **State:** every sale state change is a single locked Postgres function (`record_sale`, `open_sale`, `settle_sale_payment`…). A paid sale is frozen by a trigger.

**Then the counter shaped the UI.** The merchant's main device is a tablet on a stand, so the app became tablet-first:
- a fixed rail with 64 px tiles and a three-column till;
- a QR that takes the whole screen, split between the customer's side and the merchant's;
- a lime Paid screen you can read from across the counter.

Cash had to be as fast as a QR: one tap records it as paid and takes the stock. Photos, product options and store tax followed, because real menus have a Large Oat Latte and real receipts carry SST.

**"Pay with any coin" without holding anything.** The customer's wallet signs one transaction: swap their token into their own USDC account, then send **exactly** the quoted USDC to the merchant. A short swap reverts the whole thing. CoinGecko's on-chain prices, of the real Mainnet tokens, guard every quote for liquidity, freshness and drift. Jupiter isn't on Devnet, so we minted lookalike tokens, opened our own Orca pools at live CoinGecko prices, and simulated every token's transaction against them before trusting it.

**Real wallets broke our assumptions, twice.**
- **The CoinGecko flag.** CoinGecko's on-chain `last_trade_timestamp` only comes back with `include_inactive_source=true`, a switch the docs don't connect to it. Until we found it, every swap quote was refused as "hasn't traded recently". The timestamp also lags by minutes, so swap tokens got their own 15-minute limit.
- **The missing reference.** Phantom paid a SOL QR on Devnet but left out the Solana Pay reference, so settlement never saw the payment. We fixed it two ways:
  - every QR on the live site became a transaction request we build, so the reference is always in it;
  - a strict exact-amount match now catches the wallets that still drop it.

  Our scheduled settlement job then settled that stuck sale for real.

**Shipping.** Each schema change went to the hosted database only after a full backup, with every GraphQL operation re-validated against the live schema afterwards. The first deploy showed blank screens for some visitors: edges still serving the old version answered new script URLs with HTML. Missing files now return an uncached 404, and the app reloads itself once.

**How we worked.** We built Bayyare with Claude Code agents running in parallel Conductor workspaces:
- **Rules:** [`CLAUDE.md`](CLAUDE.md) holds the non-negotiables (no custody, owner ids from the session, money math, Devnet only).
- **Skills:** project skills in `.claude/skills` (`money-math`, `solana-payments`, `nhost-schema-change`, `add-api-route`) carry the procedures.
- **Docs first:** integrations were checked against current docs through the CoinGecko and Solana docs MCP servers before any code was written.
- **The log:** every deviation and every surprise went into `docs/decisions.md` the same day, along with what had and hadn't been tried for real.

## Tested for real, and not yet

- **Exercised:**
  - live CoinGecko quotes (fiat, on-chain and peg checks);
  - Privy login and embedded wallets;
  - the hosted Nhost schema and permissions;
  - Devnet simulations of USDC, SOL and every swap-token transaction;
  - a real Phantom SOL payment settled by amount matching through the cron;
  - the deployed Worker.
- **Not yet:**
  - a full phone-wallet swap payment settled on the live site;
  - the Mainnet Jupiter path (mocked tests only).
- **Devnet pool depth:** the lookalike pools are shallow, so a swap-token sale tops out at about 2–2.5 USDC.

## Disclaimers
This is a prototype on Solana **Devnet** with test tokens. It isn't a licensed money service and keeps no custody: payments go straight to the merchant's wallet. CoinGecko prices are indicative. The CSV exports are records, not tax advice.

More: product scope in [`docs/PLAN.md`](docs/PLAN.md), decisions and deviations in [`docs/decisions.md`](docs/decisions.md), agent and contributor rules in [`CLAUDE.md`](CLAUDE.md).
