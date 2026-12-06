---
name: add-api-route
description: Step-by-step pattern for adding or changing a Hono API route in the Cloudflare Worker — zod validation from src/shared/schemas, requireAuth, owner-scoped service calls, the standard error shape, rate limiting for public routes, mounting in app.ts and a colocated workerd test. Use whenever creating or editing files in src/worker/routes or exposing new backend functionality to the SPA.
---

# Add an API route

Layering is route → service → adapter. The route only handles HTTP concerns.

## 1. Schema (`src/shared/schemas/<area>.ts`)
```ts
import { z } from "zod";
export const createContactInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().optional(),
  roles: z.enum(["customer", "supplier", "both"]),
  preferredCurrency: z.string().length(3).toLowerCase().optional(),
});
export type CreateContactInput = z.infer<typeof createContactInput>;
```
- Money fields are **strings** with a decimal regex, never `z.number()`.
- Never accept `userId`, `status: "paid"`, totals, or anything else the server must derive.

## 2. Service (`src/worker/services/<area>.ts`)
```ts
export async function createContact(env: Env, userId: string, input: CreateContactInput) { ... }
```
- The first business argument is always `userId`, taken from the session.
- Throw `AppError(status, code, message)` for expected failures (`not_found` rather than `forbidden` for other users' records, so ids can't be enumerated).

## 3. Route (`src/worker/routes/<area>.ts`)
```ts
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createContactInput } from "@shared/schemas/contact";
import type { AppEnv } from "../env";
import { requireAuth } from "../middleware/auth";
import { createContact } from "../services/contact";

export const contacts = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/", zValidator("json", createContactInput), async (c) => {
    const contact = await createContact(c.env, c.get("user").userId, c.req.valid("json"));
    return c.json(contact, 201);
  });
```
- Validation failures must come back in the standard shape. Pass a `hook` to `zValidator`, or use a shared helper, that returns `{ error: { code: "invalid_request", message } }` with status 400.
- **Public routes** (`/public/*`, public quote and verify) skip `requireAuth`, apply the rate-limit middleware, look records up only by opaque token, and return a minimal DTO with no internal ids, owner info beyond business display name, or contact records.

## 4. Mount (`src/worker/app.ts`)
`app.route("/contacts", contacts);`. Keep the paths matching PLAN §12 unless `docs/decisions.md` says otherwise.

## 5. Client (`src/web`)
Call it through `api<T>(path, init, getAccessToken)` from `@web/lib/api`, wrapped in a TanStack Query hook inside the feature folder. Reuse the same zod schema for the form.

## 6. Test (`src/worker/routes/<area>.test.ts`)
```ts
import { exports } from "cloudflare:workers";
import { expect, it, vi } from "vitest";
it("rejects unauthenticated requests", async () => {
  const res = await exports.default.fetch("https://x/api/contacts");
  expect(res.status).toBe(401);
});
```
Cover: 401 without a token, 400 on invalid input, the happy path (mock the Nhost and Privy `fetch`), and **cross-user access** returning 404. For public routes, cover token-not-found and minimal-field output.

## Checklist
- [ ] The schema lives in shared, and money values are strings
- [ ] `requireAuth` is applied (or the route is deliberately public and rate-limited)
- [ ] The owner comes from `c.get("user")` and never from the body or query
- [ ] Errors use `AppError` and nothing internal leaks
- [ ] The route is mounted in `app.ts`
- [ ] Tests pass: `bun run test`, plus `check`, `typecheck` and `build`
