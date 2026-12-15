drop trigger if exists invoices_freeze_issued on app.invoices;
drop function if exists app.invoices_freeze_issued();
drop trigger if exists invoice_items_draft_only on app.invoice_items;
drop function if exists app.invoice_items_draft_only();
