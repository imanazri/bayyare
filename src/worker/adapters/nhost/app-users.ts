// app.app_users operations. Rows are keyed by the verified Privy DID; snake_case → camelCase here.
import type { NhostClient } from "./client";

export type AppUser = {
  id: string;
  privyUserId: string;
  walletAddress: string | null;
  email: string | null;
  /** The merchant's business name (Solana Pay label, exports). */
  businessName: string | null;
  reportingCurrency: string;
  /** ISO 3166-1 alpha-2, uppercase. */
  country: string | null;
  taxEnabled: boolean;
  taxName: string | null;
  /** Percent as a decimal string, as Postgres returns it ("6.000"). */
  taxRate: string | null;
  taxInclusive: boolean;
  taxRegistrationNo: string | null;
  /** An emoji from STORE_ICONS. */
  storeIcon: string | null;
  acceptSwapTokens: boolean;
};

type AppUserRow = {
  id: string;
  privy_user_id: string;
  wallet_address: string | null;
  email: string | null;
  business_name: string | null;
  reporting_currency: string;
  // Always selected; optional so rows from before the store-tax migration still map.
  country?: string | null;
  tax_enabled?: boolean;
  tax_name?: string | null;
  tax_rate?: string | number | null;
  tax_inclusive?: boolean;
  tax_registration_no?: string | null;
  store_icon?: string | null;
  accept_swap_tokens?: boolean;
};

const FIELDS =
  "id privy_user_id wallet_address email business_name reporting_currency country tax_enabled tax_name tax_rate tax_inclusive tax_registration_no store_icon accept_swap_tokens";

const toAppUser = (r: AppUserRow): AppUser => ({
  id: r.id,
  privyUserId: r.privy_user_id,
  walletAddress: r.wallet_address,
  email: r.email,
  businessName: r.business_name,
  reportingCurrency: r.reporting_currency,
  country: r.country ?? null,
  taxEnabled: r.tax_enabled ?? false,
  taxName: r.tax_name ?? null,
  taxRate: r.tax_rate == null ? null : String(r.tax_rate),
  taxInclusive: r.tax_inclusive ?? false,
  taxRegistrationNo: r.tax_registration_no ?? null,
  storeIcon: r.store_icon ?? null,
  acceptSwapTokens: r.accept_swap_tokens ?? true,
});

const FIND = `query FindAppUser($privyUserId: String!) {
  app_users(where: { privy_user_id: { _eq: $privyUserId } }, limit: 1) { ${FIELDS} }
}`;

// ON CONFLICT DO NOTHING: a concurrent first request may have inserted the row already, in which
// case this returns null and we re-read.
const INSERT = `mutation InsertAppUser($privyUserId: String!) {
  insert_app_users_one(
    object: { privy_user_id: $privyUserId }
    on_conflict: { constraint: app_users_privy_user_id_key, update_columns: [] }
  ) { ${FIELDS} }
}`;

const UPDATE_IDENTITY = `mutation UpdateAppUserIdentity($id: uuid!, $walletAddress: String, $email: String) {
  update_app_users_by_pk(pk_columns: { id: $id }, _set: { wallet_address: $walletAddress, email: $email }) { ${FIELDS} }
}`;

export async function findAppUserByPrivyId(
  db: NhostClient,
  privyUserId: string,
): Promise<AppUser | null> {
  const data = await db.request<{ app_users: AppUserRow[] }>(FIND, { privyUserId });
  const row = data.app_users[0];
  return row ? toAppUser(row) : null;
}

/** Returns the app user for a verified Privy DID, creating it on first login. */
export async function ensureAppUser(db: NhostClient, privyUserId: string): Promise<AppUser> {
  const existing = await findAppUserByPrivyId(db, privyUserId);
  if (existing) return existing;

  const data = await db.request<{ insert_app_users_one: AppUserRow | null }>(INSERT, {
    privyUserId,
  });
  if (data.insert_app_users_one) return toAppUser(data.insert_app_users_one);

  const raced = await findAppUserByPrivyId(db, privyUserId);
  if (!raced) throw new Error("app_users row missing after insert conflict");
  return raced;
}

/**
 * Stores the Privy-verified wallet/email copy. `id` must be the session's own app user id.
 */
export async function updateAppUserIdentity(
  db: NhostClient,
  id: string,
  identity: { walletAddress: string | null; email: string | null },
): Promise<AppUser | null> {
  const data = await db.request<{ update_app_users_by_pk: AppUserRow | null }>(UPDATE_IDENTITY, {
    id,
    walletAddress: identity.walletAddress,
    email: identity.email,
  });
  return data.update_app_users_by_pk ? toAppUser(data.update_app_users_by_pk) : null;
}

const GET_BY_ID = `query GetAppUser($id: uuid!) {
  app_users_by_pk(id: $id) { ${FIELDS} }
}`;

const UPDATE_PROFILE = `mutation UpdateProfile($id: uuid!, $set: app_users_set_input!) {
  update_app_users_by_pk(pk_columns: { id: $id }, _set: $set) { ${FIELDS} }
}`;

export type ProfileWrite = {
  businessName?: string;
  reportingCurrency?: string;
  country?: string | null;
  /** Written whole: every tax column at once. */
  tax?: {
    enabled: boolean;
    name: string | null;
    rate: string | null;
    inclusive: boolean;
    registrationNo: string | null;
  };
  storeIcon?: string | null;
  acceptSwapTokens?: boolean;
};

/** `id` must be the session's own app user id. */
export async function getAppUserById(db: NhostClient, id: string): Promise<AppUser | null> {
  const data = await db.request<{ app_users_by_pk: AppUserRow | null }>(GET_BY_ID, { id });
  return data.app_users_by_pk ? toAppUser(data.app_users_by_pk) : null;
}

/** `id` must be the session's own app user id. Only profile columns can be written. */
export async function updateProfile(
  db: NhostClient,
  id: string,
  values: ProfileWrite,
): Promise<AppUser | null> {
  const set: Record<string, unknown> = {};
  if (values.businessName !== undefined) set.business_name = values.businessName;
  if (values.reportingCurrency !== undefined) set.reporting_currency = values.reportingCurrency;
  if (values.country !== undefined) set.country = values.country;
  if (values.tax) {
    set.tax_enabled = values.tax.enabled;
    set.tax_name = values.tax.name;
    set.tax_rate = values.tax.rate;
    set.tax_inclusive = values.tax.inclusive;
    set.tax_registration_no = values.tax.registrationNo;
  }
  if (values.storeIcon !== undefined) set.store_icon = values.storeIcon;
  if (values.acceptSwapTokens !== undefined) set.accept_swap_tokens = values.acceptSwapTokens;
  const data = await db.request<{ update_app_users_by_pk: AppUserRow | null }>(UPDATE_PROFILE, {
    id,
    set,
  });
  return data.update_app_users_by_pk ? toAppUser(data.update_app_users_by_pk) : null;
}
