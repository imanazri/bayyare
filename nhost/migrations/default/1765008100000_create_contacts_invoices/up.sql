-- Phase 1: contacts, invoices/bills (one model, two directions) and invoice line items.
-- Idempotent (applied via the Hasura API now; a Git-integration deploy may re-apply it).
-- Owner scoping is enforced in the Worker: every query filters by user_id, child rows via invoice.

create table if not exists app.contacts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references app.app_users (id) on delete restrict,
  name               text not null check (char_length(name) between 1 and 200),
  email              text check (email is null or char_length(email) <= 320),
  country            text check (country is null or country ~ '^[A-Z]{2}$'),
  billing_address    text check (billing_address is null or char_length(billing_address) <= 1000),
  roles              text not null check (roles in ('customer', 'supplier', 'both')),
  preferred_currency text check (preferred_currency is null or preferred_currency ~ '^[a-z]{3}$'),
  wallet_address     text check (wallet_address is null or wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists contacts_user_id_idx on app.contacts (user_id);

drop trigger if exists contacts_set_updated_at on app.contacts;
create trigger contacts_set_updated_at before update on app.contacts
  for each row execute function app.set_updated_at();

create table if not exists app.invoices (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references app.app_users (id) on delete restrict,
  contact_id        uuid not null references app.contacts (id) on delete restrict,
  direction         text not null check (direction in ('RECEIVABLE', 'PAYABLE')),
  invoice_number    text not null check (char_length(invoice_number) between 1 and 64),
  external_bill_ref text check (external_bill_ref is null or char_length(external_bill_ref) <= 120),
  description       text check (description is null or char_length(description) <= 2000),
  issue_date        date not null,
  due_date          date not null check (due_date >= issue_date),
  currency          text not null check (currency ~ '^[a-z]{3}$'),
  discount_percent  numeric not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  tax_percent       numeric not null default 0 check (tax_percent >= 0 and tax_percent <= 100),
  -- Server-computed totals (decimal, rounded to the currency's minor units).
  subtotal          numeric not null check (subtotal >= 0),
  discount_amount   numeric not null check (discount_amount >= 0),
  tax_amount        numeric not null check (tax_amount >= 0),
  total             numeric not null check (total >= 0),
  status            text not null default 'draft'
                    check (status in ('draft', 'open', 'pending', 'paid', 'review', 'void')),
  -- Set when issued. Receivables get an opaque public token; the recipient wallet is frozen then.
  public_token      text unique check (public_token is null or char_length(public_token) >= 32),
  recipient_wallet  text check (recipient_wallet is null or recipient_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  contact_snapshot  jsonb,
  business_snapshot jsonb,
  issued_at         timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, direction, invoice_number),
  check (status = 'draft' or (issued_at is not null and recipient_wallet is not null and contact_snapshot is not null)),
  check (direction = 'PAYABLE' or status = 'draft' or public_token is not null)
);
create index if not exists invoices_user_id_idx on app.invoices (user_id, direction, created_at desc);
create index if not exists invoices_contact_id_idx on app.invoices (contact_id);

drop trigger if exists invoices_set_updated_at on app.invoices;
create trigger invoices_set_updated_at before update on app.invoices
  for each row execute function app.set_updated_at();

create table if not exists app.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references app.invoices (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 500),
  quantity    numeric not null check (quantity > 0),
  unit_price  numeric not null check (unit_price >= 0),
  line_total  numeric not null check (line_total >= 0),
  sort_order  integer not null check (sort_order >= 0)
);
create index if not exists invoice_items_invoice_id_idx on app.invoice_items (invoice_id, sort_order);
