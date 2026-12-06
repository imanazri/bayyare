// Test harness for route tests in workerd: signs Privy-style tokens against a local JWKS and
// routes outbound fetches to per-test fakes (Privy JWKS, Hasura by operation name, CoinGecko).
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vitest";

export const APP_ID = "test-privy-app-id"; // matches vitest.config.ts
export const NHOST_URL = "https://nhost.test/v1/graphql";
const ADMIN_SECRET = "test-admin-secret";

export type GraphQLCall = { op: string; query: string; variables: Record<string, unknown> };
export type HasuraHandler = (call: GraphQLCall) => unknown;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// One signing key per test file: the auth middleware caches the JWKS per isolate, so a fresh key
// per test would fail verification after the first one.
let keyMaterial: Promise<{ privateKey: CryptoKey; jwks: { keys: unknown[] } }> | undefined;
function getKeys() {
  keyMaterial ??= generateKeyPair("ES256").then(async (pair) => ({
    privateKey: pair.privateKey,
    jwks: { keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k", alg: "ES256", use: "sig" }] },
  }));
  return keyMaterial;
}

export async function createHarness() {
  const { privateKey, jwks } = await getKeys();
  const calls: GraphQLCall[] = [];
  /** USDC prices per currency as decimal strings; null = CoinGecko down. */
  const market: { prices: Record<string, string> | null; updatedAt: () => number } = {
    prices: { usd: "1.0001", eur: "0.92", jpy: "150.5", myr: "4.4" },
    updatedAt: () => Math.floor(Date.now() / 1000) - 10,
  };
  let rpcHandler: ((method: string, params: unknown[]) => unknown) | undefined;
  let handlers: Record<string, HasuraHandler> = {};

  /** App users by DID → stable ids, so requireAuth resolves without per-test setup. */
  const users = new Map<string, string>();
  const userRow = (did: string) => ({
    id: users.get(did),
    privy_user_id: did,
    wallet_address: null,
    email: null,
    business_name: null,
    billing_details: {},
    reporting_currency: "usd",
  });
  const builtins: Record<string, HasuraHandler> = {
    FindAppUser: ({ variables }) => {
      const did = String(variables.privyUserId);
      if (!users.has(did)) users.set(did, crypto.randomUUID());
      return { app_users: [userRow(did)] };
    },
  };

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url);
    if (url.hostname === "auth.privy.io") return json(jwks);
    if (req.url === NHOST_URL) {
      if (req.headers.get("x-hasura-admin-secret") !== ADMIN_SECRET) return json({ errors: [{}] });
      const { query, variables } = (await req.json()) as GraphQLCall;
      const op = /^(?:query|mutation) (\w+)/.exec(query)?.[1] ?? "?";
      calls.push({ op, query, variables });
      const handler = handlers[op] ?? builtins[op];
      if (!handler) return json({ errors: [{ extensions: { code: `unhandled:${op}` } }] });
      const data = handler({ op, query, variables });
      return data instanceof Response ? data : json({ data });
    }
    if (
      url.hostname.endsWith("coingecko.com") &&
      url.pathname.endsWith("supported_vs_currencies")
    ) {
      return json(["usd", "eur", "jpy", "myr", "btc"]);
    }
    if (url.hostname.endsWith("coingecko.com") && url.pathname.endsWith("/simple/price")) {
      if (!market.prices) return new Response("down", { status: 503 });
      // CoinGecko sends JSON numbers; write them unquoted so parsing matches production.
      const fields = Object.entries(market.prices).map(([k, v]) => `"${k}":${v}`);
      fields.push(`"last_updated_at":${market.updatedAt()}`);
      return new Response(`{"usd-coin":{${fields.join(",")}}}`, {
        headers: { "content-type": "application/json" },
      });
    }
    if (rpcHandler && url.hostname === "solana.test") {
      const body = (await req.json()) as { id: number; method: string; params: unknown[] };
      return json({ jsonrpc: "2.0", id: body.id, result: rpcHandler(body.method, body.params) });
    }
    return new Response(`unexpected outbound fetch: ${req.url}`, { status: 500 });
  });

  return {
    calls,
    /** Replace the Hasura handlers for this test (FindAppUser is built in). */
    hasura(h: Record<string, HasuraHandler>) {
      handlers = h;
      calls.length = 0;
    },
    userId: (did: string) => {
      if (!users.has(did)) users.set(did, crypto.randomUUID());
      return users.get(did) as string;
    },
    async token(sub = "did:privy:alice") {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({ sid: "s" })
        .setProtectedHeader({ alg: "ES256", kid: "k" })
        .setIssuer("privy.io")
        .setAudience(APP_ID)
        .setSubject(sub)
        .setIssuedAt(now)
        .setExpirationTime(now + 3600)
        .sign(privateKey);
    },
    market,
    /** Answer Solana JSON-RPC calls (url https://solana.test) with `result` values. */
    rpc(handler: (method: string, params: unknown[]) => unknown) {
      rpcHandler = handler;
    },
    restore: () => spy.mockRestore(),
  };
}
