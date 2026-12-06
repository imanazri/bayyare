---
name: nhost-schema-change
description: Workflow for changing the Nhost Postgres schema and Hasura metadata — writing SQL migrations, tracking tables/relationships, locking down permissions, the atomic settlement function, applying to local and hosted, and updating typed operations in the server-only GraphQL adapter. Use whenever adding/altering tables, columns, constraints, indexes, SQL functions, or Hasura metadata, or when touching src/worker/adapters/nhost.
---

# Nhost schema change

Read PLAN §8 and §11 first, and check docs.nhost.io for current CLI commands.

## Current setup (done in Phase 0)
- `nhost/` is initialised and linked to the hosted project (ap-southeast-1). `.nhost/` and `.secrets` are gitignored.
- **No Docker on the dev machine**, so `nhost up`, `nhost init --remote` (migration/metadata dump) and local Hasura don't work. Instead:
  1. Write `nhost/migrations/default/<epoch-ms>_<name>/up.sql` + `down.sql`. Make `up.sql` **idempotent** (`if not exists`, `create or replace`, `drop trigger if exists`) because it's applied by hand now and may be re-applied by a Git-integration deploy later.
  2. Apply it to hosted with the Hasura API: `POST https://<sub>.hasura.<region>.nhost.run/v2/query` `{type:"run_sql", args:{source:"default", sql}}`, header `x-hasura-admin-secret`.
  3. Track tables via `/v1/metadata` `pg_track_table` with `configuration.custom_name` (e.g. `app_users`, otherwise Hasura names it `app_app_users`). Then `get_inconsistent_metadata`.
  4. Run `bun run nhost:metadata` to mirror the hosted metadata into `nhost/metadata/` and commit it.
  5. Verify: admin can query, anonymous and `x-hasura-role: user` get `field ... not found`.
- Load secrets with `set -a; source .dev.vars; set +a`, and never echo them.
- Hasura `stringifyNumericTypes = true` (in `nhost/nhost.toml`) keeps `numeric` as strings. Changing it means `nhost config apply --subdomain <sub> --yes`, which restarts Hasura.
- Invariants that must hold even under races belong in the DB (constraints/triggers). Example: the triggers in `1765008200000_lock_issued_invoice_items` that freeze issued invoices.

## Rules
- Put business tables in a dedicated schema (e.g. `app`), or at least use clearly named tables in `public`. **Never modify** Nhost's `auth.*` or `storage.*` schemas, and never reference `auth.users`. `user_id` → `app.app_users.id`.
- Always write **up and down** SQL. Keep migrations small, with one concern each. Never edit a migration that's already applied, so add a new one.
- Types: money is `numeric` (fiat) and `numeric(20,0)` (USDC base units). Ids are `uuid default gen_random_uuid()`. Timestamps are `timestamptz default now()`.
- Constraints carry the invariants: FKs with `on delete restrict` for financial rows; `unique (privy_user_id)`, `unique (public_token)`, `unique (reference)`, `unique (signature)`; `check (total >= 0)`, `check (direction in (...))`; an index on every `user_id` and FK.
- Owner-scoped child rows (`invoice_items`, `quotes`, `payments`) reference their parent invoice, and services scope them through it.

## Hasura metadata
- Track every new table and relationship.
- **Permissions: none** for the `public`/anonymous and `user` roles on every business table. Only the server (admin secret) talks to Hasura. Verify it with an unauthenticated GraphQL request, which must fail or return nothing (a PLAN §13 gate).
- Track the settlement function as a **mutation** with no role permissions, so only admin can call it.

## Settlement function (one transaction)
`app.settle_payment(...)` returns the resulting invoice and payment status:
1. `select ... from app.invoices where id = $1 for update` locks the invoice.
2. `insert into app.payments (...) on conflict (signature) do nothing returning id`. If nothing was inserted, return the existing state (idempotent).
3. Update `app.quotes.status` and `app.invoices.status` (`paid` or `review`) based on the amount and timing passed in.
4. Store `reporting_currency`, `reporting_price`, `reporting_value` and `valuation_timestamp` on the payment.
Do all of it inside the function. Never split this across separate GraphQL mutations. Hasura needs a table for the function's return type, so check the current docs for tracking volatile functions.

## Apply
- Local: `nhost up` applies pending migrations and metadata. Otherwise use the CLI's migrate/metadata apply commands per the current docs.
- Hosted: deploy through Nhost's Git integration or the CLI. Apply the same migrations and metadata, in the same order, to every environment.
- Afterwards, reload the metadata and check for inconsistencies.

## Adapter update (`src/worker/adapters/nhost/`)
- Add typed operations as functions that take explicit params, **including `userId` where the data is owner-scoped**, and that use GraphQL variables only.
- Map snake_case rows to camelCase DTOs here. Keep `numeric` values as strings.
- Turn GraphQL errors into `AppError` without leaking Hasura messages to clients.
- Add or adjust tests with mocked `fetch`, and add a cross-user access test at the service level (PLAN §13 Phase 1 gate).
