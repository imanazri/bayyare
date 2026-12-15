import { exports } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetUserMemo } from "../services/users";

// Must match vitest.config.ts placeholder bindings.
const APP_ID = "test-privy-app-id";
const RPC_URL = "https://solana.test";
const NHOST_URL = "https://nhost.test/v1/graphql";
const ADMIN_SECRET = "test-admin-secret";
const WALLET = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";

let privateKey: CryptoKey;
let jwks: { keys: unknown[] };
let privyUserBody: unknown;

// Minimal in-memory stand-in for Hasura's app_users operations.
type Row = {
  id: string;
  privy_user_id: string;
  wallet_address: string | null;
  email: string | null;
};
let users: Row[];
let nhostDown: boolean;
let nhostOps: string[];
async function fakeHasura(req: Request): Promise<Response> {
  if (req.headers.get("x-hasura-admin-secret") !== ADMIN_SECRET) return json({ errors: [{}] });
  if (nhostDown) return new Response("down", { status: 503 });
  const { query, variables } = (await req.json()) as {
    query: string;
    variables: Record<string, string | null>;
  };
  const full = (r: Row) => ({
    ...r,
    business_name: null,
    reporting_currency: "usd",
  });
  const op = /^(query|mutation) (\w+)/.exec(query)?.[2] ?? "?";
  nhostOps.push(op);
  if (op === "FindAppUser") {
    return json({
      data: { app_users: users.filter((u) => u.privy_user_id === variables.privyUserId).map(full) },
    });
  }
  if (op === "InsertAppUser") {
    const row: Row = {
      id: crypto.randomUUID(),
      privy_user_id: String(variables.privyUserId),
      wallet_address: null,
      email: null,
    };
    users.push(row);
    return json({ data: { insert_app_users_one: full(row) } });
  }
  if (op === "UpdateAppUserIdentity") {
    const row = users.find((u) => u.id === variables.id);
    if (row)
      Object.assign(row, { wallet_address: variables.walletAddress, email: variables.email });
    return json({ data: { update_app_users_by_pk: row ? full(row) : null } });
  }
  return json({ errors: [{ extensions: { code: "validation-failed" } }] });
}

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
  resetUserMemo();
  users = [];
  nhostDown = false;
  nhostOps = [];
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
    if (req.url === NHOST_URL) return fakeHasura(req);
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
        kind: "embedded",
        client: "privy",
      },
      // The fake RPC reports the same token balance for every mint.
      balances: { SOL: "1.500000000", USDC: "2000.000000", MYRC: "2000.000000" },
      // Tests bind a fake MYRC_MINT, so MYRC is offered.
      payAssets: ["USDC", "SOL", "MYRC"],
      // …and one Devnet swap pool (DEVNET_SWAP_TOKENS in vitest.config.ts).
      swapTokens: ["JUP"],
    });
  });

  it("creates the app user on first call and stores the Privy wallet/email copy", async () => {
    const auth = { authorization: `Bearer ${await token()}` };
    expect((await getMe(auth)).status).toBe(200);
    expect(users).toEqual([
      {
        id: expect.any(String),
        privy_user_id: "did:privy:alice",
        wallet_address: WALLET,
        email: "alice@example.com",
      },
    ]);
    expect(nhostOps).toEqual(["FindAppUser", "InsertAppUser", "UpdateAppUserIdentity"]);

    // Second call in the same isolate: the user is memoised (with the synced wallet/email), so no
    // lookup, no insert and no redundant update.
    nhostOps = [];
    expect((await getMe(auth)).status).toBe(200);
    expect(users).toHaveLength(1);
    expect(nhostOps).toEqual([]);

    // A cold isolate looks the row up again and still finds nothing to sync.
    resetUserMemo();
    expect((await getMe(auth)).status).toBe(200);
    expect(users).toHaveLength(1);
    expect(nhostOps).toEqual(["FindAppUser"]);
  });

  it("maps different Privy users to different app users", async () => {
    await getMe({ authorization: `Bearer ${await token("did:privy:alice")}` });
    privyUserBody = { id: "did:privy:bob", linked_accounts: [] };
    await getMe({ authorization: `Bearer ${await token("did:privy:bob")}` });
    expect(users.map((u) => u.privy_user_id)).toEqual(["did:privy:alice", "did:privy:bob"]);
    expect(users[0]?.id).not.toBe(users[1]?.id);
  });

  it("503 without leaking details when Nhost is unavailable", async () => {
    nhostDown = true;
    const res = await getMe({ authorization: `Bearer ${await token()}` });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: {
        code: "account_unavailable",
        message: "Could not load your account. Try again shortly.",
      },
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
