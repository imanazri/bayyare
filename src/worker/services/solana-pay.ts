// Solana Pay transfer requests (https://docs.solanapay.com/spec#transfer-request): the QR a
// customer scans. Their wallet builds and sends the transfer itself, adding our random `reference`
// as a read-only key so getSignaturesForAddress(reference) finds it. Nothing is signed here.
import { getAddressDecoder } from "@solana/kit";

/**
 * Fresh payment reference: 32 random bytes as a Solana address. It is only ever a read-only,
 * non-signer account key (Solana Pay convention), so it needn't be a keypair or on-curve.
 */
export function newReference(): string {
  return getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)));
}

export function explorerUrl(sig: string, network: string): string {
  // Mainnet is the explorer's default; SOLANA_NETWORK may spell it either way.
  const cluster = network === "mainnet" || network === "mainnet-beta" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${sig}${cluster}`;
}

/** "12.500000" → "12.5", "3.000" → "3". The spec allows no exponent and no trailing dot. */
export function trimAmount(decimal: string): string {
  if (!decimal.includes(".")) return decimal;
  return decimal.replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * solana:<recipient>?amount=…&spl-token=<mint>&reference=…&label=…&message=…
 * `mint` null = native SOL. `amount` is a decimal string at most the asset's decimals.
 */
export function transferRequestUrl(input: {
  recipient: string;
  amount: string;
  mint: string | null;
  reference: string;
  label: string;
  message: string;
}): string {
  const params = new URLSearchParams();
  params.set("amount", trimAmount(input.amount));
  if (input.mint) params.set("spl-token", input.mint);
  params.set("reference", input.reference);
  params.set("label", input.label);
  params.set("message", input.message);
  // URLSearchParams encodes spaces as "+"; the spec expects percent-encoding.
  return `solana:${input.recipient}?${params.toString().replace(/\+/g, "%20")}`;
}
