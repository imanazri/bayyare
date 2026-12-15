// Current-user summary: verified Privy identity + Solana wallet (embedded, or the external wallet
// the user signed in with) + balances of every accepted asset. Wallet address comes from Privy's API
// (trusted), never the client.
import type { PayAsset } from "@shared/domain";
import { baseUnitsToDecimalString } from "@shared/money/asset";
import type { MeResponse } from "@shared/schemas/me";
import type { SwapToken } from "@shared/swap-tokens";
import { address } from "@solana/kit";
import { createNhostClient, type NhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import {
  getPrivyUser,
  PrivyApiError,
  type PrivyCredentials,
  type PrivyUserSummary,
} from "../adapters/privy/users";
import { createRpc, type SolanaRpc } from "../adapters/solana/rpc";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { type PayConfig, payConfigFromEnv } from "./pay-config";
import { swapConfigFromEnv } from "./swap-config";
import { syncAppUserIdentity } from "./users";

export type MeDeps = {
  privy: PrivyCredentials;
  rpc: SolanaRpc;
  pay: PayConfig;
  /** Swap tokens customers can pay with here (swap-config). */
  swapTokens?: SwapToken[];
  db: NhostClient;
  /** Test hook. */
  getUser?: typeof getPrivyUser;
};

export function meDepsFromEnv(env: Env): MeDeps {
  const pay = payConfigFromEnv(env);
  return {
    privy: { appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET },
    rpc: createRpc(env.SOLANA_RPC_URL),
    pay,
    swapTokens: swapConfigFromEnv(env, pay).enabled,
    db: createNhostClient(nhostConfigFromEnv(env)),
  };
}

export async function getMe(deps: MeDeps, user: AuthedUser): Promise<MeResponse> {
  const privyUser = await loadPrivyUser(deps, user.privyUserId);
  // The identity sync doesn't change the response, so it runs alongside the balance lookup.
  const [me] = await Promise.all([
    withBalances(deps, privyUser),
    syncAppUserIdentity(deps.db, user, {
      walletAddress: privyUser.solanaWalletAddress,
      email: privyUser.email,
    }),
  ]);
  return me;
}

async function loadPrivyUser(deps: MeDeps, privyUserId: string) {
  try {
    return await (deps.getUser ?? getPrivyUser)(privyUserId, deps.privy);
  } catch (err) {
    console.warn("Privy user lookup failed:", (err as Error).message);
    if (err instanceof PrivyApiError && err.status === 404) {
      throw new AppError(401, "invalid_token", "User not found. Please sign in again.");
    }
    throw new AppError(
      503,
      "identity_unavailable",
      "Could not load your account. Try again shortly.",
    );
  }
}

async function withBalances(deps: MeDeps, user: PrivyUserSummary): Promise<MeResponse> {
  const base = {
    privyUserId: user.privyUserId,
    email: user.email,
    payAssets: deps.pay.enabled,
    swapTokens: deps.swapTokens ?? [],
  };
  if (!user.solanaWalletAddress) return { ...base, wallet: null, balances: null };

  let balances: MeResponse["balances"] = null;
  try {
    balances = await walletBalances(deps, user.solanaWalletAddress);
  } catch (err) {
    // Balances are best-effort for display; identity/wallet still return.
    console.warn("Balance lookup failed:", (err as Error).message);
  }

  return {
    ...base,
    wallet: {
      address: user.solanaWalletAddress,
      network: deps.pay.network,
      kind: user.solanaWalletKind ?? "embedded",
      client: user.solanaWalletClient,
    },
    balances,
  };
}

/** SOL plus every enabled SPL token, summed across the owner's token accounts. `confirmed` is fine for display. */
async function walletBalances(
  deps: MeDeps,
  owner: string,
): Promise<Partial<Record<PayAsset, string>>> {
  const ownerAddress = address(owner);
  const spl = Object.entries(deps.pay.mints) as [PayAsset, string][];
  const [lamports, ...tokens] = await Promise.all([
    deps.rpc.getBalance(ownerAddress, { commitment: "confirmed" }).send(),
    ...spl.map(([, mint]) =>
      deps.rpc
        .getTokenAccountsByOwner(
          ownerAddress,
          { mint: address(mint) },
          { encoding: "jsonParsed", commitment: "confirmed" },
        )
        .send(),
    ),
  ]);
  const out: Partial<Record<PayAsset, string>> = {};
  if (deps.pay.enabled.includes("SOL")) out.SOL = baseUnitsToDecimalString(lamports.value, "SOL");
  spl.forEach(([asset], i) => {
    let units = 0n;
    for (const { account } of tokens[i]?.value ?? []) {
      const amount = (account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } })
        .parsed?.info?.tokenAmount?.amount;
      if (amount !== undefined) units += BigInt(amount);
    }
    out[asset] = baseUnitsToDecimalString(units, asset);
  });
  return out;
}
