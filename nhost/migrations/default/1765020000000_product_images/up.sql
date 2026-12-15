-- Product photos (docs/decisions.md, 2026-12-15 "Product photos"). Additive: two nullable columns.
-- The photo is a small square data URL made in the browser (JPEG, PNG or WebP; the Worker checks
-- the bytes match the type). List queries never select image_data; the till fetches photos in
-- batches through GET /api/products/images, keyed by image_updated_at.
alter table app.products add column if not exists image_data text;
alter table app.products add column if not exists image_updated_at timestamptz;

alter table app.products drop constraint if exists products_image_data_check;
alter table app.products add constraint products_image_data_check check (
  image_data is null
  or (char_length(image_data) <= 200000
      and image_data ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$')
);

alter table app.products drop constraint if exists products_image_pair_check;
alter table app.products add constraint products_image_pair_check check (
  (image_data is null) = (image_updated_at is null)
);
