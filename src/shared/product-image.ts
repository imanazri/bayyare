// Product photos travel as data URLs: the browser shrinks a picture to a small square, and the
// Worker stores the string. Only raster formats whose bytes match the declared type are accepted
// (never SVG, which can carry script).

export const PRODUCT_IMAGE = {
  /** The editor crops to a square this many pixels wide. */
  size: 384,
  /** Longest data URL the API and the DB accept (about 146 KB of image). */
  maxChars: 200_000,
  mimes: ["image/webp", "image/jpeg", "image/png"] as const,
} as const;

export type ProductImageMime = (typeof PRODUCT_IMAGE.mimes)[number];

const DATA_URL = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/;

function startsWith(bytes: Uint8Array, sig: readonly number[], at = 0): boolean {
  return sig.every((b, i) => bytes[at + i] === b);
}

/** The first bytes of a base64 payload (enough for a file signature). */
function head(base64: string): Uint8Array | null {
  try {
    const bin = atob(base64.slice(0, 24));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * The image type of a product-photo data URL, or null when it isn't one we accept: wrong shape,
 * too long, or bytes that don't match the declared type.
 */
export function productImageMime(value: string): ProductImageMime | null {
  if (value.length > PRODUCT_IMAGE.maxChars) return null;
  const m = DATA_URL.exec(value);
  const mime = m?.[1] as ProductImageMime | undefined;
  const payload = m?.[2];
  if (!mime || !payload || payload.length % 4 !== 0) return null;
  const bytes = head(payload);
  if (!bytes) return null;
  const ok =
    mime === "image/jpeg"
      ? startsWith(bytes, [0xff, 0xd8, 0xff])
      : mime === "image/png"
        ? startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        : startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
          startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
  return ok ? mime : null;
}
