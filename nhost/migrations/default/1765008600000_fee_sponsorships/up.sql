-- Transaction fee allowance ledger (docs/decisions.md, 2026-12-07 "Transaction fee allowance").
-- One row per sponsored transaction the platform co-signed and broadcast: the SOL it spent, its
-- USD value at the time, how much of the user's free allowance covered it, and the USDC the payer
-- reimbursed on top for the rest. Allowance used = sum(covered_usd) per user. Postgres rather
-- than KV so the total is exact and every cent traces back to a transaction.
-- Keyed by Privy DID: payers of receivables may not have a business profile (app_users row).
-- Server-only (admin secret). No Hasura permissions for any role.
-- Idempotent: applied via the Hasura API; a Git-integration deploy may re-apply it.

create table if not exists app.fee_sponsorships (
  id                 uuid primary key default gen_random_uuid(),
  privy_user_id      text not null,
  quote_id           uuid references app.quotes(id) on delete set null,
  signature          text not null unique,
  lamports           numeric(20, 0) not null check (lamports >= 0),
  creates_account    boolean not null default false,
  sol_usd_price      numeric not null check (sol_usd_price > 0),
  price_timestamp    timestamptz not null,
  cost_usd           numeric not null check (cost_usd >= 0),
  covered_usd        numeric not null check (covered_usd >= 0 and covered_usd <= cost_usd),
  charged_base_units numeric(20, 0) not null default 0 check (charged_base_units >= 0),
  created_at         timestamptz not null default now()
);

create index if not exists fee_sponsorships_privy_user_id_idx
  on app.fee_sponsorships (privy_user_id);
create index if not exists fee_sponsorships_quote_id_idx
  on app.fee_sponsorships (quote_id);

-- Ledger rows are facts about money already spent: append-only.
create or replace function app.fee_sponsorships_freeze() returns trigger
language plpgsql as $$
begin
  -- The only allowed change is the FK's own "on delete set null" when a quote is deleted.
  if new.quote_id is not null
    or (to_jsonb(new) - 'quote_id') is distinct from (to_jsonb(old) - 'quote_id') then
    raise exception 'fee sponsorship records are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists fee_sponsorships_freeze on app.fee_sponsorships;
create trigger fee_sponsorships_freeze
  before update on app.fee_sponsorships
  for each row
  execute function app.fee_sponsorships_freeze();
