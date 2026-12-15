import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoinGeckoClient } from "../adapters/coingecko/client";
import { AppError } from "../middleware/errors";
import {
  getUsdcReferencePrices,
  listFiatCurrencies,
  type MarketDeps,
  resetPriceMemo,
} from "./market";

const NOW = Date.parse("2026-12-06T08:00:00Z");
const CG_LIST = [
  "btc",
  "eth",
  "sol",
  "usd",
  "eur",
  "myr",
  "jpy",
  "kwd",
  "xau",
  "xdr",
  "sats",
  "vef",
];

function fakeKv(initial?: Record<string, unknown>) {
  const store = new Map(Object.entries(initial ?? {}).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    get: vi.fn(async (key: string) => {
      const v = store.get(key);
      return v === undefined ? null : JSON.parse(v);
    }),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  } as unknown as MarketDeps["kv"] & { store: Map<string, string> };
}

function deps(overrides: Partial<CoinGeckoClient> = {}, kv = fakeKv()): MarketDeps {
  return {
    coingecko: {
      supportedVsCurrencies: vi.fn(async () => CG_LIST),
      simplePrice: vi.fn(async () => ({})),
      ...overrides,
    } as CoinGeckoClient,
    kv,
    priceMaxAgeSeconds: 300,
    now: () => NOW,
  };
}

beforeEach(() => resetPriceMemo());

describe("listFiatCurrencies", () => {
  it("returns only ISO fiat from the live list and stores it", async () => {
    const d = deps();
    const res = await listFiatCurrencies(d);
    expect(res.source).toBe("live");
    expect(res.currencies.map((c) => c.code)).toEqual(["eur", "jpy", "kwd", "myr", "usd"]);
    expect(res.currencies.find((c) => c.code === "jpy")?.minorUnits).toBe(0);
    expect(d.kv.put).toHaveBeenCalledOnce();
  });

  it("serves a fresh KV copy without calling CoinGecko", async () => {
    const kv = fakeKv({
      "coingecko:fiat-codes:v1": { codes: ["usd", "sgd"], fetchedAt: NOW - 60_000 },
    });
    const d = deps({}, kv);
    const res = await listFiatCurrencies(d);
    expect(res.source).toBe("cache");
    expect(res.currencies.map((c) => c.code)).toEqual(["sgd", "usd"]);
    expect(d.coingecko.supportedVsCurrencies).not.toHaveBeenCalled();
  });

  it("falls back to the stale KV copy (last-known-good) when the API fails", async () => {
    const kv = fakeKv({
      "coingecko:fiat-codes:v1": { codes: ["usd", "thb"], fetchedAt: NOW - 86_400_000 },
    });
    const res = await listFiatCurrencies(
      deps({ supportedVsCurrencies: vi.fn(async () => Promise.reject(new Error("429"))) }, kv),
    );
    expect(res.source).toBe("stale");
    expect(res.currencies.map((c) => c.code)).toEqual(["thb", "usd"]);
  });

  it("falls back to the bundled snapshot when API and KV are both unavailable", async () => {
    const res = await listFiatCurrencies(
      deps({ supportedVsCurrencies: vi.fn(async () => Promise.reject(new Error("down"))) }),
    );
    expect(res.source).toBe("snapshot");
    expect(res.asOf).toBeNull();
    expect(res.currencies.length).toBeGreaterThan(40);
    expect(res.currencies.some((c) => c.code === "myr")).toBe(true);
  });
});

