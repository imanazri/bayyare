import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPriceMemo } from "../services/market";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const DAY_MS = 86_400_000;
const T0 = Date.UTC(2026, 10, 10); // 2026-11-10T00:00:00Z
/** market_chart prices per vs_currency; deliberately out of order to check sorting. */
const CHART: Record<string, Array<[number, number]>> = {
  myr: [
    [T0 + DAY_MS, 4.4012345678],
    [T0, 4.41],
    [T0 + DAY_MS + 3_600_000, 4.4],
  ],
  usd: [
    [T0, 1.0001],
    [T0 + DAY_MS, 0.9998],
    [T0 + DAY_MS + 3_600_000, 1],
  ],
};
let chartMode: "ok" | "fail" | "empty" | "nonpositive" = "ok";
/** PYUSD/USD for the comparison series, and whether CoinGecko fails it on its own. */
const PYUSD: Array<[number, number]> = [
  [T0 + DAY_MS, 0.9996],
  [T0, 1.0002],
];
let pyusdMode: "ok" | "fail" = "ok";

// The Worker runs in the same isolate as the tests, so spying on global fetch mocks CoinGecko.
let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetPriceMemo();
  chartMode = "ok";
  pyusdMode = "ok";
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
        ...(url.searchParams.get("ids")?.includes("solana")
          ? {
              solana: {
                usd: 142.5,
                myr: 627.123456,
                last_updated_at: Math.floor(Date.now() / 1000),
              },
            }
          : {}),
      });
    }
    if (url.pathname.endsWith("/coins/paypal-usd/market_chart")) {
      if (pyusdMode === "fail") return json({ status: { error_code: 429 } }, 429);
      return json({ prices: PYUSD, market_caps: [], total_volumes: [] });
    }
    if (url.pathname.endsWith("/coins/usd-coin/market_chart")) {
      if (chartMode === "fail") return json({ status: { error_code: 429 } }, 429);
      const vs = url.searchParams.get("vs_currency") ?? "";
      let prices = CHART[vs] ?? [];
      if (chartMode === "empty" && vs === "usd") prices = [];
      if (chartMode === "nonpositive" && vs === "myr") prices = [...prices, [T0 + 2 * DAY_MS, 0]];
      return json({ prices, market_caps: [], total_volumes: [] });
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

describe("GET /api/prices/assets", () => {
  it("returns 1 USDC and 1 SOL in the currency as decimal strings", async () => {
    const res = await call("/api/prices/assets?currency=MYR");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      currency: "myr",
      prices: { USDC: "4.4", SOL: "627.123456" },
      stale: false,
    });
  });

  it("rejects unsupported currencies", async () => {
    const res = await call("/api/prices/assets?currency=btc");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "unsupported_currency" } });
  });
});

describe("GET /api/prices/usdc-history", () => {
  const chartCalls = (): URL[] =>
    (fetchSpy.mock.calls as Array<[RequestInfo | URL]>)
      .map(([input]) => new URL(input instanceof Request ? input.url : String(input)))
      .filter((u) => u.pathname.endsWith("/market_chart"));

  it("returns both daily series oldest first as decimal strings, with the peg band", async () => {
    const res = await call("/api/prices/usdc-history?currency=MYR");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await res.json()).toEqual({
      currency: "myr",
      days: 30,
      prices: [
        { t: "2026-11-10T00:00:00.000Z", price: "4.41" },
        { t: "2026-11-11T00:00:00.000Z", price: "4.4012345678" },
        { t: "2026-11-11T01:00:00.000Z", price: "4.4" },
      ],
      usd: [
        { t: "2026-11-10T00:00:00.000Z", price: "1.0001" },
        { t: "2026-11-11T00:00:00.000Z", price: "0.9998" },
        { t: "2026-11-11T01:00:00.000Z", price: "1" },
      ],
      pegBand: { min: "0.99", max: "1.01" },
      pegPeers: ["tether", "paypal-usd", "usds"],
      compare: [
        {
          coinId: "paypal-usd",
          symbol: "PYUSD",
          usd: [
            { t: "2026-11-10T00:00:00.000Z", price: "1.0002" },
            { t: "2026-11-11T00:00:00.000Z", price: "0.9996" },
          ],
        },
      ],
    });
    const calls = chartCalls();
    expect(
      calls
        .map((u) => `${u.pathname.split("/").at(-2)}:${u.searchParams.get("vs_currency")}`)
        .sort(),
    ).toEqual(["paypal-usd:usd", "usd-coin:myr", "usd-coin:usd"]);
    for (const u of calls) {
      expect(u.searchParams.get("days")).toBe("30");
      expect(u.searchParams.get("interval")).toBe("daily");
      expect(u.searchParams.get("precision")).toBe("full");
    }
  });

  it("makes one USDC call for USD (plus PYUSD) and memoizes per currency", async () => {
    const first = (await (await call("/api/prices/usdc-history?currency=usd")).json()) as {
      prices: unknown;
      usd: unknown;
    };
    expect(first.prices).toEqual(first.usd);
    expect((await call("/api/prices/usdc-history?currency=usd")).status).toBe(200);
    expect(chartCalls()).toHaveLength(2);
  });

  it("keeps the USDC series when only PYUSD fails, with compare null and no memo", async () => {
    pyusdMode = "fail";
    const res = await call("/api/prices/usdc-history?currency=myr");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { compare: unknown; prices: unknown[] };
    expect(body.compare).toBeNull();
    expect(body.prices).toHaveLength(3);
    pyusdMode = "ok";
    const again = (await (await call("/api/prices/usdc-history?currency=myr")).json()) as {
      compare: unknown[] | null;
    };
    expect(again.compare).toHaveLength(1);
  });

  it("validates the query with the standard error shape", async () => {
    const res = await call("/api/prices/usdc-history?currency=euro");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  it("rejects unsupported currencies", async () => {
    const res = await call("/api/prices/usdc-history?currency=btc");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "unsupported_currency" } });
    expect(chartCalls()).toHaveLength(0);
  });

  it("503 when CoinGecko fails, and never substitutes data", async () => {
    chartMode = "fail";
    const res = await call("/api/prices/usdc-history?currency=myr");
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: "price_unavailable" } });
  });

  it("502 when a series is empty", async () => {
    chartMode = "empty";
    const res = await call("/api/prices/usdc-history?currency=myr");
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "price_unavailable" } });
  });

  it("502 when a series contains a non-positive price, and does not memoize the failure", async () => {
    chartMode = "nonpositive";
    const res = await call("/api/prices/usdc-history?currency=myr");
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "price_unavailable" } });
    chartMode = "ok";
    expect((await call("/api/prices/usdc-history?currency=myr")).status).toBe(200);
  });
});

describe("public route rate limit", () => {
  it("429s one client after its per-minute budget, in the standard error shape", async () => {
    // Own IP, so this bucket never shares a budget with the tests above.
    const headers = { "cf-connecting-ip": "203.0.113.77" };
    let limited: Response | null = null;
    for (let i = 0; i < 40 && !limited; i++) {
      const res = await exports.default.fetch(
        new Request("https://app.test/api/currencies", { headers }),
      );
      if (res.status === 429) limited = res;
      else await res.body?.cancel();
    }
    expect(limited?.status).toBe(429);
    expect(await limited?.json()).toMatchObject({ error: { code: "rate_limited" } });
    // Another client is unaffected.
    const other = await exports.default.fetch(
      new Request("https://app.test/api/currencies", {
        headers: { "cf-connecting-ip": "203.0.113.78" },
      }),
    );
    expect(other.status).toBe(200);
  });
});
