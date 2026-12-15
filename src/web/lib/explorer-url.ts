/**
 * Pure explorer URL building (no React, no env), so it unit-tests in workerd. The per-device
 * preference and the client's cluster default live in `explorer.ts`.
 */
export type Explorer = "solana" | "solscan";

export const EXPLORERS: ReadonlyArray<{ value: Explorer; label: string }> = [
  { value: "solana", label: "Solana Explorer" },
  { value: "solscan", label: "Solscan" },
];

export const EXPLORER_NAME: Record<Explorer, string> = {
  solana: "Solana Explorer",
  solscan: "Solscan",
};

/** Each explorer's logo, shown beside the choice and before its links. */
export const EXPLORER_LOGO: Record<Explorer, string> = {
  solana: "/tokens/solana.svg",
  solscan: "/brand/solscan.png",
};

/** Explorer URL for a transaction signature or a wallet / account address on the given cluster. */
export function explorerUrl(
  explorer: Explorer,
  kind: "tx" | "address",
  id: string,
  network: string,
): string {
  // Both explorers take `?cluster=devnet|testnet`; mainnet is the default and has no parameter.
  const cluster = network === "mainnet-beta" || network === "mainnet" ? "" : `?cluster=${network}`;
  const path = explorer === "solscan" ? (kind === "tx" ? "tx" : "account") : kind;
  const host = explorer === "solscan" ? "https://solscan.io" : "https://explorer.solana.com";
  return `${host}/${path}/${encodeURIComponent(id)}${cluster}`;
}
