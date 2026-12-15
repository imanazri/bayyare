-- Pivot to a mini merchant ERP (docs/decisions.md, 2026-12-14 "Pivot to merchant ERP").
-- Products (with optional stock), sales (POS cart: Solana QR or logged by hand), per-sale Solana Pay
-- payment requests, and verified on-chain payments. Invoicing and lucky packets are removed.
-- Server-only (admin secret). No Hasura permissions for any role. Idempotent where practical.

-- ── 1. Remove invoicing (and lucky packets, if an earlier build applied them) ────────────────
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app'
      and p.proname in ('settle_payment', 'fund_packet', 'decide_entries', 'run_draw',
                        'settle_payout', 'cancel_packet')
  loop
    execute 'drop function if exists ' || r.sig::text || ' cascade';
  end loop;
end $$;

drop table if exists app.vault_ledger cascade;
drop table if exists app.packet_payouts cascade;
drop table if exists app.packet_entries cascade;
drop table if exists app.packets cascade;
drop table if exists app.fee_sponsorships cascade;
drop table if exists app.payments cascade;
drop table if exists app.quotes cascade;
drop table if exists app.invoice_items cascade;
drop table if exists app.invoices cascade;
drop table if exists app.contacts cascade;
drop function if exists app.fee_sponsorships_freeze();
drop function if exists app.payments_freeze();
drop function if exists app.quotes_immutable();
drop function if exists app.invoice_items_draft_only();
drop function if exists app.invoices_freeze_issued();
drop function if exists app.contacts_wallet_confirmation();
drop function if exists app.packets_freeze();
drop function if exists app.packet_entries_freeze();
drop function if exists app.packet_payouts_freeze();
drop function if exists app.vault_ledger_append_only();

-- The merchant's business name. An earlier (unapplied on hosted) build renamed it; undo that.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'app' and table_name = 'app_users' and column_name = 'display_name'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'app' and table_name = 'app_users' and column_name = 'business_name'
  ) then
    alter table app.app_users rename column display_name to business_name;
  end if;
end $$;

-- ── 2. Products ─────────────────────────────────────────────────────────────────────────────
create table if not exists app.products (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references app.app_users (id) on delete restrict,
  name          text not null check (char_length(name) between 1 and 80),
  sku           text check (sku is null or char_length(sku) between 1 and 40),
  -- Fiat price in `currency`; the Worker keeps it within the currency's minor units.
  unit_price    numeric(20, 3) not null check (unit_price >= 0),
  currency      text not null check (currency ~ '^[a-z]{3}$'),
  -- null = stock not tracked. Can go below zero: a sale is never blocked by a miscount.
  stock_qty     integer check (stock_qty is null or stock_qty <= 1000000),
  low_stock_at  integer check (low_stock_at is null or low_stock_at between 0 and 1000000),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists products_owner_sku_key
  on app.products (owner_user_id, lower(sku)) where sku is not null;
create index if not exists products_owner_idx on app.products (owner_user_id, archived_at, name);

drop trigger if exists products_set_updated_at on app.products;
create trigger products_set_updated_at before update on app.products
  for each row execute function app.set_updated_at();

-- ── 3. Sales and their lines ────────────────────────────────────────────────────────────────
create table if not exists app.sales (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references app.app_users (id) on delete restrict,
  -- Per-merchant running number, shown as S-0001.
  seq           integer not null check (seq > 0),
  channel       text not null check (channel in ('solana_qr', 'cash', 'card', 'other')),
  status        text not null check (status in ('awaiting_payment', 'paid', 'expired', 'void', 'review')),
  review_reason text,
  currency      text not null check (currency ~ '^[a-z]{3}$'),
  total         numeric(20, 3) not null check (total >= 0),
  note          text check (note is null or char_length(note) <= 200),
  occurred_at   timestamptz not null default now(),
  paid_at       timestamptz,
  voided_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_user_id, seq),
  -- Only QR sales wait for a payment; manual sales are logged paid.
  check (channel = 'solana_qr' or status in ('paid', 'void'))
);
create index if not exists sales_owner_occurred_idx on app.sales (owner_user_id, occurred_at desc);
create index if not exists sales_awaiting_idx on app.sales (created_at) where status = 'awaiting_payment';

