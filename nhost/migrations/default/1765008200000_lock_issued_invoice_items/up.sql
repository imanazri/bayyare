-- Line items may only change while the parent invoice is a draft. Enforced in the database so a
-- race between "edit draft" and "issue" can't alter an issued invoice (the whole Hasura mutation
-- rolls back on the exception).
create or replace function app.invoice_items_draft_only() returns trigger
language plpgsql as $$
declare
  parent_status text;
begin
  select status into parent_status
    from app.invoices
   where id = coalesce(new.invoice_id, old.invoice_id)
   for share;
  -- Parent already gone: this is the ON DELETE CASCADE of a draft invoice.
  if parent_status is null then
    return coalesce(new, old);
  end if;
  if parent_status <> 'draft' then
    raise exception 'invoice items are locked once the invoice is issued'
      using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists invoice_items_draft_only on app.invoice_items;
create trigger invoice_items_draft_only
  before insert or update or delete on app.invoice_items
  for each row execute function app.invoice_items_draft_only();

-- Amounts, currency and recipient are frozen once issued (status changes stay allowed).
create or replace function app.invoices_freeze_issued() returns trigger
language plpgsql as $$
begin
  if old.status <> 'draft' and (
       new.currency is distinct from old.currency
    or new.subtotal is distinct from old.subtotal
    or new.discount_amount is distinct from old.discount_amount
    or new.tax_amount is distinct from old.tax_amount
    or new.total is distinct from old.total
    or new.recipient_wallet is distinct from old.recipient_wallet
    or new.public_token is distinct from old.public_token
    or new.contact_id is distinct from old.contact_id
    or new.direction is distinct from old.direction
    or new.user_id is distinct from old.user_id
  ) then
    raise exception 'issued invoices cannot change amounts, currency or recipient'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists invoices_freeze_issued on app.invoices;
create trigger invoices_freeze_issued
  before update on app.invoices
  for each row execute function app.invoices_freeze_issued();
