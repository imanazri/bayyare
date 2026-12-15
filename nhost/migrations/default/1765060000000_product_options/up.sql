-- Product options (docs/decisions.md, 2026-12-15 "Product options"). Additive; no function changes.
-- Up to two groups, each a name and its choices with an extra price:
--   [{"name": "Size", "choices": [{"name": "L", "price_delta": "2.00"}]}]
-- The Worker validates the shape and the prices; the database only insists on an array. A sale
-- line keeps its own name ("T-shirt · L") and unit price, so editing options never changes a sale.
alter table app.products add column if not exists options jsonb not null default '[]'::jsonb;

alter table app.products drop constraint if exists products_options_check;
alter table app.products add constraint products_options_check check (
  jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 2
);
