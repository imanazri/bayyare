-- Pay with Solana tokens (docs/decisions.md, 2026-12-15 "Pay with Solana tokens"). Additive.
-- A QR request can ask the customer to pay with a curated token (JUP, PUMP, BONK, WIF, ZEC) that
-- their own wallet swaps into USDC inside the one transaction that pays the merchant an exact USDC
-- amount. The request's asset/mint/amount stay the USDC the merchant receives; pay_* say what
-- the customer pays with (indicative estimate at the quote's price). Payments record what the
-- customer actually spent, read from the chain at settlement.

-- ── payment_requests: what the customer pays with (immutable like every other term) ──────────
alter table app.payment_requests add column if not exists pay_token text;
alter table app.payment_requests add column if not exists pay_mint text;
alter table app.payment_requests add column if not exists pay_decimals smallint;
alter table app.payment_requests add column if not exists pay_estimate_base_units numeric(30, 0);
alter table app.payment_requests add column if not exists pay_price_usd numeric;
alter table app.payment_requests add column if not exists pay_price_at timestamptz;

alter table app.payment_requests drop constraint if exists payment_requests_pay_check;
alter table app.payment_requests add constraint payment_requests_pay_check check (
  (pay_token is null
    and pay_mint is null and pay_decimals is null and pay_estimate_base_units is null
    and pay_price_usd is null and pay_price_at is null)
  or (pay_token ~ '^[A-Z0-9]{2,10}$'
    and asset = 'USDC'
    and pay_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
    and pay_decimals between 0 and 12
    and pay_estimate_base_units > 0
    and pay_price_usd > 0
    and pay_price_at is not null)
);

-- ── payments: what the customer actually spent (from the chain) ─────────────────────────────
alter table app.payments add column if not exists paid_token text;
alter table app.payments add column if not exists paid_mint text;
alter table app.payments add column if not exists paid_base_units numeric(30, 0);

alter table app.payments drop constraint if exists payments_paid_check;
alter table app.payments add constraint payments_paid_check check (
  (paid_token is null) = (paid_mint is null)
  and (paid_base_units is null or (paid_token is not null and paid_base_units > 0))
);

-- ── Functions: the request terms now include pay_* (same signatures) ────────────────────────
--   p_request: { asset, mint, decimals, amount_base_units, reference, recipient_wallet, network,
--                price, price_at, at_par, expires_at,
--                pay_token?, pay_mint?, pay_decimals?, pay_estimate_base_units?, pay_price_usd?,
--                pay_price_at? }
create or replace function app.insert_payment_request(p_sale_id uuid, p_request jsonb)
returns setof app.payment_requests
language sql volatile as $$
  insert into app.payment_requests (sale_id, asset, mint, decimals, amount_base_units, reference,
                                    recipient_wallet, network, price, price_at, at_par, expires_at,
                                    pay_token, pay_mint, pay_decimals, pay_estimate_base_units,
                                    pay_price_usd, pay_price_at)
  values (p_sale_id, p_request->>'asset', p_request->>'mint', (p_request->>'decimals')::smallint,
          (p_request->>'amount_base_units')::numeric, p_request->>'reference',
          p_request->>'recipient_wallet', p_request->>'network', (p_request->>'price')::numeric,
          (p_request->>'price_at')::timestamptz, (p_request->>'at_par')::boolean,
          (p_request->>'expires_at')::timestamptz,
          p_request->>'pay_token', p_request->>'pay_mint', (p_request->>'pay_decimals')::smallint,
          (p_request->>'pay_estimate_base_units')::numeric, (p_request->>'pay_price_usd')::numeric,
          (p_request->>'pay_price_at')::timestamptz)
  returning *;
$$;

create or replace function app.open_sale(
  p_owner_user_id uuid,
  p_currency text,
  p_total numeric,
  p_note text,
  p_lines jsonb,
  p_request jsonb
) returns setof app.sales
language plpgsql volatile as $$
declare s app.sales;
begin
  insert into app.sales (owner_user_id, seq, channel, status, currency, total, note)
  values (p_owner_user_id, app.next_sale_seq(p_owner_user_id), 'solana_qr', 'awaiting_payment',
          p_currency, p_total, p_note)
  returning * into s;
  perform app.insert_sale_lines(s, p_lines);
  perform app.insert_payment_request(s.id, p_request);
  return next s;
end;
$$;

create or replace function app.replace_payment_request(
  p_owner_user_id uuid,
  p_sale_id uuid,
  p_request jsonb
) returns setof app.payment_requests
language plpgsql volatile as $$
declare s app.sales;
begin
  select * into s from app.sales
  where id = p_sale_id and owner_user_id = p_owner_user_id for update;
  if not found or s.channel <> 'solana_qr' or s.status not in ('awaiting_payment', 'expired') then
    return;
  end if;
  update app.payment_requests set status = 'superseded'
  where sale_id = s.id and status = 'active';
  update app.sales set status = 'awaiting_payment' where id = s.id and status = 'expired';
  return query select * from app.insert_payment_request(s.id, p_request);
end;
$$;

-- settle_sale_payment gains p_paid_base_units (what the customer spent of the request's pay
-- token, from the chain). Defaulted, so existing callers keep working; the token and its mint come
-- from the request. Dropped and recreated: Postgres can't add a parameter in place, and Hasura
-- can't track an overload.
drop function if exists app.settle_sale_payment(
  uuid, text, text, numeric, timestamptz, text, text, numeric, numeric, timestamptz
);
create or replace function app.settle_sale_payment(
  p_request_id uuid,
  p_signature text,
  p_payer text,
  p_received_base_units numeric,
  p_block_time timestamptz,
  p_verdict text,
  p_value_currency text,
  p_value_price numeric,
  p_value_amount numeric,
  p_value_at timestamptz,
  p_paid_base_units numeric default null
) returns setof app.sales
language plpgsql volatile as $$
declare
  r app.payment_requests;
  s app.sales;
  n integer;
  exact boolean := p_verdict = 'verified';
begin
  if p_verdict not in ('verified', 'underpaid', 'overpaid') then
    raise exception 'invalid verdict %', p_verdict using errcode = 'check_violation';
  end if;
  select * into r from app.payment_requests where id = p_request_id;
  if not found then return; end if;
  select * into s from app.sales where id = r.sale_id for update;

  insert into app.payments (owner_user_id, sale_id, request_id, signature, asset, mint,
                            amount_base_units, payer_wallet, block_time, status, review_reason,
                            value_currency, value_price, value_amount, value_at,
                            paid_token, paid_mint, paid_base_units)
  values (s.owner_user_id, s.id, r.id, p_signature, r.asset, r.mint, p_received_base_units,
          p_payer, p_block_time,
          case when exact and s.status in ('awaiting_payment', 'expired') then 'finalized' else 'review' end,
          case
            when not exact then p_verdict
            when s.status in ('awaiting_payment', 'expired') then null
            else 'extra_payment'
          end,
          p_value_currency, p_value_price, p_value_amount, p_value_at,
          r.pay_token, r.pay_mint,
          case when r.pay_token is not null and p_paid_base_units > 0 then p_paid_base_units end)
  on conflict (signature) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return next s; return; end if;

  if s.status in ('awaiting_payment', 'expired') then
    if exact then
      update app.payment_requests set status = 'paid' where id = r.id;
      update app.payment_requests set status = 'superseded'
      where sale_id = s.id and id <> r.id and status = 'active';
      update app.sales set status = 'paid', paid_at = coalesce(p_block_time, now()),
        review_reason = null
      where id = s.id returning * into s;
      perform app.take_stock(s.id, 1);
    else
      update app.sales set status = 'review', review_reason = p_verdict
      where id = s.id returning * into s;
    end if;
  elsif s.status = 'void' then
    update app.sales set status = 'review', review_reason = 'paid_after_void'
    where id = s.id returning * into s;
  else
    -- Already paid or in review: money arrived again. Keep the status; flag it.
    update app.sales set review_reason = 'extra_payment' where id = s.id returning * into s;
  end if;
  return next s;
end;
$$;
