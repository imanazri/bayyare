# CLAUDE.md

A mobile-first web app for solopreneurs and micro-businesses. They **invoice in any fiat currency CoinGecko supports, settle only in USDC on Solana, and report in their home currency**. Privy handles login and embedded Solana wallets, CoinGecko supplies reference prices, Solana settles payments, and Nhost (Postgres + Hasura) stores the data.

**Scope rule:** multi-currency at the interface, USDC-only at the settlement layer. Trim infrastructure complexity, not core business utility.

- `docs/PLAN.md` is the scope baseline: product, journeys, data model, phases, testing checklist.
- `docs/decisions.md` records deviations (Cloudflare instead of Vercel, Vite + Hono instead of Next.js, bun, and others). **It overrides PLAN.md.** Append to it whenever you deviate.

## Commands (bun only)

| Task | Command |
|---|---|
| Dev server (SPA + Worker, HMR) | `bun run dev` → http://localhost:5173 |
| Lint + format check / autofix | `bun run check` / `bun run format` |
| Typecheck | `bun run typecheck` |
| Tests (vitest inside workerd) | `bun run test` (**not** `bun test`) |
| Production build | `bun run build` |
| Deploy to Cloudflare | `bun run deploy` |
| Regenerate `Env` types | `bun run cf-typegen` (run after any `wrangler.jsonc` change) |

Before reporting a task as done, run `check`, `typecheck`, `test` and `build`, and report the results as they are.

## Layout

```
src/
  shared/      Pure, isomorphic TS. No fetch, no env, no DOM, no Node. Imported by both sides.
    domain.ts    Enums (InvoiceDirection, InvoiceStatus, QuoteStatus, PaymentType…)
    money/       decimal.js fiat math, bigint USDC base units, invoice totals
    currencies/  ISO 4217 allowlist + minor units
    schemas/     zod schemas + DTO types (forms AND API validators)
  web/         React SPA (Vite, Tailwind v4, react-router, TanStack Query)
    features/<area>/   Pages + feature components: home, invoices, pay, contacts, profile, checkout
    components/layout|ui/
    providers/   Privy + React Query
    lib/api.ts   The only way the SPA talks to the backend (/api/*)
  worker/      Cloudflare Worker (Hono), all under /api
    routes/      HTTP: parse + validate (zod), auth, call a service, shape the response
    services/    Business logic. Takes `userId` from the verified session
    adapters/    Provider I/O only: coingecko, solana, nhost, privy
    middleware/  auth (Privy JWT), errors, rate-limit
    lib/         Worker-only helpers (e.g. `validate()` = zValidator with the standard error shape)
    jobs/        Cron Trigger handlers (reconciliation)
docs/          PLAN.md, decisions.md
.claude/skills Project skills (see below)
nhost/         Created by `nhost init` in Phase 0: migrations + Hasura metadata
```

**Boundaries** (Biome enforces the first two):
- `web` never imports `worker`. `shared` never imports `web` or `worker`.
- In the Worker, layers go one way: route → service → adapter. Routes never call adapters directly, and adapters contain no business rules.
- The browser only calls `/api/*`. It never talks to Hasura, CoinGecko or a privileged RPC directly.
- Import aliases are `@shared/*`, `@web/*` and `@worker/*`.

## Non-negotiables

### Security & data access
- Secrets stay in the Worker: `.dev.vars` locally, `wrangler secret put` in prod. **Never prefix a secret with `VITE_`.** Only `VITE_PRIVY_APP_ID` and `VITE_SOLANA_NETWORK` reach the client.
- Privy is the **only** auth provider. No Nhost Auth, no second login, and don't assume Hasura accepts Privy JWTs.
- Every private route uses `requireAuth`, which verifies the Privy token server-side and maps it to an internal `app_users.id`.
- **Owner ids come from the session, never from the request.** The Hasura admin secret bypasses permissions, so every query and mutation must filter by owner. Child rows (invoice items, quotes, payments) are scoped through their parent invoice.
- Only use parameterised GraphQL variables. Never forward client-supplied GraphQL. Hasura metadata denies anonymous and user roles on every business table.
- Public invoice lookup uses a high-entropy opaque token and returns a minimal read-only DTO. Public quote and verify routes are rate-limited.
- Never log or return tokens, secrets, raw GraphQL errors or RPC URLs. Use the `{ error: { code, message } }` shape (see `middleware/errors.ts` → `AppError`).
- Don't store private keys, and don't give the server signing authority. The user explicitly approves every transfer in Privy.

### Money
- Never use JS `number` for money. Fiat uses `decimal.js`. USDC uses `bigint` base units (6 decimals).
- Money crosses API, GraphQL and DB boundaries as **decimal strings** or integer base-unit strings.
- `USDC payable = invoice total / USDC price in invoice currency`, **rounded up** to 6 dp. Fiat rounds to the currency's minor units, which may be 0 (JPY) or 3 (KWD). Discount applies before tax. Totals are always recalculated on the server.
- Reporting value is the actual USDC settled × the USDC price in the reporting currency, captured with its own timestamp at settlement. Never overwrite historical valuations later.
- Details: `.claude/skills/money-math`.

