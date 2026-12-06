-- Phase 2: immutable quotes, recorded payments and the single atomic settlement function.

create table if not exists app.quotes (
  id                      uuid primary key default gen_random_uuid(),
  invoice_id              uuid not null references app.invoices (id) on delete restrict,
  reference               text not null unique check (reference ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  recipient               text not null check (recipient ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  recipient_ata           text not null check (recipient_ata ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  mint                    text not null,
  network                 text not null,
  token_amount_base_units numeric(20, 0) not null check (token_amount_base_units > 0),
  invoice_currency        text not null check (invoice_currency ~ '^[a-z]{3}$'),
  invoice_total           numeric not null check (invoice_total > 0),
  reference_price         numeric not null check (reference_price > 0),
  usd_price               numeric not null check (usd_price > 0),
  source_timestamp        timestamptz not null,
  status                  text not null default 'active'
                          check (status in ('active', 'expired', 'paid', 'superseded')),
  created_at              timestamptz not null default now(),
  expires_at              timestamptz not null check (expires_at > created_at)
);
create index if not exists quotes_invoice_id_idx on app.quotes (invoice_id, created_at desc);
create index if not exists quotes_open_idx on app.quotes (created_at desc) where status in ('active', 'superseded');

-- Quotes are immutable: only `status` may change.
create or replace function app.quotes_immutable() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'quotes are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists quotes_immutable on app.quotes;
create trigger quotes_immutable before update on app.quotes
  for each row execute function app.quotes_immutable();

create table if not exists app.payments (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references app.app_users (id) on delete restrict,
  invoice_id              uuid references app.invoices (id) on delete restrict,
  quote_id                uuid references app.quotes (id) on delete restrict,
  type                    text not null check (type in ('INVOICE_RECEIPT', 'BILL_PAYMENT', 'EXTERNAL_TRANSFER')),
  signature               text not null unique,
  sender                  text not null,
  recipient               text not null,
  mint                    text not null,
  token_amount_base_units numeric(20, 0) not null check (token_amount_base_units > 0),
  expected_base_units     numeric(20, 0),
  network                 text not null,
  status                  text not null check (status in ('pending', 'finalized', 'failed', 'review')),
  review_reason           text,
  settlement_time         timestamptz not null,
  reporting_currency      text check (reporting_currency is null or reporting_currency ~ '^[a-z]{3}$'),
  reporting_price         numeric check (reporting_price is null or reporting_price > 0),
  reporting_value         numeric check (reporting_value is null or reporting_value >= 0),
  valuation_timestamp     timestamptz,
  created_at              timestamptz not null default now(),
  check ((type = 'EXTERNAL_TRANSFER') = (invoice_id is null)),
  check (status <> 'review' or review_reason is not null)
);
create index if not exists payments_user_idx on app.payments (user_id, settlement_time desc);
create index if not exists payments_invoice_idx on app.payments (invoice_id);
create index if not exists payments_quote_idx on app.payments (quote_id);

-- Historical valuations are never overwritten (a null may be filled once).
create or replace function app.payments_freeze() returns trigger
language plpgsql as $$
begin
  if new.signature is distinct from old.signature
    or new.token_amount_base_units is distinct from old.token_amount_base_units
    or new.user_id is distinct from old.user_id
    or new.invoice_id is distinct from old.invoice_id
    or (old.reporting_value is not null and (
         new.reporting_value is distinct from old.reporting_value
      or new.reporting_price is distinct from old.reporting_price
      or new.reporting_currency is distinct from old.reporting_currency
      or new.valuation_timestamp is distinct from old.valuation_timestamp)) then
    raise exception 'recorded payments and their valuations are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists payments_freeze on app.payments;
create trigger payments_freeze before update on app.payments
  for each row execute function app.payments_freeze();

-- Atomic settlement (the ONLY way an invoice becomes paid). The Worker passes facts it verified
-- on-chain at `finalized`; this function decides the outcome in one transaction:
--   lock invoice → idempotent insert by signature → update quote + invoice status.
-- verdict: 'verified' (exact amount) | 'underpaid' | 'overpaid'. Anything off → payment 'review'.
create or replace function app.settle_payment(
  p_quote_id uuid,
  p_signature text,
  p_sender text,
  p_received_base_units numeric,
  p_block_time timestamptz,
  p_verdict text,
  p_reporting_currency text,
  p_reporting_price numeric,
  p_reporting_value numeric,
  p_valuation_timestamp timestamptz
) returns setof app.payments
language plpgsql volatile as $$
declare
  q   app.quotes;
  inv app.invoices;
  pay app.payments;
  reason text;
begin
  if p_verdict not in ('verified', 'underpaid', 'overpaid') then
    raise exception 'invalid verdict %', p_verdict using errcode = 'check_violation';
  end if;

  select * into q from app.quotes where id = p_quote_id;
  if not found then raise exception 'quote not found' using errcode = 'no_data_found'; end if;

  select * into inv from app.invoices where id = q.invoice_id for update;

  -- Idempotent: the same signature settles once.
  select * into pay from app.payments where signature = p_signature;
  if found then return next pay; return; end if;

  if p_verdict <> 'verified' then
    reason := p_verdict;
  elsif inv.status = 'paid' then
    reason := 'invoice_already_paid';
  elsif inv.status not in ('open', 'pending') then
    reason := 'invoice_' || inv.status;
  elsif p_block_time > q.expires_at then
    reason := 'late';
  end if;

  insert into app.payments (
    user_id, invoice_id, quote_id, type, signature, sender, recipient, mint,
    token_amount_base_units, expected_base_units, network, status, review_reason, settlement_time,
    reporting_currency, reporting_price, reporting_value, valuation_timestamp
  ) values (
    inv.user_id, inv.id, q.id,
    case when inv.direction = 'RECEIVABLE' then 'INVOICE_RECEIPT' else 'BILL_PAYMENT' end,
    p_signature, p_sender, q.recipient, q.mint,
    p_received_base_units, q.token_amount_base_units, q.network,
    case when reason is null then 'finalized' else 'review' end, reason, p_block_time,
    p_reporting_currency, p_reporting_price, p_reporting_value, p_valuation_timestamp
  )
  on conflict (signature) do nothing
  returning * into pay;

  if pay.id is null then
    select * into pay from app.payments where signature = p_signature;
    return next pay; return;
  end if;

  if reason is null then
    update app.quotes set status = 'paid' where id = q.id;
    update app.quotes set status = 'superseded' where invoice_id = inv.id and id <> q.id and status = 'active';
    update app.invoices set status = 'paid' where id = inv.id;
  elsif reason <> 'invoice_already_paid' and inv.status in ('open', 'pending') then
    -- Funds arrived but don't cleanly settle the invoice: a human must look.
    update app.invoices set status = 'review' where id = inv.id;
  end if;

  return next pay;
end;
$$;
