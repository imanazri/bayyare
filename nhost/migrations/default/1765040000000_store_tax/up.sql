-- Store sales tax (docs/decisions.md, 2026-12-15 "Store tax at checkout"). Additive. Apply after
-- 1765030000000_swap_payments: open_sale below calls its app.insert_payment_request.
--
-- One store-wide rate per merchant, added on top of prices or already included in them. The Worker
-- works out the tax from the merchant's settings in the database (never from the client) and each
-- sale freezes what it charged. A sale's subtotal is total − tax_amount, so existing sales need no
-- backfill: they have no tax (tax_amount 0) and their subtotal is their total.

-- ── app_users: the store's country and tax settings ─────────────────────────────────────────
alter table app.app_users add column if not exists country text;
alter table app.app_users add column if not exists tax_enabled boolean not null default false;
alter table app.app_users add column if not exists tax_name text;
alter table app.app_users add column if not exists tax_rate numeric(6, 3);
alter table app.app_users add column if not exists tax_inclusive boolean not null default false;
alter table app.app_users add column if not exists tax_registration_no text;

alter table app.app_users drop constraint if exists app_users_tax_check;
alter table app.app_users add constraint app_users_tax_check check (
  (country is null or country ~ '^[A-Z]{2}$')
  and (tax_name is null or char_length(tax_name) between 1 and 20)
  and (tax_rate is null or (tax_rate > 0 and tax_rate <= 100))
  and (tax_registration_no is null or char_length(tax_registration_no) between 1 and 40)
  -- Switched on needs a name and a rate. Switched off keeps them, to restore later.
  and (not tax_enabled or (tax_name is not null and tax_rate is not null))
);

-- ── sales: the tax each sale charged (frozen by sales_freeze like every other term) ─────────
alter table app.sales add column if not exists tax_amount numeric(20, 3) not null default 0;
alter table app.sales add column if not exists tax_name text;
alter table app.sales add column if not exists tax_rate numeric(6, 3);
alter table app.sales add column if not exists tax_inclusive boolean not null default false;
alter table app.sales add column if not exists tax_registration_no text;

alter table app.sales drop constraint if exists sales_tax_check;
alter table app.sales add constraint sales_tax_check check (
  tax_amount >= 0 and tax_amount <= total
  and (
    (tax_name is null and tax_rate is null and tax_amount = 0 and not tax_inclusive
      and tax_registration_no is null)
    or (char_length(tax_name) between 1 and 20 and tax_rate > 0 and tax_rate <= 100
      and (tax_registration_no is null or char_length(tax_registration_no) between 1 and 40))
  )
);

-- ── Functions ───────────────────────────────────────────────────────────────────────────────
-- Lines add up to the prices the customer saw: the total when prices include the tax, the
-- subtotal (total − tax) when it's added on top.
create or replace function app.insert_sale_lines(p_sale app.sales, p_lines jsonb)
returns void
language plpgsql volatile as $$
declare
  line_sum numeric;
  foreign_products integer;
begin
  select count(*) into foreign_products
  from jsonb_array_elements(p_lines) l
  where l->>'product_id' is not null
    and not exists (
      select 1 from app.products p
      where p.id = (l->>'product_id')::uuid and p.owner_user_id = p_sale.owner_user_id
    );
  if foreign_products > 0 then
    raise exception 'unknown product' using errcode = 'check_violation';
  end if;

  insert into app.sale_items (sale_id, position, product_id, name, sku, unit_price, qty, line_total)
  select p_sale.id, ord::smallint, (l->>'product_id')::uuid, l->>'name', l->>'sku',
         (l->>'unit_price')::numeric, (l->>'qty')::integer, (l->>'line_total')::numeric
  from jsonb_array_elements(p_lines) with ordinality as t(l, ord);

  select coalesce(sum(line_total), 0) into line_sum from app.sale_items where sale_id = p_sale.id;
  -- The CASE is parenthesised: PL/pgSQL ends an IF condition at the first THEN it sees.
  if line_sum <> (case when p_sale.tax_inclusive then p_sale.total
                       else p_sale.total - p_sale.tax_amount end)
     or exists (select 1 from app.sale_items
                where sale_id = p_sale.id and line_total <> unit_price * qty) then
    raise exception 'sale total does not match its lines' using errcode = 'check_violation';
  end if;
end;
$$;

-- record_sale and open_sale gain p_tax (null = no tax):
--   { name, rate, inclusive, amount, registration_no }
-- Defaulted, so callers that don't pass it keep working. Dropped and recreated: Postgres can't add
-- a parameter in place, and Hasura can't track an overload.
drop function if exists app.record_sale(uuid, text, text, numeric, text, timestamptz, jsonb);
create or replace function app.record_sale(
  p_owner_user_id uuid,
  p_channel text,
  p_currency text,
  p_total numeric,
  p_note text,
  p_occurred_at timestamptz,
  p_lines jsonb,
  p_tax jsonb default null
) returns setof app.sales
language plpgsql volatile as $$
declare s app.sales;
begin
  if p_channel not in ('cash', 'card', 'other') then
    raise exception 'invalid channel' using errcode = 'check_violation';
  end if;
  insert into app.sales (owner_user_id, seq, channel, status, currency, total, note, occurred_at,
                         paid_at, tax_amount, tax_name, tax_rate, tax_inclusive,
                         tax_registration_no)
  values (p_owner_user_id, app.next_sale_seq(p_owner_user_id), p_channel, 'paid', p_currency,
          p_total, p_note, coalesce(p_occurred_at, now()), coalesce(p_occurred_at, now()),
          coalesce((p_tax->>'amount')::numeric, 0), p_tax->>'name', (p_tax->>'rate')::numeric,
          coalesce((p_tax->>'inclusive')::boolean, false), p_tax->>'registration_no')
  returning * into s;
  perform app.insert_sale_lines(s, p_lines);
  perform app.take_stock(s.id, 1);
  return next s;
end;
$$;

drop function if exists app.open_sale(uuid, text, numeric, text, jsonb, jsonb);
create or replace function app.open_sale(
  p_owner_user_id uuid,
  p_currency text,
  p_total numeric,
  p_note text,
  p_lines jsonb,
  p_request jsonb,
  p_tax jsonb default null
) returns setof app.sales
language plpgsql volatile as $$
declare s app.sales;
begin
  insert into app.sales (owner_user_id, seq, channel, status, currency, total, note, tax_amount,
                         tax_name, tax_rate, tax_inclusive, tax_registration_no)
  values (p_owner_user_id, app.next_sale_seq(p_owner_user_id), 'solana_qr', 'awaiting_payment',
          p_currency, p_total, p_note, coalesce((p_tax->>'amount')::numeric, 0), p_tax->>'name',
          (p_tax->>'rate')::numeric, coalesce((p_tax->>'inclusive')::boolean, false),
          p_tax->>'registration_no')
  returning * into s;
  perform app.insert_sale_lines(s, p_lines);
  perform app.insert_payment_request(s.id, p_request);
  return next s;
end;
$$;