drop trigger if exists sales_set_updated_at on app.sales;
create trigger sales_set_updated_at before update on app.sales
  for each row execute function app.set_updated_at();

-- What was sold and the total never change after the sale is created.
create or replace function app.sales_freeze() returns trigger
language plpgsql as $$
declare
  lifecycle text[] := array['status', 'review_reason', 'paid_at', 'voided_at', 'updated_at'];
begin
  if (to_jsonb(new) - lifecycle) is distinct from (to_jsonb(old) - lifecycle) then
    raise exception 'sale terms are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists sales_freeze on app.sales;
create trigger sales_freeze before update on app.sales
  for each row execute function app.sales_freeze();

create table if not exists app.sale_items (
  id         uuid primary key default gen_random_uuid(),
  sale_id    uuid not null references app.sales (id) on delete restrict,
  position   smallint not null check (position between 1 and 50),
  -- null for a custom line, or when the product was deleted.
  product_id uuid references app.products (id) on delete set null,
  -- Snapshots at sale time.
  name       text not null check (char_length(name) between 1 and 80),
  sku        text,
  unit_price numeric(20, 3) not null check (unit_price >= 0),
  qty        integer not null check (qty between 1 and 9999),
  line_total numeric(20, 3) not null check (line_total >= 0),
  unique (sale_id, position)
);
create index if not exists sale_items_product_idx on app.sale_items (product_id);

create or replace function app.sale_items_immutable() returns trigger
language plpgsql as $$
begin
  -- product_id may be nulled by on delete set null; nothing else changes.
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'product_id') = (to_jsonb(old) - 'product_id')
     and new.product_id is null then
    return new;
  end if;
  raise exception 'sale lines are immutable' using errcode = 'check_violation';
end;
$$;
drop trigger if exists sale_items_immutable on app.sale_items;
create trigger sale_items_immutable before update or delete on app.sale_items
  for each row execute function app.sale_items_immutable();

