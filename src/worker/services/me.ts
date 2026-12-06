// Current-user summary for the Phase 0 login spike: verified Privy identity + embedded Solana
// wallet + Devnet balances. Wallet address comes from Privy's API (trusted), never the client.
import { USDC_DECIMALS } from "@shared/domain";
import { Decimal } from "@shared/money/decimal";
import { usdcBaseUnitsToDecimalString } from "@shared/money/usdc";
import type { MeResponse } from "@shared/schemas/me";
import { createNhostClient, type NhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import {
  getPrivyUser,
  PrivyApiError,
  type PrivyCredentials,
  type PrivyUserSummary,
} from "../adapters/privy/users";
import { createRpc, getWalletBalances, type SolanaRpc } from "../adapters/solana/rpc";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { syncAppUserIdentity } from "./users";

export type MeDeps = {
  privy: PrivyCredentials;
  rpc: SolanaRpc;
  network: string;
  usdcMint: string;
  db: NhostClient;
  /** Test hook. */
  getUser?: typeof getPrivyUser;
};

export function meDepsFromEnv(env: Env): MeDeps {
  if ((env.USDC_DECIMALS as string) !== String(USDC_DECIMALS)) {
    throw new AppError(500, "misconfigured", "USDC_DECIMALS does not match the app's USDC model");
  }
  return {
    privy: { appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET },
    rpc: createRpc(env.SOLANA_RPC_URL),
    network: env.SOLANA_NETWORK,
    usdcMint: env.USDC_MINT,
    db: createNhostClient(nhostConfigFromEnv(env)),
  };
}

const LAMPORTS_PER_SOL = new Decimal(1_000_000_000);

export async function getMe(deps: MeDeps, user: AuthedUser): Promise<MeResponse> {
  const privyUser = await loadPrivyUser(deps, user.privyUserId);
  await syncAppUserIdentity(deps.db, user, {
    walletAddress: privyUser.solanaWalletAddress,
    email: privyUser.email,
  });
  return withBalances(deps, privyUser);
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
  if (!user.solanaWalletAddress) {
    return { privyUserId: user.privyUserId, email: user.email, wallet: null };
  }

  let balances: MeResponse["balances"] = null;
  try {
    const b = await getWalletBalances(deps.rpc, user.solanaWalletAddress, deps.usdcMint);
    balances = {
      sol: new Decimal(b.lamports.toString()).div(LAMPORTS_PER_SOL).toFixed(),
      usdc: usdcBaseUnitsToDecimalString(b.tokenBaseUnits),
      usdcBaseUnits: b.tokenBaseUnits.toString(),
    };
  } catch (err) {
    // Balances are best-effort for display; identity/wallet still return.
    console.warn("Balance lookup failed:", (err as Error).message);
  }

  return {
    privyUserId: user.privyUserId,
    email: user.email,
    wallet: { address: user.solanaWalletAddress, network: deps.network, usdcMint: deps.usdcMint },
    balances,
  };
}