### Quotes & payments
- Quotes are immutable, last 60 s (`QUOTE_TTL_SECONDS`), and carry a unique reference. Reject prices that are missing, stale (`PRICE_MAX_AGE_SECONDS`) or nonpositive. Block new quotes when USDC/USD is outside `USDC_DEPEG_MIN/MAX`. An expired quote can't start a payment.
- **Never fabricate a payment or a live price.** Mock prices only in tests or in clearly labelled demo fallbacks.
- The client never sets paid status or authoritative totals. A client-submitted signature is only a hint.
- Mark something paid only after a **finalised** transaction matches on network, mint (the configured `USDC_MINT` only), recipient ATA and owner, amount, reference, and a unique signature.
- Settlement runs through **one transactional Postgres function** that locks the invoice, inserts the payment idempotently and updates the invoice and quote. Never split it across GraphQL calls.
- Late, underpaid, overpaid and ambiguous transfers are recorded and flagged as `review`. There are no automatic retries or refunds.
- Wallet top-ups and external transfers never count as business income or expense.
- Details: `.claude/skills/solana-payments`.

### Out of scope (don't build, don't add deps for)
Swaps (Jupiter or anything else), multiple settlement assets or chains, custom on-chain programs, a proprietary token, fiat off-ramp or bank payouts, escrow or lending, native apps, PWA installation, push notifications, Nhost Auth/Storage/Functions, full accounting/ERP, inventory, tax-compliance automation. Stretch goals (PLAN §4) only after the Phase 3 gate.

## Cloudflare Workers runtime
- No Node `fs` or `child_process`, and no long-lived in-memory state. `nodejs_compat` is on, but prefer Web APIs (`fetch`, `crypto.subtle`).
- Use `@solana/kit`, not `@solana/web3.js` v1 or `@solana/pay`. Use `jose` for JWTs, not `@privy-io/server-auth`.
- Caching: the KV binding `CACHE` holds durable, rarely-written data (e.g. the last-known-good currency list). Use a per-isolate memo for short-lived data. The Cache API is a no-op on `*.workers.dev`. Add bindings to `wrangler.jsonc`, then run `cf-typegen`.
- Outbound `fetch` from Workers sends no User-Agent. Set a generic one (some providers, CoinGecko included, reject requests without it).
- Background work goes in `scheduled()` → `jobs/`, or `ctx.waitUntil`. Don't rely on the payer's browser staying open.

## Docs first
Integrations change fast. Before writing or changing integration code, check the current official docs and log any surprises in `docs/decisions.md`:
- CoinGecko: the user-level `coingecko` skill or the `coingecko-docs` MCP. Demo vs Pro keys use different base URLs and headers (`COINGECKO_API_TIER`).
- Solana: the `solana-mcp` tools (`Solana_Documentation_Search`, `get_documentation`).
- Privy: https://docs.privy.io/ (Solana embedded wallets, React SDK v3, JWKS and token claims).
- Nhost/Hasura: https://docs.nhost.io/ (CLI migrations, metadata, tracked functions).

Use **Devnet only**, and label test assets conspicuously in the UI. Never claim an integration works if it hasn't been exercised for real.

## Conventions
- TypeScript strict with `noUncheckedIndexedAccess`. No `any`. Use `unknown` and narrow it.
- Validation: one zod schema in `src/shared/schemas`, used by both the web form and the `@hono/zod-validator` route.
- Naming: API JSON is camelCase. DB tables and columns are snake_case, mapped only in `adapters/nhost`. Files are kebab-case `.ts`, React components are `PascalCase.tsx`, and hooks are `useThing.ts`.
- Tests sit next to the code as `*.test.ts` and run in workerd. Pure `shared/` logic needs unit tests (money math especially). Routes get integration tests via `exports.default.fetch`. Mock outbound `fetch`; never hit real providers in tests.
- UI: mobile-first (`max-w-md` shell), touch targets ≥ 44 px, every data view has loading, empty and error/retry states, and everything is keyboard accessible. Always show the **actual USDC amount and network** next to any fiat label, and label fiat values as indicative. Never imply the app holds fiat balances. No trading or market-chart UI.
- Reuse components across invoices and bills (same model, different `direction`).
- Keep dependencies lean. Ask before adding anything heavy or anything that duplicates an existing dep.

## Working order
Phase 0 integration spike (Privy login and wallet on mobile, Devnet USDC transfer, CoinGecko, Nhost connectivity) → Phase 1 foundation → Phase 2 payment engine → Phase 3 dashboard and polish. **Prioritise a working receive → reuse → supplier-payment demo.** Gates are in PLAN §13.

## Project skills (`.claude/skills/`)
- `money-math`: invoice totals, USDC quote rounding, fiat minor units, required tests.
- `solana-payments`: building, signing and verifying USDC transfers, references, reconciliation states.
- `nhost-schema-change`: migrations, Hasura metadata, permissions, the settlement SQL function.
- `add-api-route`: adding a Hono route with validation, auth, owner scoping, errors and tests.
- User-level `coingecko` skill: CoinGecko endpoints, keys, rate limits.
