-- Removes the merchant tables. Does NOT restore invoicing (its data is gone); re-apply the earlier
-- migrations for an empty invoicing schema.
drop function if exists app.void_sale(uuid, uuid);
drop function if exists app.expire_payment_requests(timestamptz);
drop function if exists app.settle_sale_payment(uuid, text, text, numeric, timestamptz, text, text, numeric, numeric, timestamptz);
drop function if exists app.replace_payment_request(uuid, uuid, jsonb);
drop function if exists app.open_sale(uuid, text, numeric, text, jsonb, jsonb);
drop function if exists app.record_sale(uuid, text, text, numeric, text, timestamptz, jsonb);
drop function if exists app.next_sale_seq(uuid);
drop function if exists app.take_stock(uuid, integer);
drop function if exists app.insert_sale_lines(app.sales, jsonb);
drop table if exists app.payments;
drop table if exists app.payment_requests;
drop table if exists app.sale_items;
drop table if exists app.sales;
drop table if exists app.products;
drop function if exists app.payments_immutable();
drop function if exists app.payment_requests_freeze();
drop function if exists app.sale_items_immutable();
drop function if exists app.sales_freeze();
