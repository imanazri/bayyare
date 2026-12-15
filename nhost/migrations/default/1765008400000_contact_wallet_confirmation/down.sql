drop trigger if exists contacts_wallet_confirmation on app.contacts;
drop function if exists app.contacts_wallet_confirmation();
alter table app.contacts drop column if exists wallet_confirmed_at;
