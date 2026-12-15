-- Bills as accounts payable (docs/decisions.md, 2026-12-10 "Bills as accounts payable").
-- Idempotent: applied via the Hasura API; a Git-integration deploy may re-apply it.

-- 1. A supplier's bill number is recorded once per supplier. Case and surrounding spaces don't make
--    a different number. Voided bills free their number (a re-recorded corrected bill may reuse it).
--    The service checks first and returns a friendly 409; this index is the race-proof backstop.
--    GOTCHA: creating it fails if the table already holds such duplicates; resolve those first.
create unique index if not exists invoices_bill_ref_per_supplier_key
  on app.invoices (user_id, contact_id, lower(btrim(external_bill_ref)))
  where direction = 'PAYABLE' and status <> 'void' and external_bill_ref is not null;

-- 2. Shareable payment receipts: an opaque, high-entropy token per payment, set only when the owner
--    asks for a link. Read by the public receipt route (minimal DTO, rate-limited). Not part of the
--    frozen payment facts (payments_freeze doesn't cover it), but it is set once and never reused.
alter table app.payments add column if not exists receipt_token text;
create unique index if not exists payments_receipt_token_key
  on app.payments (receipt_token) where receipt_token is not null;
