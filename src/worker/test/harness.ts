// Test harness for route tests in workerd: signs Privy-style tokens against a local JWKS and
// routes outbound fetches to per-test fakes (Privy JWKS + users API, Hasura by operation name,
// CoinGecko simple/price + coins/markets, Solana JSON-RPC).
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vitest";
import { resetPriceMemo } from "../services/market";
import { resetSwapPriceMemo } from "../services/swap";
import { resetUserMemo } from "../services/users";

export const APP_ID = "test-privy-app-id"; // matches vitest.config.ts
export const NHOST_URL = "https://nhost.test/v1/graphql";
const ADMIN_SECRET = "test-admin-secret";

export type GraphQLCall = { op: string; query: string; variables: Record<string, unknown> };
export type RpcCall = { method: string; params: unknown[] };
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
  resetUserMemo(); // each harness hands out fresh app-user ids for the same DIDs
  resetPriceMemo();
  resetSwapPriceMemo();
  const calls: GraphQLCall[] = [];
  /** USDC prices per currency as decimal strings; null = CoinGecko down. */
  const market: {
    prices: Record<string, string> | null;
    /** SOL per currency; null = no SOL entry in the reply. */
    sol: Record<string, string> | null;
    /** MYRC per currency; null = no MYRC entry in the reply. */
    myrc: Record<string, string> | null;
    updatedAt: () => number;
    /** coins/markets rows (24h change as a JSON number literal or null); null = down. */
    coins: { id: string; change: string | null }[] | null;
    /** CoinGecko on-chain token prices by Mainnet mint; null = down. */
    onchain: Record<string, { price: string; reserve: string; lastTradeAgo: number }> | null;
  } = {
    prices: { usd: "1.0001", eur: "0.92", jpy: "150.5", myr: "4.4" },
    sol: { usd: "62.14", eur: "57.2", jpy: "9350", myr: "273.4" },
    myrc: { usd: "0.2267", eur: "0.2091", jpy: "34.2", myr: "0.998" },
    updatedAt: () => Math.floor(Date.now() / 1000) - 10,
    coins: [
      { id: "usd-coin", change: "0.01" },
      { id: "tether", change: "-0.02" },
      { id: "solana", change: "1.5" },
      { id: "bitcoin", change: "0.8" },
      { id: "ethereum", change: "2.45" },
      { id: "dogecoin", change: "-3.1" },
    ],
    onchain: {
      EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
        price: "1.0001",
        reserve: "900000000.5",
        lastTradeAgo: 5,
      },
      JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
        price: "0.5",
        reserve: "3100000.123456789012345678901234567890",
        lastTradeAgo: 20,
      },
    },
  };
  /** Privy users API: DID → Solana wallet (null = no wallet yet). Unknown DIDs → 404. */
  const privy = new Map<string, string | null>();
  let rpcHandler: ((method: string, params: unknown[]) => unknown) | undefined;
  const rpcCalls: RpcCall[] = [];
  let handlers: Record<string, HasuraHandler> = {};

  /** App users by DID → stable ids, so requireAuth resolves without per-test setup. */
  const users = new Map<string, string>();
  const userRow = (did: string) => ({
    id: users.get(did),
    privy_user_id: did,
    wallet_address: null,
    email: null,
    business_name: null,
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
    if (url.hostname === "api.privy.io") {
      const did = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      if (!privy.has(did)) return json({ error: "not found" }, 404);
      const wallet = privy.get(did);
      return json({
        id: did,
        linked_accounts: wallet
          ? [{ type: "wallet", chain_type: "solana", address: wallet, wallet_client_type: "privy" }]
          : [],
      });
    }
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
      const solFields = Object.entries(market.sol ?? {}).map(([k, v]) => `"${k}":${v}`);
      const sol = market.sol
        ? `,"solana":{${[...solFields, `"last_updated_at":${market.updatedAt()}`].join(",")}}`
        : "";
      const myrcFields = Object.entries(market.myrc ?? {}).map(([k, v]) => `"${k}":${v}`);
      const myrc = market.myrc
        ? `,"blox-myrc":{${[...myrcFields, `"last_updated_at":${market.updatedAt()}`].join(",")}}`
        : "";
      return new Response(`{"usd-coin":{${fields.join(",")}}${sol}${myrc}}`, {
        headers: { "content-type": "application/json" },
      });
    }
    if (
      url.hostname.endsWith("coingecko.com") &&
      url.pathname.includes("/onchain/simple/networks/solana/token_price/")
    ) {
      if (!market.onchain) return new Response("down", { status: 503 });
      const asked = decodeURIComponent(url.pathname.split("/").pop() ?? "").split(",");
      const now = Math.floor(Date.now() / 1000);
      const pick = (f: (v: { price: string; reserve: string; lastTradeAgo: number }) => string) =>
        Object.fromEntries(
          asked.flatMap((a) => {
            const v = market.onchain?.[a];
            return v ? [[a, f(v)]] : [];
          }),
        );
      return json({
        data: {
          id: "x",
          type: "simple_token_price",
          attributes: {
            token_prices: pick((v) => v.price),
            total_reserve_in_usd: pick((v) => v.reserve),
            // Like the live API: the last-trade times only come with include_inactive_source.
            ...(url.searchParams.get("include_inactive_source") === "true"
              ? { last_trade_timestamp: pick((v) => String(now - v.lastTradeAgo)) }
              : {}),
          },
        },
      });
    }
    if (url.hostname.endsWith("coingecko.com") && url.pathname.endsWith("/coins/markets")) {
      if (!market.coins) return new Response("down", { status: 503 });
      const rows = market.coins.map(
        (c) =>
          `{"id":"${c.id}","symbol":"x","name":"x","image":"https://img.test/${c.id}.png","current_price":1,"price_change_percentage_24h":${c.change ?? "null"},"last_updated":"2026-12-14T00:00:00.000Z"}`,
      );
      return new Response(`[${rows.join(",")}]`, {
        headers: { "content-type": "application/json" },
      });
    }
    if (rpcHandler && url.hostname === "solana.test") {
      const body = (await req.json()) as { id: number; method: string; params: unknown[] };
      rpcCalls.push({ method: body.method, params: body.params });
      const result = rpcHandler(body.method, body.params);
      if (result instanceof Response) return result;
      return json({ jsonrpc: "2.0", id: body.id, result });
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
    /** Give a DID a Solana wallet in the fake Privy users API. */
    privyWallet(did: string, wallet: string | null) {
      privy.set(did, wallet);
    },
    /** Answer Solana JSON-RPC calls (url https://solana.test) with `result` values. */
    rpc(handler: (method: string, params: unknown[]) => unknown) {
      rpcHandler = handler;
      rpcCalls.length = 0;
    },
    rpcCalls,
    restore: () => spy.mockRestore(),
  };
}
