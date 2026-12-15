alter table app.app_users drop constraint if exists app_users_store_icon_check;
alter table app.app_users drop column if exists accept_swap_tokens;
alter table app.app_users drop column if exists store_icon;
