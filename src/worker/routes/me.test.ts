import { exports } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Must match vitest.config.ts placeholder bindings.
const APP_ID = "test-privy-app-id";
const RPC_URL = "https://solana.test";
const WALLET = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";

let privateKey: CryptoKey;
let jwks: { keys: unknown[] };
let privyUserBody: unknown;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  jwks = {
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: "test-kid", alg: "ES256", use: "sig" }],
  };
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  privyUserBody = {
    id: "did:privy:alice",
    linked_accounts: [
      { type: "google_oauth", email: "alice@example.com" },
      { type: "wallet", chain_type: "solana", wallet_client_type: "privy", address: WALLET },
    ],
  };
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url);
    if (url.hostname === "auth.privy.io" && url.pathname === `/api/v1/apps/${APP_ID}/jwks.json`) {
      return json(jwks);
    }
    if (url.hostname === "api.privy.io" && url.pathname.startsWith("/v1/users/")) {
      return json(privyUserBody);
    }
    if (req.url.startsWith(RPC_URL)) {
      const body = (await req.json()) as { id: number; method: string };
      const result =
        body.method === "getBalance"
          ? { context: { slot: 1 }, value: 1_500_000_000 }
          : {
              context: { slot: 1 },
              value: [
                {
                  pubkey: "Ata1111111111111111111111111111111111111111",
                  account: {
                    data: {
                      parsed: { info: { tokenAmount: { amount: "2000000000", decimals: 6 } } },
                    },
                  },
                },
              ],
            };
      return json({ jsonrpc: "2.0", id: body.id, result });
    }
    return new Response("unexpected outbound fetch", { status: 500 });
  });
});
afterEach(() => fetchSpy.mockRestore());

async function token(sub = "did:privy:alice", aud = APP_ID) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ sid: "s1" })
    .setProtectedHeader({ alg: "ES256", kid: "test-kid" })
    .setIssuer("privy.io")
    .setAudience(aud)
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}

const getMe = (headers: Record<string, string> = {}) =>
  exports.default.fetch("https://example.com/api/me", { headers });

describe("GET /api/me", () => {
  it("401 without a token", async () => {
    const res = await getMe();
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "unauthenticated" } });
  });

  it("401 for a token issued for another Privy app", async () => {
    const res = await getMe({
      authorization: `Bearer ${await token("did:privy:alice", "other-app")}`,
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_token" } });
  });

  it("returns the verified identity, embedded wallet and balances as decimal strings", async () => {
    const res = await getMe({ authorization: `Bearer ${await token()}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      privyUserId: "did:privy:alice",
      email: "alice@example.com",
      wallet: {
        address: WALLET,
        network: "devnet",
        usdcMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      },
      balances: { sol: "1.5", usdc: "2000.000000", usdcBaseUnits: "2000000000" },
    });
  });

  it("returns wallet: null while Privy is still creating the wallet", async () => {
    privyUserBody = {
      id: "did:privy:alice",
      linked_accounts: [{ type: "google_oauth", email: "a@b.co" }],
    };
    const res = await getMe({ authorization: `Bearer ${await token()}` });
    expect(await res.json()).toMatchObject({ wallet: null });
  });
});
