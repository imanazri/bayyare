/** Client-visible cluster (VITE_SOLANA_NETWORK is one of the two allowed public env vars). */
export const CLIENT_NETWORK =
  (import.meta.env.VITE_SOLANA_NETWORK as string | undefined) ?? "devnet";

/**
 * The chain name users see next to USDC amounts and destinations: "Solana". The cluster
 * (devnet) is deliberately not shown in the UI (user decision, docs/decisions.md 2026-12-10);
 * it still drives signing and verification.
 */
export const NETWORK_NAME = "Solana";
