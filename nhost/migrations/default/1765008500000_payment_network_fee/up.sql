-- USDC transaction fee (docs/decisions.md, 2026-12-07). When gas is sponsored and the user's free
-- allowance is used up, the payer reimburses the exact SOL cost in USDC to the platform wallet in
-- the same transaction. (First written for a flat fee; the column is the same either way.) The Worker reads the fee from
-- chain data at `finalized` and records it on the payment, separate from the invoice amount
-- (token_amount_base_units stays what the recipient received). 0 = no fee (user paid SOL).
-- Idempotent: applied via the Hasura API; a Git-integration deploy may re-apply it.

alter table app.payments
  add column if not exists network_fee_base_units numeric(20, 0) not null default 0;
alter table app.payments drop constraint if exists payments_network_fee_nonnegative;
alter table app.payments
  add constraint payments_network_fee_nonnegative check (network_fee_base_units >= 0);

-- The recorded fee is as immutable as the amount.
create or replace function app.payments_freeze() returns trigger
language plpgsql as $$
begin
  if new.signature is distinct from old.signature
    or new.token_amount_base_units is distinct from old.token_amount_base_units
    or new.network_fee_base_units is distinct from old.network_fee_base_units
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

-- Adding a parameter changes the signature: drop the old one (Hasura can't track overloads).
-- GOTCHA: run_sql untracks a dropped function. After applying through the Hasura API, re-track
-- it (pg_track_function app.settle_payment, exposed_as: mutation); the metadata file already has it.
-- The new parameter defaults to 0, so callers that don't send it keep working.
drop function if exists app.settle_payment(uuid, text, text, numeric, timestamptz, text, text, numeric, numeric, timestamptz);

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
  p_valuation_timestamp timestamptz,
  p_network_fee_base_units numeric default 0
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
    reporting_currency, reporting_price, reporting_value, valuation_timestamp,
    network_fee_base_units
  ) values (
    inv.user_id, inv.id, q.id,
    case when inv.direction = 'RECEIVABLE' then 'INVOICE_RECEIPT' else 'BILL_PAYMENT' end,
    p_signature, p_sender, q.recipient, q.mint,
    p_received_base_units, q.token_amount_base_units, q.network,
    case when reason is null then 'finalized' else 'review' end, reason, p_block_time,
    p_reporting_currency, p_reporting_price, p_reporting_value, p_valuation_timestamp,
    coalesce(p_network_fee_base_units, 0)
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
