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

/** Keeps the stored wallet/email copy in sync with Privy (the trusted source). Best effort. */
export async function syncAppUserIdentity(
  db: NhostClient,
  user: Pick<AuthedUser, "userId" | "walletAddress" | "email">,
  identity: { walletAddress: string | null; email: string | null },
): Promise<void> {
  // Never clear a stored wallet just because Privy is still provisioning one.
  const walletAddress = identity.walletAddress ?? user.walletAddress;
  const email = identity.email ?? user.email;
  if (walletAddress === user.walletAddress && email === user.email) return;
  try {
    await updateAppUserIdentity(db, user.userId, { walletAddress, email });
  } catch (err) {
    console.warn("app user identity sync failed:", (err as Error).message);
  }
}
