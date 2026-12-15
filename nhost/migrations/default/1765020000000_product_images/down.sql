alter table app.products drop constraint if exists products_image_pair_check;
alter table app.products drop constraint if exists products_image_data_check;
alter table app.products drop column if exists image_updated_at;
alter table app.products drop column if exists image_data;
