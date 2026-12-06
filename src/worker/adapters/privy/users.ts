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

export type PrivyUserSummary = {
  privyUserId: string;
  /** Privy embedded Solana wallet (user-owned). Null until the client SDK has created it. */
  solanaWalletAddress: string | null;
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
  const embeddedSolana = accounts.find(
    (a) =>
      a.type === "wallet" &&
      a.chain_type === "solana" &&
      a.wallet_client_type === "privy" &&
      typeof a.address === "string",
  );
  const email =
    accounts.find((a) => a.type === "google_oauth" && a.email)?.email ??
    accounts.find((a) => a.type === "email" && a.address)?.address ??
    null;

  return {
    privyUserId: parsed.data.id,
    solanaWalletAddress: embeddedSolana?.address ?? null,
    email,
  };
}
