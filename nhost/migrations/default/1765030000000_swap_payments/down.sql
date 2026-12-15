-- Reverses 1765030000000_swap_payments: the original functions (copied from
-- 1765010000000_merchant_commerce), then the pay_* / paid_* columns. Any swap requests or payments
-- lose what the customer paid with; the USDC terms are untouched.
drop function if exists app.settle_sale_payment(
  uuid, text, text, numeric, timestamptz, text, text, numeric, numeric, timestamptz, numeric
);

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
  insert into app.payment_requests (sale_id, asset, mint, decimals, amount_base_units, reference,
                                    recipient_wallet, network, price, price_at, at_par, expires_at)
  values (s.id, p_request->>'asset', p_request->>'mint', (p_request->>'decimals')::smallint,
          (p_request->>'amount_base_units')::numeric, p_request->>'reference',
          p_request->>'recipient_wallet', p_request->>'network', (p_request->>'price')::numeric,
          (p_request->>'price_at')::timestamptz, (p_request->>'at_par')::boolean,
          (p_request->>'expires_at')::timestamptz);
  return next s;
end;
$$;

-- Switch an open QR sale to a fresh request (another asset, or a requote after expiry).
-- Returns nothing when the sale isn't the owner's or can no longer be paid.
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
  return query
    insert into app.payment_requests (sale_id, asset, mint, decimals, amount_base_units, reference,
                                      recipient_wallet, network, price, price_at, at_par, expires_at)
    values (s.id, p_request->>'asset', p_request->>'mint', (p_request->>'decimals')::smallint,
            (p_request->>'amount_base_units')::numeric, p_request->>'reference',
            p_request->>'recipient_wallet', p_request->>'network', (p_request->>'price')::numeric,
            (p_request->>'price_at')::timestamptz, (p_request->>'at_par')::boolean,
            (p_request->>'expires_at')::timestamptz)
    returning *;
end;
$$;

-- Record a verified, finalized transfer that carried a request's reference. Idempotent per
-- signature. p_verdict: 'verified' (exact amount) | 'underpaid' | 'overpaid'.
--   exact, sale unpaid (awaiting or expired)  → payment finalized, sale paid, stock taken
--   anything else                            → payment review; the sale is flagged for a human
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
  p_value_at timestamptz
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
                            value_currency, value_price, value_amount, value_at)
  values (s.owner_user_id, s.id, r.id, p_signature, r.asset, r.mint, p_received_base_units,
          p_payer, p_block_time,
          case when exact and s.status in ('awaiting_payment', 'expired') then 'finalized' else 'review' end,
          case
            when not exact then p_verdict
            when s.status in ('awaiting_payment', 'expired') then null
            else 'extra_payment'
          end,
          p_value_currency, p_value_price, p_value_amount, p_value_at)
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

drop function if exists app.insert_payment_request(uuid, jsonb);

alter table app.payments drop constraint if exists payments_paid_check;
alter table app.payments drop column if exists paid_base_units;
alter table app.payments drop column if exists paid_mint;
alter table app.payments drop column if exists paid_token;

alter table app.payment_requests drop constraint if exists payment_requests_pay_check;
alter table app.payment_requests drop column if exists pay_price_at;
alter table app.payment_requests drop column if exists pay_price_usd;
alter table app.payment_requests drop column if exists pay_estimate_base_units;
alter table app.payment_requests drop column if exists pay_decimals;
alter table app.payment_requests drop column if exists pay_mint;
alter table app.payment_requests drop column if exists pay_token;
