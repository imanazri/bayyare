// Privy access-token verification — docs/PLAN.md §10.
// Docs (checked 2026-12-06): https://docs.privy.io/authentication/user-authentication/access-tokens
//   ES256 JWT · iss "privy.io" · aud = Privy app ID · sub = Privy DID · sid = session · exp ≈ 1h.
// Keys come from the app's JWKS so Privy key rotation needs no redeploy. No app secret needed.
import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";

export type PrivyTokenClaims = {
  /** Privy DID, e.g. "did:privy:abc…". Stable per user. */
  privyUserId: string;
  sessionId: string | null;
  /** Unix seconds. */
  expiresAt: number;
};

export class InvalidPrivyTokenError extends Error {
  constructor(reason: string) {
    super(`Invalid Privy access token: ${reason}`);
    this.name = "InvalidPrivyTokenError";
  }
}

// One remote key set per app per isolate; jose caches keys and refetches on unknown `kid`.
const remoteKeySets = new Map<string, JWTVerifyGetKey>();

export function privyJwksUrl(appId: string): string {
  return `https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}/jwks.json`;
}

function keySetFor(appId: string): JWTVerifyGetKey {
  let keySet = remoteKeySets.get(appId);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(privyJwksUrl(appId)), {
      cacheMaxAge: 10 * 60 * 1000,
      timeoutDuration: 5_000,
    });
    remoteKeySets.set(appId, keySet);
  }
  return keySet;
}

export async function verifyPrivyAccessToken(
  token: string,
  appId: string,
  /** Test hook: supply a local key set instead of fetching Privy's JWKS. */
  keySet: JWTVerifyGetKey = keySetFor(appId),
): Promise<PrivyTokenClaims> {
  if (!appId) throw new InvalidPrivyTokenError("server has no PRIVY_APP_ID configured");
  try {
    const { payload } = await jwtVerify(token, keySet, {
      issuer: "privy.io",
      audience: appId,
      algorithms: ["ES256"],
      requiredClaims: ["sub", "exp", "iat"],
    });
    if (typeof payload.sub !== "string" || !payload.sub.startsWith("did:privy:")) {
      throw new InvalidPrivyTokenError("unexpected subject");
    }
    return {
      privyUserId: payload.sub,
      sessionId: typeof payload.sid === "string" ? payload.sid : null,
      expiresAt: payload.exp as number,
    };
  } catch (err) {
    if (err instanceof InvalidPrivyTokenError) throw err;
    // Collapse jose's detailed reasons; never echo token contents.
    throw new InvalidPrivyTokenError((err as { code?: string }).code ?? "verification failed");
  }
}
