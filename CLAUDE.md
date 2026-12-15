# CLAUDE.md

A tablet-first **mini ERP for small merchants** (the main device is a tablet on the counter; phones still work):
1. **Products:** a catalogue of things for sale, each with a price and an optional stock count.
2. **Sell:** a POS cart. The merchant charges by **Solana QR** (a Solana Pay request for the exact amount, paid straight into their own wallet in **USDC, SOL or MYRC**: a transaction request we build on a public https origin, a transfer request on localhost) or logs a cash or other sale by hand. Customers can also pay with a curated Solana token (**JUP, PUMP, BONK, WIF, ZEC**): their own wallet swaps it and pays the merchant an exact USDC amount in one transaction (a Solana Pay transaction request). Card is no longer offered.
3. **Overview:** Shopify-style analytics: gross sales, orders, average order, daily sales, how customers paid, top products, low stock.
4. **Export:** CSV records (sales, items, payments, products) for the merchant's accountant. Records only, no tax filing.

A merchant can set **one store-wide sales tax** (name, rate, added at checkout or included in prices). Each sale keeps its tax snapshot, and the QR charges the total with tax (decisions.md, 2026-12-15).

Prices are in the merchant's base currency (any fiat CoinGecko supports). A QR amount is converted with a fresh CoinGecko price, and every crypto amount carries an indicative fiat value.

The stack: Privy for login and embedded Solana wallets, CoinGecko for prices, Solana for settlement, and Nhost (Postgres + Hasura) for storage.

**Scope rule:** multi-currency at the interface. At the settlement layer, only the assets in `src/shared/tokens.ts`: USDC (`USDC_MINT`), native SOL, and MYRC (`MYRC_MINT`, offered only when set). The swap tokens in `src/shared/swap-tokens.ts` are only ever swapped into USDC inside the customer's transaction; the merchant never receives them. Trim infrastructure complexity, not the core flow.

- `docs/PLAN.md` is the scope baseline: product, flows, data model, status and the end-to-end checklist.
- `docs/decisions.md` records deviations and history (Cloudflare instead of Vercel, Vite + Hono instead of Next.js, bun, the 2026-12-14 pivots from invoicing to lucky packets and then to the merchant ERP, and others). **It overrides PLAN.md.** Append to it whenever you deviate.

## Commands (bun only)