describe("getUsdcReferencePrices", () => {
  const priced = (prices: Record<string, string>, lastUpdatedAt: number | null = NOW / 1000 - 20) =>
    vi.fn(async () => ({ "usd-coin": { prices, change24h: {}, lastUpdatedAt } }));

  it("always includes usd, normalises codes, and returns decimal strings", async () => {
    const simplePrice = priced({ usd: "0.9995", eur: "0.923", myr: "4.18" });
    const res = await getUsdcReferencePrices(deps({ simplePrice }), ["EUR", " myr", "eur"]);
    // Peer stablecoins ride along in the same request for the peg cross-check.
    expect(simplePrice).toHaveBeenCalledWith(
      ["usd-coin", "tether", "paypal-usd", "usds"],
      ["eur", "myr", "usd"],
    );
    expect(res.prices).toEqual({ eur: "0.923", myr: "4.18", usd: "0.9995" });
    expect(res).toMatchObject({ asset: "USDC", coinId: "usd-coin", ageSeconds: 20, stale: false });
    expect(res.pegCheck).toMatchObject({ status: "unavailable", peersUsed: 0 });
  });

  it("cross-checks USDC against the median of fresh peer stablecoins, warning only", async () => {
    const at = NOW / 1000 - 20;
    const simplePrice = vi.fn(async () => ({
      "usd-coin": { prices: { usd: "0.975", eur: "0.9" }, change24h: {}, lastUpdatedAt: at },
      tether: { prices: { usd: "1.0001" }, change24h: {}, lastUpdatedAt: at },
      "paypal-usd": { prices: { usd: "0.9999" }, change24h: {}, lastUpdatedAt: at },
      usds: { prices: { usd: "1.0003" }, change24h: {}, lastUpdatedAt: at },
    }));
    const res = await getUsdcReferencePrices(deps({ simplePrice }), ["eur"]);
    // The USDC price itself is never replaced by the peer median.
    expect(res.prices.usd).toBe("0.975");
    expect(res.pegCheck).toEqual({
      status: "warn",
      usdcUsd: "0.975",
      medianUsd: "1.0001",
      deviation: "0.025097",
      peersUsed: 3,
    });
  });

  it("a missing peer price never fails the USDC price", async () => {
    const at = NOW / 1000 - 20;
    const simplePrice = vi.fn(async () => ({
      "usd-coin": { prices: { usd: "1", eur: "0.9" }, change24h: {}, lastUpdatedAt: at },
      tether: { prices: {}, change24h: {}, lastUpdatedAt: at },
    }));
    const res = await getUsdcReferencePrices(deps({ simplePrice }), ["eur"]);
    expect(res.prices).toEqual({ eur: "0.9", usd: "1" });
    expect(res.pegCheck.status).toBe("unavailable");
  });

  it("rejects crypto and unsupported codes", async () => {
    await expect(getUsdcReferencePrices(deps(), ["btc"])).rejects.toMatchObject({
      status: 400,
      code: "unsupported_currency",
    });
  });

  it("rejects missing, zero or negative prices — never substitutes", async () => {
    const cases: Record<string, string>[] = [
      { usd: "1" },
      { usd: "1", eur: "0" },
      { usd: "1", eur: "-0.9" },
    ];
    for (const prices of cases) {
      resetPriceMemo();
      const err = await getUsdcReferencePrices(deps({ simplePrice: priced(prices) }), [
        "eur",
      ]).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ code: "price_unavailable" });
    }
  });

  it("rejects prices without a source timestamp", async () => {
    await expect(
      getUsdcReferencePrices(deps({ simplePrice: priced({ usd: "1" }, null) }), []),
    ).rejects.toMatchObject({ code: "price_unavailable" });
  });

  it("flags stale prices instead of hiding them", async () => {
    const res = await getUsdcReferencePrices(
      deps({ simplePrice: priced({ usd: "1" }, NOW / 1000 - 301) }),
      [],
    );
    expect(res.stale).toBe(true);
  });

  it("returns 503 when CoinGecko is down", async () => {
    const simplePrice = vi.fn(async () => Promise.reject(new Error("timeout")));
    await expect(getUsdcReferencePrices(deps({ simplePrice }), [])).rejects.toMatchObject({
      status: 503,
      code: "price_unavailable",
    });
  });

  it("memoises identical requests for 30s to protect the rate limit", async () => {
    const simplePrice = priced({ usd: "1", eur: "0.92" });
    const d = deps({ simplePrice });
    await getUsdcReferencePrices(d, ["eur"]);
    await getUsdcReferencePrices(d, ["EUR", "usd"]);
    expect(simplePrice).toHaveBeenCalledOnce();
  });
});
