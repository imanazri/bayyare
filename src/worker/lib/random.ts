// Unbiased randomness for the draw and for unguessable tokens (WebCrypto).

/** Uniform integer in [0, maxExclusive), by rejection sampling over 32-bit values. */
export function cryptoRandInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 2 ** 32) {
    throw new RangeError("maxExclusive must be an integer in [1, 2^32]");
  }
  const limit = 2 ** 32 - (2 ** 32 % maxExclusive);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const v = buf[0] as number;
    if (v < limit) return v % maxExclusive;
  }
}

/** 32 random bytes as base64url without padding: 43 characters, 256 bits. */
export function newPublicToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
