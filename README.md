# Bayyare

**A mini ERP for small merchants. Paid on Solana.**

1. Keep a product catalogue, with an optional stock count.
2. Ring up sales at a POS cart. The customer scans a Solana Pay QR and pays in USDC, SOL or MYRC straight into your wallet, or with JUP, PUMP, BONK, WIF or ZEC, which their wallet swaps into the exact USDC amount. Or you log cash or other by hand.
3. See sales, orders, top products and low stock on the Overview.
4. Export CSV records for your accountant.

Prices come from CoinGecko. The app holds no funds and signs nothing.

- Product scope: [`docs/PLAN.md`](docs/PLAN.md)
- Stack decisions and deviations: [`docs/decisions.md`](docs/decisions.md)
- Agent and contributor rules: [`CLAUDE.md`](CLAUDE.md)

## Stack
One Cloudflare Worker serves the **Vite + React SPA** as static assets and the **Hono API** under `/api/*`. A Cron Trigger settles QR payments and expires stale payment requests every minute.

| Service | Role |
|---|---|
| Privy | Auth and embedded Solana wallets |
| CoinGecko | Prices for quotes, peg checks and valuation |
| Solana Devnet | Solana Pay transfer requests in USDC, SOL or test MYRC |
| Nhost Postgres + Hasura | Data, server-side only |

## Prerequisites
- [bun](https://bun.sh) ≥ 1.3
- Node ≥ 22.12 for `wrangler types` (on Node 20, use `bunx --bun wrangler types`)
- A Cloudflare account (`bunx wrangler login`) for deploys
- Nhost CLI (`brew install nhost/tap/nhost`) for database work
- Accounts or keys for Privy, CoinGecko (Demo or Pro), and a Solana Devnet RPC
- For test MYRC only: a Devnet keypair funded at faucet.solana.com (the RPC airdrop is closed)

## Setup
```sh
bun install
cp .env.example .env              # public VITE_* vars only
cp .dev.vars.example .dev.vars    # Worker secrets (gitignored)
bun run dev                       # http://localhost:5173  (API: /api/health)
```
Until real secrets are in `.dev.vars`, wrangler prints a "missing required secrets" warning. The app still runs.

In dev, add `?data=demo` (or `worst`, `empty`, `one`, `huge`, `error`) to any page to see it with fake data. The component gallery is at `/dev/components`.

## Scripts
| | |
|---|---|
| `bun run dev` | Vite dev server with the Worker running in workerd |
| `bun run check` / `format` | Biome lint + format check / autofix |
| `bun run typecheck` | `tsc -b` across app, worker and node configs |
| `bun run test` | Vitest inside workerd. Use `bun run test`, not `bun test` |
| `bun run build` | Build client assets + Worker bundle into `dist/` |
| `bun run deploy` | Build and `wrangler deploy` |
| `bun run cf-typegen` | Regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |
| `bun run nhost:metadata` | Mirror the hosted Hasura metadata into `nhost/metadata/` (see the warning below) |
| `bun run devnet:token create` | Create a 6-decimal Devnet test mint standing in for MYRC |
| `bun run devnet:token mint <mint> <wallet> <amount>` | Mint test tokens to a wallet |

## Configuration
- **Public (client):** `.env` holds `VITE_PRIVY_APP_ID` and `VITE_SOLANA_NETWORK`.
- **Non-secret Worker config:** `wrangler.jsonc` → `vars` holds:
  - the network and the USDC and MYRC mints (`MYRC_MINT` empty = MYRC not offered);
  - price freshness, the USDC and MYRC peg bands and the CoinGecko tier;
  - the payment request lifetime (`PAY_REQUEST_TTL_SECONDS`) and `PRODUCT_MAX_COUNT`.
- **Secrets:** names are declared in `wrangler.jsonc` → `secrets.required`. There are no Solana keys. Values go in `.dev.vars` locally. In production, run:
  ```sh
  bunx wrangler secret put NHOST_ADMIN_SECRET   # repeat for each secret
  ```
  Never give a secret a `VITE_` prefix.
- **Local only:** `DEVNET_TOKEN_AUTHORITY_SECRET` in `.dev.vars` is read by `scripts/devnet-test-token.ts` and never by the Worker.

## Test MYRC on Devnet
MYRC has no Devnet mint.
1. Put a Devnet keypair in `DEVNET_TOKEN_AUTHORITY_SECRET` and fund it at faucet.solana.com.
2. `bun run devnet:token create` prints a new mint. Set it as `MYRC_MINT`.
3. `bun run devnet:token mint <mint> <wallet> 500` gives a test wallet 500 tokens.

## Database (Nhost)
- **Project:** hosted (ap-southeast-1), linked with `nhost link`. Business tables live in the `app` schema. There is no local database.
- **Migrations:** `nhost/migrations/default/`, applied through the Hasura API with the admin secret, so no Docker is needed.
- **Metadata:** `nhost/metadata/` mirrors the hosted Hasura metadata (`bun run nhost:metadata`).

The merchant migration (`1765010000000_merchant_commerce`) is applied to the hosted database (2026-12-15). It is apply-once, so put further schema changes in a new migration. See `.claude/skills/nhost-schema-change/SKILL.md`.

## Project layout
```
src/shared   pure isomorphic code: money math, the token registry, currencies, zod schemas, domain enums
src/web      React SPA: features/{home,sell,sales,products,profile,landing,auth,market,commerce}
src/worker   Hono API: routes → services → adapters (coingecko, solana, nhost, privy), jobs/
scripts/     nhost metadata export, Devnet test token
public/      token icons, brand assets, headers
docs/        plan + decisions
.claude/     project skills for coding agents
```

## Disclaimers
This is a prototype on Solana **Devnet** with test tokens. It isn't a licensed money service and keeps no custody: payments go straight to the merchant's wallet. CoinGecko prices are indicative. The CSV exports are records, not tax advice.
