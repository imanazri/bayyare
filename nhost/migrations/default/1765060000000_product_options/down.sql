alter table app.products drop constraint if exists products_options_check;
alter table app.products drop column if exists options;
