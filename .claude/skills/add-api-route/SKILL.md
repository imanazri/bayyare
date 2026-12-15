---
name: add-api-route
description: Step-by-step pattern for adding or changing a Hono API route in the Cloudflare Worker — zod validation from src/shared/schemas via validate(), requireAuth, the owner taken from the session, route → service → adapter layering, the AppError shape, mounting in app.ts, and a colocated workerd integration test through exports.default.fetch with the harness in src/worker/test. Use whenever creating or editing files in src/worker/routes (products, sales, analytics, exports, profile, me, prices) or exposing new backend functionality to the SPA.
---

# Add an API route

Layering is route → service → adapter. The route only handles HTTP concerns. Routes never call adapters directly, and adapters contain no business rules.

## 1. Schema (`src/shared/schemas/<area>.ts`)
```ts
import { z } from "zod";
import { PayAsset } from "../domain";

/** POST /api/sales/:id/request — switch the open QR sale to another asset (a fresh quote). */
export const switchAssetInput = z.object({ asset: z.enum(PayAsset) });
```
- One schema, used by both the web form and the route.
- Money fields are **strings** with a decimal regex (`decimalString` in `schemas/common.ts`), never `z.number()`. Quantities and stock counts are integers.
- Never accept an owner id, a wallet, a status, a price for a catalogue product, an asset amount or a payment signature. Unknown keys are stripped, and the server derives these itself. A cart line sends `productId + qty`; only a custom line carries its own name and price.

## 2. Service (`src/worker/services/<area>.ts`)
```ts
export async function voidSale(deps: SaleDeps, user: AuthedUser, saleId: string): Promise<SaleDto> {
  const sale = await loadOwnSale(deps.db, user, saleId); // 404 when it isn't the caller's
  const ok = await withDb(() => voidSaleRow(deps.db, user.userId, saleId));
  if (!ok) throw new AppError(409, "cannot_void", "This sale can't be voided");
  return getSaleDto(deps, user, saleId);
}
```
- Services take their dependencies (`SaleDeps`, `ProductDeps`, `MarketDeps`, …) and the `AuthedUser` from the session. Every owner-scoped query passes `user.userId`.
- The merchant's wallet is `user.walletAddress` (the copy synced from Privy), never from the request.
- Throw `AppError(status, code, message)` for expected failures. The response shape is `{ error: { code, message } }`. Use `not_found` rather than `forbidden` for other merchants' records, so ids can't be enumerated.
- Wrap adapter calls in `withDb` (`services/db.ts`), so database failures become a safe 503.
- A state change is one transactional Postgres function (see the `nhost-schema-change` skill), never several mutations.

## 3. Route (`src/worker/routes/<area>.ts`)
```ts
import { switchAssetInput } from "@shared/schemas/sale";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { switchAsset, voidSale } from "../services/sales";

const idParam = z.object({ id: z.uuid("Sale not found") });

export const sales = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/:id/request", validate("param", idParam), validate("json", switchAssetInput), async (c) =>
    c.json(
      await switchAsset(deps(c), c.var.user, c.req.valid("param").id, c.req.valid("json").asset),
    ),
  )
  .post("/:id/void", validate("param", idParam), async (c) =>
    c.json(await voidSale(deps(c), c.var.user, c.req.valid("param").id)),
  );
```
- **Deps:** build them per request from `c.env` and `c.var.db` (set by `requireAuth`), e.g. `marketDepsFromEnv(c.env)`, `payConfigFromEnv(c.env)`, `createRpc(c.env.SOLANA_RPC_URL)`. See `deps()` in `routes/sales.ts`.
- **Validation:** use `validate()` from `lib/validate.ts`, not a bare `zValidator`. It answers failures in the standard shape: 400 `{ error: { code: "invalid_request", message } }`.
- **Auth:** every route except `/health`, `/currencies` and `/prices/*` uses `requireAuth`, which verifies the Privy token and maps it to `app_users.id`.
- **Polling or live data:** set `cache-control: no-store` (see `GET /sales/:id` and `POST /sales/:id/sync`).
- **Files:** CSV routes return `text/csv` with a `content-disposition` filename (see `routes/exports.ts`).
- **Public routes:** add one only if the product needs it. `rateLimit("<bucket>")` in `middleware/rate-limit.ts` (the `PUBLIC_RATE_LIMITER` binding) is the tool for it. Return a minimal DTO.

## 4. Mount (`src/worker/app.ts`)
`app.route("/sales", sales);`. Public routers are mounted first, then the private ones. Keep the paths in line with `docs/PLAN.md` §5 unless `docs/decisions.md` says otherwise, and update that table when you add one.

## 5. Client (`src/web`)
Call it through `api<T>(path, init, getAccessToken)` from `@web/lib/api`, wrapped in a TanStack Query hook (e.g. `features/commerce/queries.ts`). Reuse the same zod schema for the form. Add the endpoint to the dev fixtures (`src/web/dev/fixtures.ts`), so `?data=` modes keep working.

## 6. Test (`src/worker/routes/<area>.test.ts`)
```ts
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createHarness } from "../test/harness";
import { SALE_ID } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = async (path: string, method = "GET", body?: unknown) =>
  exports.default.fetch(`https://x/api/sales${path}`, {
    method,
    headers: { authorization: `Bearer ${await h.token()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

it("rejects unauthenticated requests", async () => {
  expect((await exports.default.fetch("https://x/api/sales")).status).toBe(401);
});

it("404s another merchant's sale", async () => {
  h.hasura({ GetSale: () => ({ sales: [] }) });
  expect((await call(`/${SALE_ID}/void`, "POST")).status).toBe(404);
});
```
The harness (`src/worker/test/harness.ts`) mocks Privy (`h.token(sub)`, `h.privyWallet(did, wallet)`, `h.userId(did)`), Hasura (`h.hasura({ OpName: handler })`, `h.calls`), CoinGecko (`h.market`) and the Solana RPC (`h.rpc(handler)`, `h.rpcCalls`). Row builders and fixed ids (`productRow`, `saleRow`, `requestRow`, `MERCHANT_WALLET`, `USDC_MINT`, `MYRC_MINT`) are in `test/rows.ts`. Any other outbound `fetch` fails the test.

Cover:
- 401 without a token, and 400 on invalid input;
- the happy path, asserting the GraphQL variables (the owner id comes from the session);
- a client-sent price, status or wallet being ignored or rejected;
- **cross-merchant access** returning 404.

## Checklist
- [ ] The schema lives in shared, and money values are strings
- [ ] `requireAuth` is applied (or the route is deliberately public and rate-limited)
- [ ] The owner comes from `c.var.user`, and the wallet from the session user, never from the body or query
- [ ] Errors use `AppError`, and nothing internal leaks (no GraphQL errors, RPC URLs or tokens)
- [ ] The route is mounted in `app.ts` and listed in PLAN §5
- [ ] Tests pass: `bun run test`, plus `check`, `typecheck` and `build`
