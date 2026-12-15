import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { InvalidPrivyTokenError, verifyPrivyAccessToken } from "./verify-token";

const APP_ID = "app_test_123";
let privateKey: CryptoKey;
let keySet: ReturnType<typeof createLocalJWKSet>;
let otherPrivateKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  keySet = createLocalJWKSet({ keys: [jwk] });
  otherPrivateKey = (await generateKeyPair("ES256")).privateKey;
});

function token(
  overrides: { iss?: string; aud?: string; sub?: string; exp?: number; key?: CryptoKey } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ sid: "sess_1" })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setIssuer(overrides.iss ?? "privy.io")
    .setAudience(overrides.aud ?? APP_ID)
    .setSubject(overrides.sub ?? "did:privy:user1")
    .setIssuedAt(now - 10)
    .setExpirationTime(overrides.exp ?? now + 3600)
    .sign(overrides.key ?? privateKey);
}

describe("verifyPrivyAccessToken", () => {
  it("accepts a valid Privy token and returns the DID and session", async () => {
    const claims = await verifyPrivyAccessToken(await token(), APP_ID, keySet);
    expect(claims).toMatchObject({ privyUserId: "did:privy:user1", sessionId: "sess_1" });
  });

  it.each([
    ["wrong audience (another app)", { aud: "someone-elses-app" }],
    ["wrong issuer", { iss: "evil.example" }],
    ["expired", { exp: Math.floor(Date.now() / 1000) - 60 }],
    ["non-Privy subject", { sub: "user1" }],
  ])("rejects %s", async (_label, overrides) => {
    await expect(
      verifyPrivyAccessToken(await token(overrides), APP_ID, keySet),
    ).rejects.toBeInstanceOf(InvalidPrivyTokenError);
  });

  it("rejects a token signed by a different key", async () => {
    await expect(
      verifyPrivyAccessToken(await token({ key: otherPrivateKey }), APP_ID, keySet),
    ).rejects.toBeInstanceOf(InvalidPrivyTokenError);
  });

  it("rejects garbage and missing app id", async () => {
    await expect(verifyPrivyAccessToken("not.a.jwt", APP_ID, keySet)).rejects.toBeInstanceOf(
      InvalidPrivyTokenError,
    );
    await expect(verifyPrivyAccessToken(await token(), "", keySet)).rejects.toBeInstanceOf(
      InvalidPrivyTokenError,
    );
  });
});