-- ── 4. Payment requests (one per QR shown) ──────────────────────────────────────────────────
create table if not exists app.payment_requests (
  id                uuid primary key default gen_random_uuid(),
  sale_id           uuid not null references app.sales (id) on delete restrict,
  asset             text not null check (asset in ('USDC', 'SOL', 'MYRC')),
  -- The SPL mint at creation (null for SOL). Settlement must match this exact mint.
  mint              text check (mint is null or mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  decimals          smallint not null check (decimals between 0 and 12),
  amount_base_units numeric(20, 0) not null check (amount_base_units > 0),
  -- Solana Pay reference: a random public key added to the transfer, found by
  -- getSignaturesForAddress.
  reference         text not null unique check (reference ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  recipient_wallet  text not null check (recipient_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  network           text not null,
  -- Price of 1 unit of the asset in the sale currency used for this quote (CoinGecko).
  price             numeric not null check (price > 0),
  price_at          timestamptz not null,
  -- Quoted 1:1: the sale currency is the stablecoin's peg currency.
  at_par            boolean not null default false,
  status            text not null default 'active'
                    check (status in ('active', 'paid', 'expired', 'superseded')),
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now(),
  check ((asset = 'SOL') = (mint is null))
);
create index if not exists payment_requests_sale_idx on app.payment_requests (sale_id, created_at desc);
create index if not exists payment_requests_created_idx on app.payment_requests (created_at desc);

create or replace function app.payment_requests_freeze() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'payment request terms are immutable' using errcode = 'check_violation';
  end if;
  if old.status = 'paid' and new.status <> 'paid' then
    raise exception 'a paid request stays paid' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger if exists payment_requests_freeze on app.payment_requests;
create trigger payment_requests_freeze before update on app.payment_requests
  for each row execute function app.payment_requests_freeze();

-- ── 5. Payments (verified, finalized on-chain transfers) ────────────────────────────────────
create table if not exists app.payments (
  id                uuid primary key default gen_random_uuid(),
  owner_user_id     uuid not null references app.app_users (id) on delete restrict,
  sale_id           uuid not null references app.sales (id) on delete restrict,
  request_id        uuid not null references app.payment_requests (id) on delete restrict,
  signature         text not null unique,
  asset             text not null check (asset in ('USDC', 'SOL', 'MYRC')),
  mint              text,
  amount_base_units numeric(20, 0) not null check (amount_base_units > 0),
  payer_wallet      text not null check (payer_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  block_time        timestamptz,
  status            text not null check (status in ('finalized', 'review')),
  review_reason     text,
  -- Fiat value captured at settlement with a fresh CoinGecko price. Null when no price was
  -- available (never invented). Never rewritten.
  value_currency    text check (value_currency is null or value_currency ~ '^[a-z]{3}$'),
  value_price       numeric check (value_price is null or value_price > 0),
  value_amount      numeric(20, 3),
  value_at          timestamptz,
  created_at        timestamptz not null default now(),
  check ((value_currency is null) = (value_amount is null))
);
create index if not exists payments_owner_idx on app.payments (owner_user_id, created_at desc);
create index if not exists payments_sale_idx on app.payments (sale_id);

create or replace function app.payments_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'payments are immutable' using errcode = 'check_violation';
end;
$$;
drop trigger if exists payments_immutable on app.payments;
create trigger payments_immutable before update or delete on app.payments
  for each row execute function app.payments_immutable();

-- ── 6. Transactional functions ──────────────────────────────────────────────────────────────
-- Lines (jsonb array), validated and priced by the Worker from the owner's own products:
--   [{ product_id: uuid|null, name, sku: text|null, unit_price, qty, line_total }]
-- Each function re-checks product ownership and the total, so a bad call changes nothing.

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

-- Take a paid sale's units out of stock (tracked products only).
create or replace function app.take_stock(p_sale_id uuid, p_sign integer)
returns void
language plpgsql volatile as $$
begin
  update app.products p
  set stock_qty = p.stock_qty - p_sign * s.units
  from (
    select product_id, sum(qty) as units from app.sale_items
    where sale_id = p_sale_id and product_id is not null
    group by product_id
  ) s
  where p.id = s.product_id and p.stock_qty is not null;
end;
$$;

create or replace function app.next_sale_seq(p_owner uuid) returns integer
language plpgsql volatile as $$
declare n integer;
begin
  -- Serialise numbering per merchant.
  perform 1 from app.app_users where id = p_owner for update;
  if not found then
    raise exception 'unknown merchant' using errcode = 'check_violation';
  end if;
  select coalesce(max(seq), 0) + 1 into n from app.sales where owner_user_id = p_owner;
  return n;
end;
$$;

-- A cash, card or other sale, logged paid at once.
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

-- A Solana QR sale and its first payment request:
--   p_request: { asset, mint, decimals, amount_base_units, reference, recipient_wallet, network,
--                price, price_at, at_par, expires_at }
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

-- Cron: requests past their expiry → expired; QR sales with no active request left → expired.
-- A payment that still lands in the sync window settles an expired sale.
create or replace function app.expire_payment_requests(p_now timestamptz)
returns setof app.sales
language plpgsql volatile as $$
begin
  update app.payment_requests set status = 'expired'
  where status = 'active' and expires_at < p_now;
  return query
    update app.sales s set status = 'expired'
    where s.status = 'awaiting_payment'
      and not exists (
        select 1 from app.payment_requests r where r.sale_id = s.id and r.status = 'active'
      )
    returning s.*;
end;
$$;

-- Void a sale. Unpaid QR sales (awaiting or expired) and paid manual sales only; a paid manual
-- sale's units go back into stock. Paid QR sales can't be voided (refunds are off-app).
-- Returns nothing when the sale isn't the owner's or can't be voided.
create or replace function app.void_sale(p_owner_user_id uuid, p_sale_id uuid)
returns setof app.sales
language plpgsql volatile as $$
declare s app.sales;
begin
  select * into s from app.sales
  where id = p_sale_id and owner_user_id = p_owner_user_id for update;
  if not found then return; end if;
  if s.channel = 'solana_qr' and s.status in ('awaiting_payment', 'expired') then
    update app.payment_requests set status = 'expired' where sale_id = s.id and status = 'active';
  elsif s.channel <> 'solana_qr' and s.status = 'paid' then
    perform app.take_stock(s.id, -1);
  else
    return;
  end if;
  return query
    update app.sales set status = 'void', voided_at = now() where id = s.id returning *;
end;
$$;
