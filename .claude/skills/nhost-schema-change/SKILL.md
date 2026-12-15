---
name: nhost-schema-change
description: Workflow for changing the Nhost Postgres schema and Hasura metadata — writing SQL migrations, tracking tables/relationships/functions, keeping every role but admin locked out, owner scoping in the Worker, the transactional sale functions (record_sale, open_sale, replace_payment_request, settle_sale_payment, expire_payment_requests, void_sale), the freeze triggers, applying to the hosted database (the only one) behind a backup and the user's go-ahead, and updating typed operations in the server-only GraphQL adapter. Use whenever adding/altering tables, columns, constraints, indexes, SQL functions, or Hasura metadata, or when touching src/worker/adapters/nhost.
---

# Nhost schema change

Read `docs/PLAN.md` §4 (data model) first, and check docs.nhost.io for current CLI commands.

## Current setup
- **Project:** `nhost/` is initialised and linked to the hosted project (ap-southeast-1). `.nhost/` and `.secrets` are gitignored.
- **Hosted only.** There is no local database and no Docker on the dev machine, so `nhost up`, `nhost init --remote` and local Hasura don't work. Every apply hits the hosted database. Instead:
  1. Write `nhost/migrations/default/<epoch-ms>_<name>/up.sql` + `down.sql`. Make `up.sql` idempotent where it can be (`if not exists`, `create or replace`, `drop trigger if exists`).
  2. Apply it with the Hasura API: `POST https://<sub>.hasura.<region>.nhost.run/v2/query` with `{type:"run_sql", args:{source:"default", sql}}` and the header `x-hasura-admin-secret`.
  3. Track the tables with `/v1/metadata` `pg_track_table`, with `configuration.custom_name` (e.g. `sales`; otherwise Hasura names it `app_sales`), and the relationships. Track the functions with `pg_track_function`, `configuration.exposed_as: mutation`. Then run `get_inconsistent_metadata`.
  4. Run `bun run nhost:metadata` to mirror the hosted metadata into `nhost/metadata/`, and commit it.
  5. Verify: admin can query, while anonymous and `x-hasura-role: user` get `field ... not found`.
