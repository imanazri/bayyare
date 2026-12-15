-- Address-change reconfirmation for contact wallets (docs/decisions.md).
-- wallet_confirmed_at is when the owner last confirmed this wallet address belongs to the contact.
-- A changed address loses its confirmation unless the same update explicitly confirms it again.
-- Issuing a bill to an unconfirmed supplier wallet is refused in the Worker.
-- Idempotent: applied via the Hasura API; a Git-integration deploy may re-apply it.

alter table app.contacts add column if not exists wallet_confirmed_at timestamptz;

-- Backfill: wallets saved before this migration were entered by their owners; treat as confirmed.
update app.contacts
   set wallet_confirmed_at = coalesce(updated_at, now())
 where wallet_address is not null
   and wallet_confirmed_at is null;

create or replace function app.contacts_wallet_confirmation() returns trigger
language plpgsql as $$
begin
  if new.wallet_address is null then
    new.wallet_confirmed_at := null;
  elsif tg_op = 'INSERT' then
    -- Entering the address yourself counts as the first confirmation.
    new.wallet_confirmed_at := coalesce(new.wallet_confirmed_at, now());
  elsif new.wallet_address is distinct from old.wallet_address
        and new.wallet_confirmed_at is not distinct from old.wallet_confirmed_at then
    new.wallet_confirmed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists contacts_wallet_confirmation on app.contacts;
create trigger contacts_wallet_confirmation before insert or update on app.contacts
  for each row execute function app.contacts_wallet_confirmation();
