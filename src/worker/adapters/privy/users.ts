// Privy server API: user lookup — https://docs.privy.io/api-reference/users/get
// Auth: Basic base64(appId:appSecret) + `privy-app-id` header. Our secret is READ-ONLY by design.
import { z } from "zod";

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
export type PrivyCredentials = { appId: string; appSecret: string };

export class PrivyApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PrivyApiError";
  }
}

const linkedAccountSchema = z
  .object({
    type: z.string(),
    address: z.string().optional(),
    chain_type: z.string().optional(),
    wallet_client_type: z.string().optional(),
    connector_type: z.string().optional(),
    email: z.string().optional(),
  })
  .loose();

const userSchema = z
  .object({ id: z.string(), linked_accounts: z.array(linkedAccountSchema) })
  .loose();

export type SolanaWalletKind = "embedded" | "external";

export type PrivyUserSummary = {
  privyUserId: string;
  /**
   * The user's Solana wallet: the Privy embedded wallet when there is one, else the external
   * wallet they signed in with (linked by Privy through a Sign-In With Solana signature). Null
   * until the client SDK has created the embedded wallet for an email/Google user.
   */
  solanaWalletAddress: string | null;
  /** Null when there's no wallet yet. */
  solanaWalletKind: SolanaWalletKind | null;
  /** Privy's wallet_client_type, e.g. "privy", "phantom", "solflare". Display only. */
  solanaWalletClient: string | null;
  email: string | null;
};

export async function getPrivyUser(
  privyUserId: string,
  creds: PrivyCredentials,
  fetchFn: FetchFn = fetch,
): Promise<PrivyUserSummary> {
  let res: Response;
  try {
    res = await fetchFn(`https://api.privy.io/v1/users/${encodeURIComponent(privyUserId)}`, {
      headers: {
        authorization: `Basic ${btoa(`${creds.appId}:${creds.appSecret}`)}`,
        "privy-app-id": creds.appId,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    throw new PrivyApiError(`Privy request failed: ${(err as Error).message}`, 0);
  }
  if (!res.ok) throw new PrivyApiError(`Privy API ${res.status}`, res.status);

  const parsed = userSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new PrivyApiError("Unexpected Privy user shape", 0);

  const accounts = parsed.data.linked_accounts;
  const solana = accounts.filter(
    (a) => a.type === "wallet" && a.chain_type === "solana" && typeof a.address === "string",
  );
  // Embedded first, so an email/Google user who later links Phantom keeps the same business
  // wallet. Wallet-login users have no embedded wallet (createOnLogin: users-without-wallets).
  const embedded = solana.find((a) => a.wallet_client_type === "privy");
  const wallet = embedded ?? solana[0];
  const email =
    accounts.find((a) => a.type === "google_oauth" && a.email)?.email ??
    accounts.find((a) => a.type === "email" && a.address)?.address ??
    null;

  return {
    privyUserId: parsed.data.id,
    solanaWalletAddress: wallet?.address ?? null,
    solanaWalletKind: wallet ? (wallet === embedded ? "embedded" : "external") : null,
    solanaWalletClient: wallet?.wallet_client_type ?? null,
    email,
  };
}
