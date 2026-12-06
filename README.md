# Gecko Payments (working name)

**Get paid globally. Pay globally. Manage locally.**

Invoice in any fiat currency, settle in USDC on Solana, report in your home currency. Built as a mobile-first web app for solopreneurs and micro-businesses.

- Product scope: [`docs/PLAN.md`](docs/PLAN.md)
- Stack decisions and deviations: [`docs/decisions.md`](docs/decisions.md)
- Agent and contributor rules: [`CLAUDE.md`](CLAUDE.md)

## Stack
One Cloudflare Worker serves the **Vite + React SPA** as static assets and the **Hono API** under `/api/*`. A Cron Trigger reconciles payments.
Privy (auth + embedded Solana wallets) · CoinGecko (reference prices) · Solana Devnet USDC (settlement) · Nhost Postgres + Hasura (data, server-side only).

## Prerequisites
- [bun](https://bun.sh) ≥ 1.3
- A Cloudflare account (`bunx wrangler login`) for deploys
- Nhost CLI (`brew install nhost/tap/nhost`) for database work
- Accounts or keys for Privy, CoinGecko (Demo or Pro), and a Solana Devnet RPC

## Setup
```sh
bun install
cp .env.example .env              # public VITE_* vars only
cp .dev.vars.example .dev.vars    # Worker secrets (gitignored)
bun run dev                       # http://localhost:5173  (API: /api/health)
```
Until real secrets are in `.dev.vars`, wrangler prints a "missing required secrets" warning. The shell still runs.

## Scripts
| | |
|---|---|
| `bun run dev` | Vite dev server with the Worker running in workerd |
| `bun run check` / `format` | Biome lint + format |
| `bun run typecheck` | `tsc -b` across app, worker and node configs |
| `bun run test` | Vitest inside workerd (`@cloudflare/vitest-plugin`) |
| `bun run build` | Build client assets + Worker bundle into `dist/` |
| `bun run deploy` | Build and `wrangler deploy` |
| `bun run cf-typegen` | Regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |

## Configuration
- **Public (client)**: `.env` holds `VITE_PRIVY_APP_ID` and `VITE_SOLANA_NETWORK`.
- **Non-secret Worker config**: `wrangler.jsonc` → `vars` holds the network, USDC mint, quote TTL, price freshness, depeg band and CoinGecko tier.
- **Secrets**: names are declared in `wrangler.jsonc` → `secrets.required`. Values go in `.dev.vars` locally, and in production you run:
  ```sh
  bunx wrangler secret put NHOST_ADMIN_SECRET   # repeat for each secret
  ```
  Never give a secret a `VITE_` prefix.

## Database (Nhost)
Hosted project (ap-southeast-1), linked with `nhost link`. Business tables live in the `app` schema; migrations are in `nhost/migrations/default/`, and `nhost/metadata/` mirrors the hosted Hasura metadata (`bun run nhost:metadata`). No Docker is needed: migrations are applied through the Hasura API with the admin secret. See `.claude/skills/nhost-schema-change/SKILL.md`.

## Project layout
```
src/shared   pure isomorphic code: money math, currencies, zod schemas, domain enums
src/web      React SPA: features/{home,invoices,pay,contacts,profile,checkout}
src/worker   Hono API: routes → services → adapters (coingecko, solana, nhost, privy), jobs/
docs/        plan + decisions
.claude/     project skills for coding agents
```

## Disclaimers
This is a prototype on Solana **Devnet** with test tokens. It isn't a licensed payment service and doesn't guarantee tax-compliant invoicing. CoinGecko prices are reference valuations only.
