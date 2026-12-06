/** Client-visible network label (VITE_SOLANA_NETWORK is one of the two allowed public env vars). */
export const CLIENT_NETWORK =
  (import.meta.env.VITE_SOLANA_NETWORK as string | undefined) ?? "devnet";

export function networkLabel(network: string): string {
  return `Solana ${network.charAt(0).toUpperCase()}${network.slice(1)}`;
}

/** Conspicuous test-network label. Hidden only on mainnet. */
export function DevnetBadge({ network = CLIENT_NETWORK }: { network?: string }) {
  if (network === "mainnet" || network === "mainnet-beta") return null;
  return (
    <span className="max-w-full rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 text-xs">
      {networkLabel(network)} · test tokens
    </span>
  );
}
