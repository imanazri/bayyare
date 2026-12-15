# Bayyare

**A POS app that lets merchants sell anywhere with their phone or tablet, and take payment in cash, USDC, SOL, local stablecoins or other crypto coins.**

**Live:** https://bayyare.imannazri.com (Solana Devnet, test tokens)

![Bayyare: sell anywhere with Bayyare POS](docs/media/hero.jpg)

## What it does

- **Sell:** a till with product tiles, a cart and store tax.
- **Get paid:**
  - **Cash:** one tap at the till.
  - **USDC, SOL or MYRC** (a ringgit stablecoin): the customer scans a Solana Pay QR.
  - **JUP, PUMP, BONK, WIF or ZEC:** the customer's wallet swaps the coin and pays the merchant an exact USDC amount.
- **Run the shop:** products with photos, options and stock; sales analytics; CSV export for the accountant.
- **No custody:** money goes straight into the merchant's own wallet. Bayyare holds no funds and no keys.

| Till | QR | Overview |
|---|---|---|
| ![Till](docs/media/till.jpg) | ![QR](docs/media/qr.jpg) | ![Overview](docs/media/overview.jpg) |

<sub>Demo data. Prices and QR amounts are live from CoinGecko.</sub>

## How the CoinGecko API is used

- **Quotes** (`/simple/price`): the QR amount is the sale total divided by a fresh price, rounded up. Missing or stale prices block the charge.
- **Peg check:** a stablecoin outside its band can't be charged (USDC 0.99–1.01, MYRC 0.97–1.03).
- **Swap coins** (`/onchain/simple/networks/solana/token_price`): prices JUP, PUMP, BONK, WIF and ZEC, and refuses a coin with thin liquidity, no recent trades or a swap price too far from CoinGecko's.
- **Currencies** (`/simple/supported_vs_currencies`): any fiat CoinGecko supports can be the store's currency. Sales in other currencies are converted for analytics.
- **Value:** each payment's fiat value is saved when it settles. The QR screen credits "Powered by CoinGecko".

## How Solana is used

- **Solana Pay QR:** the Worker builds an unsigned transaction. The customer's wallet signs and pays the fee.
- **Swap to USDC in one transaction:** swap the coin into the customer's USDC, then send exactly the quoted USDC to the merchant. If the swap falls short, the whole transaction fails. On Devnet we use our own Orca pools; on Mainnet it would use Jupiter.
- **Settlement:** the payment is found by its reference, then checked at `finalized` (recipient, mint, amount) before the sale is marked paid. For wallets that drop the reference, an exact-amount match catches it. A cron job every minute picks up anything the till missed.
- **Wallets:** merchants get a Privy embedded Solana wallet. The code uses `@solana/kit` and no custom program.

## Setup

You need [bun](https://bun.sh) ≥ 1.3 and keys for Privy, CoinGecko (Demo or Pro), Nhost (Postgres + Hasura) and a Solana Devnet RPC.

```sh
bun install
# create .env and .dev.vars (both gitignored) with the keys below
bun run dev                       # http://localhost:5173
```

- **`.env`** (public, inlined into the browser bundle): `VITE_PRIVY_APP_ID`, `VITE_SOLANA_NETWORK=devnet`. A production build fails without `VITE_PRIVY_APP_ID`.
- **`.dev.vars`** (Worker secrets, never in the bundle): `NHOST_GRAPHQL_URL`, `NHOST_ADMIN_SECRET`, `COINGECKO_API_KEY`, `PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `SOLANA_RPC_URL` (e.g. `https://api.devnet.solana.com`), `CRON_SECRET`; optional `JUPITER_API_KEY`; `DEVNET_TOKEN_AUTHORITY_SECRET` for the local Devnet scripts only (never deployed).
- **Database:** apply `nhost/migrations/default/` in order (see `.claude/skills/nhost-schema-change`).
- **Demo data:** add `?data=demo` to any page in dev.
- **Checks:** `bun run check`, `typecheck`, `test` and `build`.
- **Deploy:** set each secret with `bunx wrangler secret put <NAME>`, then `bun run deploy`.
- **Optional Devnet test coins:** `bun run devnet:token` (MYRC) and `bun run devnet:swap` (swap pools).

**Stack:** one Cloudflare Worker serves the React app (Vite) and the API (Hono), with Privy, CoinGecko, Solana and Nhost.

## What we built in December

The repo started on 5 Dec 2026. The full log is in [`docs/decisions.md`](docs/decisions.md).

- **5–6 Dec:** the Cloudflare Worker, CoinGecko prices, Privy login, a Devnet USDC transfer and the Nhost database. The first product was USDC invoicing.
- **7–10 Dec:** settlement, the design system, charts and CSV export.
- **14 Dec:** pivot to the merchant POS.
- **15 Dec:**
  - the tablet till, product photos and options, store tax and onboarding;
  - paying with other coins via swap;
  - the full-screen QR;
  - deploy, and the landing page.

## How we made it

We dropped invoicing on 14 Dec. A café or market stall doesn't send invoices: it rings up a cart while the customer waits. So we rebuilt Bayyare as a POS for the device the merchant already owns. It takes cash like any till, and takes whatever coin the customer holds while the merchant gets paid in something stable.

We kept it simple:
- payments go straight to the merchant's wallet;
- prices always come from the database;
- money is never a JS number;
- each sale change is one locked Postgres function.

The tablet on the counter shaped the UI: big tiles, a full-screen QR and a Paid screen you can read from across the counter.

Real wallets taught us two things:
- **Phantom dropped the payment reference.** So every QR became a transaction we build, with exact-amount matching as a backup.
- **CoinGecko's last-trade time is hidden behind a flag.** It only appears with `include_inactive_source=true`.

We built it with Claude Code agents running in parallel Conductor workspaces:
- the rules live in [`CLAUDE.md`](CLAUDE.md);
- step-by-step guides live in `.claude/skills`;
- integrations were checked against the CoinGecko and Solana docs before coding;
- every decision went into `docs/decisions.md`.

## Status

**Tested for real:**
- live CoinGecko quotes;
- Privy login;
- the hosted database;
- Devnet simulations of every payment type;
- a real Phantom payment, settled by the settlement job.

**Not yet:**
- a phone-wallet swap on the live site;
- Mainnet (Jupiter is covered by mocked tests only).

This is a Devnet prototype. It isn't a money service. Prices are indicative, and exports are records, not tax advice.
