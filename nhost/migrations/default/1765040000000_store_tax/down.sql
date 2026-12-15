-- Reverses 1765040000000_store_tax: the functions as 1765030000000_swap_payments left them, then
-- the tax columns. Taxed sales lose their tax breakdown (their totals are untouched), and the
-- line-sum check goes back to lines = total, which taxed sales no longer meet: only roll back
-- before any taxed sale exists.
drop function if exists app.record_sale(uuid, text, text, numeric, text, timestamptz, jsonb, jsonb);
create or replace function app.record_sale(
  p_owner_user_id uuid,
  p_channel text,
  p_currency text,
  p_total numeric,
  p_note text,
  p_occurred_at timestamptz,
  p_lines jsonb
) returns setof app.sales
language plpgsql volatile as $$
declare s app.sales;
begin
  if p_channel not in ('cash', 'card', 'other') then
    raise exception 'invalid channel' using errcode = 'check_violation';
  end if;
  insert into app.sales (owner_user_id, seq, channel, status, currency, total, note, occurred_at,
                         paid_at)
  values (p_owner_user_id, app.next_sale_seq(p_owner_user_id), p_channel, 'paid', p_currency,
          p_total, p_note, coalesce(p_occurred_at, now()), coalesce(p_occurred_at, now()))
  returning * into s;
  perform app.insert_sale_lines(s, p_lines);
  perform app.take_stock(s.id, 1);
  return next s;
end;
$$;

drop function if exists app.open_sale(uuid, text, numeric, text, jsonb, jsonb, jsonb);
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
  if line_sum <> p_sale.total
     or exists (select 1 from app.sale_items
                where sale_id = p_sale.id and line_total <> unit_price * qty) then
    raise exception 'sale total does not match its lines' using errcode = 'check_violation';
  end if;
end;
$$;

alter table app.sales drop constraint if exists sales_tax_check;
alter table app.sales drop column if exists tax_registration_no;
alter table app.sales drop column if exists tax_inclusive;
alter table app.sales drop column if exists tax_rate;
alter table app.sales drop column if exists tax_name;
alter table app.sales drop column if exists tax_amount;

alter table app.app_users drop constraint if exists app_users_tax_check;
alter table app.app_users drop column if exists tax_registration_no;
alter table app.app_users drop column if exists tax_inclusive;
alter table app.app_users drop column if exists tax_rate;
alter table app.app_users drop column if exists tax_name;
alter table app.app_users drop column if exists tax_enabled;
alter table app.app_users drop column if exists country;
