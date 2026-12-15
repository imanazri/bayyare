-- Business data lives in the `app` schema. Never touch auth.* / storage.* (Nhost-managed).
-- Idempotent so it is safe if a Git-integration deploy re-applies it after a manual apply.
create schema if not exists app;

create or replace function app.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- One row per Privy user. Identity is the Privy DID (verified server-side); the wallet address
-- is copied from Privy's server API, never from the client.
create table if not exists app.app_users (
  id                 uuid primary key default gen_random_uuid(),
  privy_user_id      text not null unique check (privy_user_id like 'did:privy:%'),
  wallet_address     text unique check (wallet_address is null or wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  email              text,
  business_name      text check (business_name is null or char_length(business_name) between 1 and 200),
  billing_details    jsonb not null default '{}'::jsonb,
  reporting_currency text not null default 'usd' check (reporting_currency ~ '^[a-z]{3}$'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

drop trigger if exists app_users_set_updated_at on app.app_users;
create trigger app_users_set_updated_at
  before update on app.app_users
  for each row execute function app.set_updated_at();
