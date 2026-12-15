// Reads Privy's own storage before Privy has started, so a returning merchant's app (and its data)
// doesn't wait for the SDK to boot. Keys and format checked against @privy-io/js-sdk-core as
// bundled with @privy-io/react-auth 3.52: localStorage values are JSON; tokens live under
// `privy:token` / `privy:refresh_token`, or `privy:<id>:token` / `privy:<id>:refresh_token` where
// `<id>` is the JSON string in `privy:active-user`. If Privy renames these, both helpers just
// answer "don't know" and the app waits for Privy as before.

/** The keys holding the active user's access token and refresh token (legacy keys too). */
function tokenKeys(kind: "token" | "refresh_token"): string[] {
  const keys = [`privy:${kind}`];
  const active = readJson(localStorage.getItem("privy:active-user"));
  if (typeof active === "string" && active) keys.unshift(`privy:${active}:${kind}`);
  return keys;
}

function readJson(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Whether Privy might restore a sign-in on this device. Privy can only restore one from a token
 * kept in localStorage (or, with its cookie option, a `privy-session` cookie). False means the
 * visitor is signed out for sure, so the landing can render before Privy finishes starting. If
 * Privy renames these, a returning user sees the landing for a moment before the app.
 */
export function mightBeSignedIn(): boolean {
  try {
    for (const key of [...tokenKeys("token"), ...tokenKeys("refresh_token")]) {
      if (localStorage.getItem(key) !== null) return true;
    }
  } catch {
    // Storage blocked: fall through to the cookie.
  }
  return typeof document !== "undefined" && /(?:^|;\s*)privy-session=/.test(document.cookie);
}

/** Seconds of life a stored token must have left to be used (Privy itself refreshes at 30). */
const MIN_TOKEN_LIFE_SECONDS = 60;

/**
 * The access token Privy stored at the last visit, while it has at least a minute left; else null.
 * Lets a returning merchant's first API calls go out before Privy has started (lib/useApi.ts).
 * It's the same token Privy's `getAccessToken` would return, and the Worker verifies it in full,
 * so this only skips a wait. Not used once Privy is ready: Privy then owns refresh and sign-out.
 */
export function storedAccessToken(nowMs: number = Date.now()): string | null {
  try {
    for (const key of tokenKeys("token")) {
      const token = readJson(localStorage.getItem(key));
      if (typeof token !== "string") continue;
      const exp = jwtExpiry(token);
      if (exp !== null && exp - nowMs / 1000 > MIN_TOKEN_LIFE_SECONDS) return token;
    }
  } catch {
    // Storage blocked: wait for Privy.
  }
  return null;
}

/** A JWT's `exp` (unix seconds), read without verifying it; null if it has none or won't parse. */
export function jwtExpiry(token: string): number | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}
