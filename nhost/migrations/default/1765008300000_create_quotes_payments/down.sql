drop function if exists app.settle_payment(uuid, text, text, numeric, timestamptz, text, text, numeric, numeric, timestamptz);
drop table if exists app.payments;
drop function if exists app.payments_freeze();
drop table if exists app.quotes;
drop function if exists app.quotes_immutable();
