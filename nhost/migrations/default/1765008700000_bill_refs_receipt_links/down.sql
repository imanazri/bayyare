drop index if exists app.payments_receipt_token_key;
alter table app.payments drop column if exists receipt_token;
drop index if exists app.invoices_bill_ref_per_supplier_key;