- **Function gotchas** (hit applying `1765040000000_store_tax`):
  - A `drop function` + `create function` in `run_sql` (needed to change a function's arguments) **silently untracks it**, while `get_inconsistent_metadata` still reports nothing. After such an apply, re-track it with `pg_track_function` and the same `configuration`, then check that the mutation exists with an admin query.
  - There's no local Postgres, so nothing tests the SQL before hosted. `run_sql` runs as one transaction and rolls back on error, so a failed apply leaves no trace. A common error: PL/pgSQL ends an `IF` condition at the first `THEN`, so a `CASE … THEN …` inside it must be parenthesised.
- **Export gotcha:** `nhost:metadata` **deletes** `nhost/metadata/` and rewrites it from hosted, so run it only after hosted has the change and its tracking.
- **Secrets:** load them with `set -a; source .dev.vars; set +a`, and never echo them.
- **Numerics:** Hasura `stringifyNumericTypes = true` (in `nhost/nhost.toml`) keeps `numeric` as strings. Changing it means `nhost config apply --subdomain <sub> --yes`, which restarts Hasura.

## Status of the hosted database
Migration `1765010000000_merchant_commerce` was **applied to hosted on 2026-12-15** (decisions.md), with the user's go-ahead after a backup to `.context/backups/`. The invoicing tables are gone. `app_users` (both rows) was kept, and the merchant tables and the six sale functions are tracked with no role permissions. `nhost/metadata/` is the export from hosted.

`1765020000000_product_images` (additive: `products.image_data`, `image_updated_at`) was applied on 2026-12-15 too, followed by `1765030000000_swap_payments`, then `1765040000000_store_tax` (store tax columns on `app_users` and `sales`, `p_tax` on `record_sale` / `open_sale`) and `1765050000000_store_profile` (`app_users.store_icon`, `accept_swap_tokens`), each with a backup in `.context/backups/`. `1765060000000_product_options` (`products.options` jsonb, additive) was applied the same day, with a backup.

**Never re-run the merchant migration.** Its first section drops `app.payments`, which is also the name of the merchant payments table. Further schema changes go in a new migration.

## Rules
- **Schemas:** business tables live in the `app` schema. **Never modify** Nhost's `auth.*` or `storage.*` schemas, and never reference `auth.users`. Owners are `owner_user_id` → `app.app_users.id`.
- **Migrations:** always write **up and down** SQL. Keep each migration to one concern. Never edit a migration that's already applied; add a new one.
- **Types:**
  - fiat money: `numeric(20,3)`; asset amounts: `numeric(20,0)` base units; prices: `numeric`;
  - ids: `uuid default gen_random_uuid()`;
  - timestamps: `timestamptz default now()`.
- **Constraints carry the invariants:**
  - FKs use `on delete restrict`, except `sale_items.product_id` (`set null`). Products are archived, never deleted.
  - Unique: `(owner_user_id, seq)` on sales, `(owner_user_id, sku)` on products, `payment_requests.reference`, `payments.signature`.
  - Checks: `asset in ('USDC','SOL','MYRC')`, `(asset = 'SOL') = (mint is null)`, base58 patterns for mints, references and wallets, status and channel enums, and "a manual sale is only `paid` or `void`".
  - Indexes for the owner-scoped reads (owner + date) and for each FK the Worker joins on.
- **Owner scoping:** the Worker uses the admin secret, which bypasses permissions, so every query filters by `owner_user_id` from the session. Child rows (items, requests, payments) are reached through their sale's owner. `payments` also carries `owner_user_id` for exports.

## Freeze triggers
Anything that must hold under races belongs in the DB:
- `sales_freeze`: after insert only `status`, `review_reason`, `paid_at`, `voided_at` and `updated_at` may change.
- `sale_items_immutable`: no update or delete.
- `payment_requests_freeze`: only `status` changes, and a paid request stays paid.
- `payments_immutable`: no update or delete. The settlement value is written once, at insert.

## Hasura metadata
- Track every new table and relationship (`sales` → `items`, `requests`, `payments`, `owner`).
- **Permissions: none** for the anonymous and `user` roles on every business table. Only the Worker (admin secret) talks to Hasura. Verify with an unauthenticated GraphQL request, which must fail.
- Track every transactional function as a **mutation** (`exposed_as: mutation`) with no role permissions. Hasura needs a table as the return type, so they return `setof app.<table>`.
- Pass lists and nested writes as **`jsonb`** (cart lines, the payment request). Hasura array arguments are awkward to send.

## Transactional functions (one transaction each)
Each function locks what it changes, re-checks state, and writes everything in the same transaction. When the sale isn't the owner's or the state moved, it **returns no rows**, and the Worker answers 404 or 409.

| Function | Lock | Does |
|---|---|---|
| `record_sale` | the merchant's `app_users` row (via `next_sale_seq`) | inserts a manual sale as `paid`, its lines (`insert_sale_lines` re-checks product ownership and the total), and takes stock |
| `open_sale` | the merchant's `app_users` row | inserts a QR sale (`awaiting_payment`), its lines and its first payment request |
| `replace_payment_request` | the sale, `for update`, scoped by owner | supersedes the active request, reopens an expired sale, inserts a new request |
| `settle_sale_payment` | the sale, `for update` | inserts the payment (`on conflict (signature) do nothing`), then pays, flags or leaves the sale; takes stock when it becomes paid |
| `expire_payment_requests` | row locks from its `update`s | expires past-due active requests, then QR sales with no active request |
| `void_sale` | the sale, `for update`, scoped by owner | voids an unpaid QR sale (expiring its active request) or a paid manual sale (restocking it); a paid QR sale can't be voided |

Helpers (not tracked): `insert_sale_lines`, `take_stock(sale, sign)` (tracked products only; stock may go negative), `next_sale_seq`.

Never split one of these steps across separate GraphQL mutations.

## Adapter update (`src/worker/adapters/nhost/`)
- Add typed operations as functions that take explicit params, **including the owner id where the data is owner-scoped**, and that use GraphQL variables only. Never put a nullable variable in a `where`: a null `_eq` matches everything.
- Map snake_case rows to camelCase types here. Keep `numeric` values as strings until the service parses them into `bigint` or `Decimal`.
- Call adapters through `withDb` (`services/db.ts`). The caller can pass `onCodes` to map known constraint codes to an `AppError` (a unique violation → 409, for example). Every other failure becomes a 503 `database_unavailable`, and only Hasura error codes are logged, never their messages.
- Add or adjust tests with the harness (`src/worker/test/harness.ts`, mocked `fetch`), including a cross-user access test that expects a 404.