| Task | Command |
|---|---|
| Dev server (SPA + Worker, HMR) | `bun run dev` → http://localhost:5173 |
| Lint + format check / autofix | `bun run check` / `bun run format` |
| Typecheck | `bun run typecheck` |
| Tests (vitest inside workerd) | `bun run test` (**not** `bun test`) |
| Production build | `bun run build` |
| Deploy to Cloudflare | `bun run deploy` |
| Regenerate `Env` types | `bun run cf-typegen` (run after any `wrangler.jsonc` change; needs Node ≥ 22.12, otherwise `bunx --bun wrangler types`) |
| Devnet test MYRC | `bun run devnet:token create` / `bun run devnet:token mint <mint> <wallet> <amount>` (local only) |
| Landing screenshots | `bun run capture:screens [tablet\|phone\|features]` (local only; needs `bun run dev`; writes `public/landing/screens/*.jpg` and `public/landing/features/*.jpg`) |
| Hero backdrop | `bun run render:backdrop` (local only; renders `scripts/hero-backdrop/scene.ts` to `public/landing/backdrop/{tablet,phone}.webp`, the idling shoppers' flip-book strips to `public/landing/backdrop/idle/` and where they sit to `src/web/features/landing/hero-backdrop-crowd.ts` (generated); takes about a minute; re-measure the stage row in `HeroBackdrop.tsx` if its frames change) |
| Devnet swap pools | `bun run devnet:swap create [usdcPerPool] [SYMBOL…]` / `status` / `sync` / `fund <SYMBOL\|all> <usdc>` / `mint <SYMBOL> <wallet> <amount>` (local only; lookalike tokens + Orca pools) |

Before reporting a task as done, run `check`, `typecheck`, `test` and `build`, and report the results as they are.

UI fixtures: `?data=demo|worst|empty|one|huge|error` in dev serves fake merchant data (`src/web/dev/fixtures.ts`). Prices are live from CoinGecko through the real `/api/prices/assets` and `/api/currencies`, so demo QR amounts use real quotes. The exception is `worst`, which uses extreme fake prices. The component gallery is at `/dev/components`.

## Layout

```
src/
  shared/      Pure, isomorphic TS. No fetch, no env, no DOM, no Node. Imported by both sides.
    domain.ts      Enums (PayAsset, SaleChannel, ManualChannel, SaleStatus, PaymentRequestStatus, PaymentStatus)
    tokens.ts      The payable-token registry: decimals, CoinGecko id, peg currency, mint env var, peg band
    money/         decimal.js fiat math, bigint base units per asset, fiat → asset (rounded up)
    currencies/    ISO 4217 allowlist + minor units
    schemas/       zod schemas + DTO types (forms AND API validators)
  web/         React SPA (Vite, Tailwind v4, react-router, TanStack Query)
    features/<area>/   Pages + feature components: home (Overview), sell, sales, products, export, profile, landing, auth, commerce (shared queries + format)
    components/layout|ui/   ui/shadcn = generated shadcn/ui (Radix) components, restyled; ui/*.tsx wrap them with our APIs
    providers/   Privy + React Query
    lib/api.ts   The only way the SPA talks to the backend (/api/*)
    dev/         Component gallery and ?data= fixtures (dev only)
  worker/      Cloudflare Worker (Hono), all under /api
    routes/      HTTP: parse + validate (zod), auth, call a service, shape the response
    services/    Business logic. Takes the user from the verified session
    adapters/    Provider I/O only: coingecko, solana (rpc, ATA lookup, orca), jupiter, nhost, privy
    middleware/  auth (Privy JWT), errors, rate-limit
    lib/         Worker-only helpers: validate() (zValidator with the standard error shape), csv
    jobs/        Cron Trigger handler: sales.ts (settle open QR requests by reference, expire stale ones)
scripts/       Local-only tools: nhost metadata export, devnet-test-token.ts
public/        _headers, token icons
docs/          PLAN.md, decisions.md
.claude/skills Project skills (see below)
nhost/         Migrations + Hasura metadata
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
- Every private route uses `requireAuth`, which verifies the Privy token server-side and maps it to an internal `app_users.id`. A user's wallet is read from Privy server-side (`getPrivyUser`), never taken from the request.
- **Owner ids come from the session, never from the request.** The Hasura admin secret bypasses permissions, so every query and mutation must filter by owner. Sale items, payment requests and payments are reached only through a sale filtered by `owner_user_id`.
- Only use parameterised GraphQL variables. Never forward client-supplied GraphQL. Hasura metadata denies anonymous and user roles on every business table.
- Products, sales, payment requests and payments are all scoped by `owner_user_id` from the session. A sale id from another merchant is a 404, never a 403. Cart lines carry product ids and quantities: **prices always come from the DB**.
- There are no public data routes. Only health, currencies and prices are unauthenticated; currencies and prices are rate-limited per IP (`rateLimit()` in `app.ts`). The one exception is `/api/pay/:reference` (`routes/pay.ts`), the Solana Pay transaction request a customer's wallet calls to pay (a swap token, or USDC/SOL/MYRC directly). It answers only for an active request on an unpaid sale, reveals only the shop's name and an unsigned transaction, and is rate-limited and never cached.
- Never log or return tokens, secrets, raw GraphQL errors or RPC URLs. Use the `{ error: { code, message } }` shape (see `middleware/errors.ts` → `AppError`).
- Don't store users' private keys, and never sign for a user's wallet. **The platform holds no keys and no funds:** customers pay the merchant's wallet directly: their own wallet signs either a Solana Pay transfer it builds, or an unsigned transaction we build for it (`services/pay-transaction.ts`, `services/swap.ts`). `DEVNET_TOKEN_AUTHORITY_SECRET` exists only in `.dev.vars` for `scripts/devnet-test-token.ts` and is never read by the Worker.

### Money
- Never use JS `number` for money. Fiat uses `decimal.js`. Asset amounts are `bigint` base units at the registry's decimals (USDC 6, SOL 9, MYRC 6).
- Money crosses API, GraphQL and DB boundaries as **decimal strings** or integer base-unit strings.
- A QR amount converts the sale total with a fresh CoinGecko price and is **rounded up** to the asset's base unit. Reject prices that are missing, stale (`PRICE_MAX_AGE_SECONDS`) or nonpositive. Block a stablecoin outside its peg band (`USDC_DEPEG_MIN/MAX`, `MYRC_DEPEG_MIN/MAX`). When the sale currency is the stablecoin's peg currency the quote is at par (1:1), still only after a fresh in-band price. A swap-token payment still quotes N USDC this way. The token amount is computed fresh when the wallet scans: CoinGecko on-chain prices of the real Mainnet token, slippage and buffer added, rounded up. It is guarded by trade-age (`SWAP_MAX_TRADE_AGE_SECONDS`), liquidity, price-impact and deviation checks (`services/swap.ts`).
- Fiat rounds to the currency's minor units, which may be 0 (JPY) or 3 (KWD).
- Every fiat value is indicative. A payment's fiat value is captured at settlement with its own timestamp and never rewritten.
- Details: `.claude/skills/money-math`.

### Sales, stock & payments
- A QR sale opens with one **payment request**: asset, mint, exact base units, a fresh per-request `reference`, the merchant's wallet, price and expiry (`PAY_REQUEST_TTL_SECONDS`). It is immutable except its status. Switching asset supersedes it with a new one.
- A sale is marked paid only from a **finalised**, verified transfer found by its reference: success, reference present, recipient is the merchant's wallet (or its ATA for the mint), right mint, amount credited. The one exception is **amount matching** for wallets that drop the reference (decisions.md 2026-12-15): an exact-amount transfer into the merchant's wallet or ATA made after an unpaid direct request, carrying no other request's reference, not recorded yet, and the only unpaid request of that merchant asking that amount (`settleByAmount` in `services/settlement.ts`). `confirmed` only shows "confirming". A matching payment on an expired or superseded request still settles within 30 minutes if the sale is unpaid. Any mismatch or a second payment goes to `review`. Refunds are off-app. For a swap request, the payer is the transaction's fee payer and the merchant must receive exactly N USDC (`verifySwapPayment`).
- State changes run through **one transactional Postgres function each** (`record_sale`, `open_sale`, `replace_payment_request`, `settle_sale_payment`, `expire_payment_requests`, `void_sale`). Functions that change an existing sale lock its row; `record_sale` and `open_sale` lock the merchant's `app_users` row to serialise sale numbers. Never split one across GraphQL calls. A paid sale is frozen by trigger. The migration is apply-once (it reuses the `payments` table name).
- Stock (`stock_qty`, null = not tracked) is taken inside those functions when a sale becomes paid, and may go negative. Voiding a paid manual sale restocks it. A paid QR sale can't be voided.
- **Never fabricate a payment or a live price.** Mock prices only in tests or clearly labelled dev fixtures. Fixture QR sales never turn paid.
- The client never sets a status, a price, an amount or a wallet. A client-submitted signature is only a hint.
- Details: `.claude/skills/solana-payments`.

### Out of scope (don't build, don't add deps for)
Swaps other than the curated swap-to-USDC payment (no trading, no swaps of the merchant's funds), tokens or chains outside the two registries, custom on-chain programs, a proprietary token, fiat off-ramp or bank payouts, lending, custody of any funds, refunds on-chain, tax filing or e-invoicing, more than one tax rate per store, product variants beyond options (up to two option groups with extra prices; stock stays per product, decisions.md 2026-12-15), multi-location inventory, native apps, PWA installation, push notifications, Nhost Auth/Storage/Functions, invoicing, lucky packets (removed), trading or market-chart UI.

## Cloudflare Workers runtime
- No Node `fs` or `child_process`, and no long-lived in-memory state. `nodejs_compat` is on, but prefer Web APIs (`fetch`, `crypto.subtle`, `crypto.getRandomValues`).
- Use `@solana/kit`, not `@solana/web3.js` v1 or `@solana/pay`. Use `jose` for JWTs, not `@privy-io/server-auth`.
- Caching: the KV binding `CACHE` holds durable, rarely-written data (the last-known-good currency list). Use a per-isolate memo for short-lived data. The Cache API is a no-op on `*.workers.dev`. Add bindings to `wrangler.jsonc`, then run `cf-typegen`.
- Outbound `fetch` from Workers sends no User-Agent. Set a generic one (some providers, CoinGecko included, reject requests without it).
- Background work goes in `scheduled()` → `jobs/`, or `ctx.waitUntil` (a sale sync right after checkout). Don't rely on anyone's browser staying open.

## Docs first
Integrations change fast. Before writing or changing integration code, check the current official docs and log any surprises in `docs/decisions.md`:
- CoinGecko: the user-level `coingecko` skill or the `coingecko-docs` MCP. Demo vs Pro keys use different base URLs and headers (`COINGECKO_API_TIER`).
- Solana: the `solana-mcp` tools (`Solana_Documentation_Search`, `get_documentation`). Solana Pay: the transfer-request spec (URL format, `reference`, `spl-token`).
- Privy: https://docs.privy.io/ (Solana embedded wallets, React SDK v3, JWKS and token claims).
- Nhost/Hasura: https://docs.nhost.io/ (CLI migrations, metadata, tracked functions).

Use **Devnet only**. UI labels say "Solana" (decisions.md, 2026-12-10). Name Devnet only where a wallet must be switched to it (faucet hints, the QR note) and on the landing page. Never claim an integration works if it hasn't been exercised for real.

## Conventions
- TypeScript strict with `noUncheckedIndexedAccess`. No `any`. Use `unknown` and narrow it.
- Validation: one zod schema in `src/shared/schemas`, used by both the web form and the route (`lib/validate.ts`).
- Naming: API JSON is camelCase. DB tables and columns are snake_case, mapped only in `adapters/nhost`. Files are kebab-case `.ts`, React components are `PascalCase.tsx`, and hooks are `useThing.ts`.
- Tests sit next to the code as `*.test.ts` and run in workerd. Pure `shared/` logic needs unit tests (money math and token conversions especially). Routes get integration tests via `exports.default.fetch`. Mock outbound `fetch`; never hit real providers in tests.
- UI: tablet-first, in landscape and portrait. A fixed left rail (`AppSidebar`; a drawer below 768 px) and big tappable cards: the till is a product-tile grid beside a full-height cart. Touch targets ≥ 44 px (rail and till tiles 64 px or more), every data view has loading, empty and error/retry states, and everything is keyboard accessible. Always show the **actual asset amount (USDC, SOL or MYRC) and the network** next to any fiat value, and mark fiat values as indicative (≈). Never imply the app holds fiat balances or the merchant's funds.
- **No filler copy and no card inside a card** (user rule). Labels are as short as they can be and still be clear. Sections inside a card or a modal are split by hairlines or spacing, never by another card.
- Motion animates colour and ink only. Shapes stay still: no bobbing or heaving (user feedback). The one exception is the landing hero backdrop's idling shoppers (user request, decisions.md 2026-12-15).
- UI kit: shadcn/ui on Radix, restyled to our tokens (see `src/web/components/ui/README.md`). Pages use the PascalCase wrappers in `components/ui`; merge classes with `cn` from `@web/lib/utils`. No lucide: icons come from `icons.tsx`.
- Reuse the commerce building blocks (`features/commerce/format.ts` and `queries.ts`, `SaleStatusBadge`, `TableCard`, `StatCard`) across pages.
- Keep dependencies lean. Ask before adding anything heavy or anything that duplicates an existing dep.
- GSAP and three.js are for the signed-out landing only (`features/landing`). They load in its lazy chunks and must never reach the entry or signed-in chunks.

## Working order
The merchant ERP is built (decisions.md, 2026-12-14). Migration `1765010000000_merchant_commerce` is applied to hosted Nhost (2026-12-15, apply-once). What's left in PLAN §7: fund the test-MYRC authority and create the Devnet mint, then run the Devnet end-to-end checklist and record the results in `docs/decisions.md`. **Prioritise a working add product → sell → QR paid → Overview → export demo.**

## Scootch notes: the "sc" shortcut
Scootch (dev-only inspector, rendered in `src/web/main.tsx`) saves the user's UI notes to `.notes/notes.json` (gitignored) through `scootchNotes()` in `vite.config.ts`, which serves `/api/notes` in `vite dev` only.

**When the user says "sc":** read `.notes/notes.json`, act on every note with `"status": "open"` (each one has the page, the element and, where relevant, the `breakpoint`/`width` it was written at, so fix it for that size), then mark each one resolved by setting `"status": "resolved"` and a one-line `"reply"` saying what was done. Leave the other fields as they are. If a note can't be done or needs a decision, leave it open and put the question in `"reply"`. All the rules in this file still apply to the fixes, and so does the usual `check`/`typecheck`/`test`/`build` run before reporting.

## Project skills (`.claude/skills/`)
- `money-math`: base units per asset, fiat minor units, fiat → asset rounding, at-par stablecoins and peg bands, valuation at settlement, required tests.
- `solana-payments`: Solana Pay transfer requests, references, verification, settlement, the cron, the Devnet test MYRC.
- `nhost-schema-change`: migrations, Hasura metadata, permissions, the transactional sale functions.
- `add-api-route`: adding a Hono route with validation, auth, owner scoping, errors and tests.
- User-level `coingecko` skill: CoinGecko endpoints, keys, rate limits.
