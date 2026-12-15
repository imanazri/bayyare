// App-user mapping: verified Privy DID → internal app_users row (created on first login).
import { type AppUser, ensureAppUser, updateAppUserIdentity } from "../adapters/nhost/app-users";
import { type NhostClient, NhostError } from "../adapters/nhost/client";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";

function unavailable(err: unknown): never {
  if (err instanceof NhostError) console.warn("Nhost:", err.message);
  else console.warn("Nhost: unexpected failure", (err as Error).name);
  throw new AppError(503, "account_unavailable", "Could not load your account. Try again shortly.");
}

export async function resolveAppUser(db: NhostClient, privyUserId: string): Promise<AppUser> {
  try {
    return await ensureAppUser(db, privyUserId);
  } catch (err) {
    unavailable(err);
  }
}

// Per-isolate memo of verified Privy DID → app user, so authenticated requests skip a Hasura round
// trip. Keyed by the DID from a verified token, so it can never hand one user another's id.
// The DID → id mapping never changes; the TTL only bounds how long a deleted row (manual cleanup)
// or a wallet/email written by another isolate can go unnoticed here. Wallet/email are only used by
// /api/me to decide whether to sync them, which then updates this memo.
const USER_MEMO_MS = 5 * 60 * 1000;
const MAX_USER_MEMO_ENTRIES = 1000;
const userMemo = new Map<string, { user: AuthedUser; expiresAt: number }>();

/** resolveAppUser, reusing a recent lookup in this isolate. */
export async function resolveAuthedUser(
  db: NhostClient,
  privyUserId: string,
  now: number = Date.now(),
): Promise<AuthedUser> {
  const memo = userMemo.get(privyUserId);
  if (memo && memo.expiresAt > now) return memo.user;
  const row = await resolveAppUser(db, privyUserId);
  const user: AuthedUser = {
    userId: row.id,
    privyUserId: row.privyUserId,
    walletAddress: row.walletAddress,
    email: row.email,
  };
  remember(user, now);
  return user;
}

function remember(user: AuthedUser, now: number = Date.now()) {
  if (userMemo.size >= MAX_USER_MEMO_ENTRIES) userMemo.clear();
  userMemo.set(user.privyUserId, { user, expiresAt: now + USER_MEMO_MS });
}

/** Test hook: forget every memoised user (tests reuse DIDs with fresh ids). */
export function resetUserMemo() {
  userMemo.clear();
}

/** Keeps the stored wallet/email copy in sync with Privy (the trusted source). Best effort. */
export async function syncAppUserIdentity(
  db: NhostClient,
  user: AuthedUser,
  identity: { walletAddress: string | null; email: string | null },
): Promise<void> {
  // Never clear a stored wallet just because Privy is still provisioning one.
  const walletAddress = identity.walletAddress ?? user.walletAddress;
  const email = identity.email ?? user.email;
  if (walletAddress === user.walletAddress && email === user.email) return;
  try {
    await updateAppUserIdentity(db, user.userId, { walletAddress, email });
    remember({ ...user, walletAddress, email });
  } catch (err) {
    console.warn("app user identity sync failed:", (err as Error).message);
  }
}
