// app.app_users operations. Rows are keyed by the verified Privy DID; snake_case → camelCase here.
import type { NhostClient } from "./client";

export type AppUser = {
  id: string;
  privyUserId: string;
  walletAddress: string | null;
  email: string | null;
  businessName: string | null;
  billingDetails: Record<string, unknown>;
  reportingCurrency: string;
};

type AppUserRow = {
  id: string;
  privy_user_id: string;
  wallet_address: string | null;
  email: string | null;
  business_name: string | null;
  billing_details: Record<string, unknown> | null;
  reporting_currency: string;
};

const FIELDS =
  "id privy_user_id wallet_address email business_name billing_details reporting_currency";

const toAppUser = (r: AppUserRow): AppUser => ({
  id: r.id,
  privyUserId: r.privy_user_id,
  walletAddress: r.wallet_address,
  email: r.email,
  businessName: r.business_name,
  billingDetails: r.billing_details ?? {},
  reportingCurrency: r.reporting_currency,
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
  billingDetails?: Record<string, unknown>;
  reportingCurrency?: string;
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
  if (values.billingDetails !== undefined) set.billing_details = values.billingDetails;
  if (values.reportingCurrency !== undefined) set.reporting_currency = values.reportingCurrency;
  const data = await db.request<{ update_app_users_by_pk: AppUserRow | null }>(UPDATE_PROFILE, {
    id,
    set,
  });
  return data.update_app_users_by_pk ? toAppUser(data.update_app_users_by_pk) : null;
}
