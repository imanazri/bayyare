// Human names for the wallet a user signed in with (Privy's wallet_client_type). Display only.
import type { MeResponse } from "@shared/schemas/me";

const NAMES: Record<string, string> = {
  phantom: "Phantom",
  solflare: "Solflare",
  backpack: "Backpack",
  glow: "Glow",
  okx_wallet: "OKX Wallet",
  jupiter: "Jupiter",
};

/** "Phantom", "Solflare"… for external wallets; null for the Privy embedded wallet. */
export function externalWalletName(wallet: MeResponse["wallet"] | undefined): string | null {
  if (wallet?.kind !== "external") return null;
  const client = wallet.client?.toLowerCase() ?? "";
  return NAMES[client] ?? "your wallet app";
}
