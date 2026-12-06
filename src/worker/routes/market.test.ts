import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPriceMemo } from "../services/market";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// The Worker runs in the same isolate as the tests, so spying on global fetch mocks CoinGecko.
let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetPriceMemo();
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname.endsWith("/simple/supported_vs_currencies")) {
      return json(["btc", "usd", "eur", "myr", "xau"]);
    }
    if (url.pathname.endsWith("/simple/price")) {
      return json({
        "usd-coin": {
          usd: 1.0001,
          eur: 0.92,
          myr: 4.4,
          last_updated_at: Math.floor(Date.now() / 1000),
        },
      });
    }
    return new Response("unexpected", { status: 500 });
  });
});
afterEach(() => fetchSpy.mockRestore());

const call = (path: string) => exports.default.fetch(`https://example.com${path}`);

describe("GET /api/currencies", () => {
  it("returns fiat currencies only", async () => {
    const res = await call("/api/currencies");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { currencies: { code: string }[]; source: string };
    expect(["live", "cache"]).toContain(body.source);
    expect(body.currencies.map((c) => c.code)).toEqual(["eur", "myr", "usd"]);
  });
});

describe("GET /api/prices", () => {
  it("returns USDC reference prices as strings", async () => {
    const res = await call("/api/prices?currencies=eur,myr");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      asset: "USDC",
      prices: { eur: "0.92", myr: "4.4", usd: "1.0001" },
      stale: false,
    });
  });

  it("validates the query with the standard error shape", async () => {
    const res = await call("/api/prices?currencies=euro");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  it("rejects unsupported currencies", async () => {
    const res = await call("/api/prices?currencies=btc");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "unsupported_currency" } });
  });
});
