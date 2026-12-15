import { describe, expect, it, vi } from "vitest";
import { CoinGeckoError, createCoinGeckoClient } from "./client";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("createCoinGeckoClient", () => {
  it("uses the demo base URL and header for demo keys", async () => {
    const fetchFn = vi.fn(async () => json(["usd", "btc"]));
    await createCoinGeckoClient({ apiKey: "k", tier: "demo" }, fetchFn).supportedVsCurrencies();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.coingecko.com/api/v3/simple/supported_vs_currencies");
    expect((init.headers as Record<string, string>)["x-cg-demo-api-key"]).toBe("k");
  });

  it("uses the pro base URL and header for pro keys", async () => {
    const fetchFn = vi.fn(async () => json([]));
    await createCoinGeckoClient({ apiKey: "k", tier: "pro" }, fetchFn).supportedVsCurrencies();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith("https://pro-api.coingecko.com/api/v3/")).toBe(true);
    expect((init.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("k");
  });

  it("sends no key header in keyless mode", async () => {
    const fetchFn = vi.fn(async () => json([]));
    await createCoinGeckoClient({ apiKey: "", tier: "pro" }, fetchFn).supportedVsCurrencies();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith("https://api.coingecko.com/")).toBe(true);
    expect(Object.keys(init.headers as Record<string, string>).sort()).toEqual([
      "accept",
      "user-agent",
    ]);
  });

  it("requests full precision + last_updated_at and returns prices as decimal strings", async () => {
    const fetchFn = vi.fn(async () =>
      json({
        "usd-coin": {
          usd: 0.9995136322785159,
          usd_24h_change: -0.021345,
          jpy: 160.6,
          jpy_24h_change: 0.5,
          eur: null,
          eur_24h_change: null,
          last_updated_at: 1796532477,
        },
      }),
    );
    const out = await createCoinGeckoClient({ apiKey: "k", tier: "demo" }, fetchFn).simplePrice(
      ["usd-coin"],
      ["usd", "jpy", "eur"],
    );
    const [url] = fetchFn.mock.calls[0] as unknown as [string];
    const params = new URL(url).searchParams;
    expect(params.get("ids")).toBe("usd-coin");
    expect(params.get("vs_currencies")).toBe("usd,jpy,eur");
    expect(params.get("include_last_updated_at")).toBe("true");
    expect(params.get("include_24hr_change")).toBe("true");
    expect(params.get("precision")).toBe("full");
    expect(out["usd-coin"]).toEqual({
      prices: { usd: "0.9995136322785159", jpy: "160.6" },
      change24h: { usd: "-0.021345", jpy: "0.5" },
      lastUpdatedAt: 1796532477,
    });
  });

  it("maps CoinGecko errors to CoinGeckoError with status and error_code", async () => {
    const fetchFn = vi.fn(async () =>
      json({ status: { error_code: 10011, error_message: "Wrong key type" } }, 401),
    );
    const err = await createCoinGeckoClient({ apiKey: "k", tier: "demo" }, fetchFn)
      .supportedVsCurrencies()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CoinGeckoError);
    expect(err).toMatchObject({ status: 401, errorCode: 10011 });
  });

  it("wraps network failures and unexpected shapes", async () => {
    const down = createCoinGeckoClient({ apiKey: "", tier: "demo" }, async () => {
      throw new TypeError("network down");
    });
    await expect(down.supportedVsCurrencies()).rejects.toMatchObject({ status: 0 });

    const weird = createCoinGeckoClient({ apiKey: "", tier: "demo" }, async () =>
      json({ nope: 1 }),
    );
    await expect(weird.supportedVsCurrencies()).rejects.toBeInstanceOf(CoinGeckoError);
  });
  it("requests a daily full-precision market_chart and returns prices as decimal strings", async () => {
    const fetchFn = vi.fn(async () =>
      json({
        prices: [
          [1796256000000, 4.41],
          [1796342400000, 4.4012345678],
        ],
        market_caps: [[1796256000000, 1]],
        total_volumes: [[1796256000000, 1]],
      }),
    );
    const out = await createCoinGeckoClient({ apiKey: "k", tier: "demo" }, fetchFn).marketChart(
      "usd-coin",
      "myr",
      30,
      "daily",
    );
    const [url] = fetchFn.mock.calls[0] as unknown as [string];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/v3/coins/usd-coin/market_chart");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      vs_currency: "myr",
      days: "30",
      interval: "daily",
      precision: "full",
    });
    expect(out).toEqual([
      { t: 1796256000000, price: "4.41" },
      { t: 1796342400000, price: "4.4012345678" },
    ]);
  });

  it("rejects an unexpected market_chart shape", async () => {
    const client = createCoinGeckoClient({ apiKey: "", tier: "demo" }, async () =>
      json({ prices: [["x", 1]] }),
    );
    await expect(client.marketChart("usd-coin", "usd", 30, "daily")).rejects.toBeInstanceOf(
      CoinGeckoError,
    );
  });

  it("requests coins/markets for the given ids and keeps nulls as null", async () => {
    // Raw JSON so numbers parse exactly as CoinGecko sends them.
    const body = `[
      {"id":"ethereum","symbol":"eth","name":"Ethereum","image":"https://coin-images.coingecko.com/eth.png",
       "current_price":3120.55,"price_change_percentage_24h":2.4512,"last_updated":"2026-12-14T08:00:00.000Z"},
      {"id":"paypal-usd","symbol":"pyusd","name":"PayPal USD","image":null,
       "current_price":0.9998,"price_change_percentage_24h":null,"last_updated":null}
    ]`;
    const fetchFn = vi.fn(
      async () => new Response(body, { headers: { "content-type": "application/json" } }),
    );
    const rows = await createCoinGeckoClient({ apiKey: "k", tier: "demo" }, fetchFn).coinsMarkets(
      "usd",
      ["ethereum", "paypal-usd"],
    );
    const [url] = fetchFn.mock.calls[0] as unknown as [string];
    const params = new URL(url).searchParams;
    expect(new URL(url).pathname).toBe("/api/v3/coins/markets");
    expect(params.get("vs_currency")).toBe("usd");
    expect(params.get("ids")).toBe("ethereum,paypal-usd");
    expect(params.get("precision")).toBe("full");
    expect(rows).toEqual([
      {
        id: "ethereum",
        symbol: "eth",
        name: "Ethereum",
        image: "https://coin-images.coingecko.com/eth.png",
        currentPrice: "3120.55",
        change24h: "2.4512",
        lastUpdated: "2026-12-14T08:00:00.000Z",
      },
      {
        id: "paypal-usd",
        symbol: "pyusd",
        name: "PayPal USD",
        image: null,
        currentPrice: "0.9998",
        change24h: null,
        lastUpdated: null,
      },
    ]);
  });

  it("rejects an unexpected coins/markets shape", async () => {
    const client = createCoinGeckoClient({ apiKey: "", tier: "demo" }, async () =>
      json({ error: "nope" }),
    );
    await expect(client.coinsMarkets("usd", ["bitcoin"])).rejects.toBeInstanceOf(CoinGeckoError);
  });
});
