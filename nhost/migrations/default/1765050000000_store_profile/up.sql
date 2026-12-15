-- The store's icon and its choice of other Solana coins (docs/decisions.md, 2026-12-15
-- "Onboarding: store icon, first product, wallet last"). Additive; apply after
-- 1765040000000_store_tax. No function changes, so nothing to re-track in Hasura.
--
-- store_icon: an emoji from src/shared/store-icons.ts (the Worker validates against that list).
-- accept_swap_tokens: customers may pay with the swap tokens, settled to the merchant in USDC.
-- On by default, so existing stores keep the behaviour they have today.
alter table app.app_users add column if not exists store_icon text;
alter table app.app_users add column if not exists accept_swap_tokens boolean not null default true;

alter table app.app_users drop constraint if exists app_users_store_icon_check;
alter table app.app_users add constraint app_users_store_icon_check check (
  store_icon is null or char_length(store_icon) between 1 and 16
);
