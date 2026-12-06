import { ApiRequestError } from "./api";

/** Readable error text for a Details panel. Never contains secrets (client-side errors only). */
export function describeError(err: unknown): string {
  if (err instanceof ApiRequestError)
    return `${err.status} ${err.error.code}: ${err.error.message}`;
  if (err instanceof Error) {
    const extra =
      (err as { code?: unknown; cause?: unknown }).code ?? (err as { cause?: unknown }).cause;
    return `${err.name}: ${err.message}${extra ? ` (${String(extra)})` : ""}`;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** True when a wallet error looks like the user dismissed or rejected the Privy approval. */
export function isUserCancel(detail: string): boolean {
  return /reject|cancel|denied|closed/i.test(detail);
}

export function base64ToBytes(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
