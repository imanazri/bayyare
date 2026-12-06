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
        "usd-coin": { usd: 0.9995136322785159, jpy: 160.6, eur: null, last_updated_at: 1796532477 },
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
    expect(params.get("precision")).toBe("full");
    expect(out["usd-coin"]).toEqual({
      prices: { usd: "0.9995136322785159", jpy: "160.6" },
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
});
