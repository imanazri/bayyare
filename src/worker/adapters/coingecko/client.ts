// CoinGecko adapter — docs/PLAN.md §9. Provider I/O only: no business rules, no caching.
// Docs (checked 2026-12-06): https://docs.coingecko.com/demo/reference/simple-price
//   demo  → https://api.coingecko.com/api/v3      header x-cg-demo-api-key  (100 calls/min)
//   pro   → https://pro-api.coingecko.com/api/v3  header x-cg-pro-api-key
//   no key → keyless (api.coingecko.com, IP rate-limited) — dev convenience only.
// market_chart (checked 2026-12-10): https://docs.coingecko.com/v3.0.1/reference/coins-id-market-chart
//   interval=daily is available on the demo plan: 00:00 UTC points, the last one is the latest price.
// coins/markets (checked 2026-12-14): https://docs.coingecko.com/reference/coins-markets
//   vs_currency (required), ids, precision. Each item has id, symbol, name, image, current_price,
//   price_change_percentage_24h (percent, may be null) and last_updated (ISO).
// onchain token price (checked 2026-12-15): https://docs.coingecko.com/demo/reference/onchain-simple-price
//   /onchain/simple/networks/{network}/token_price/{addresses} (comma-separated, ≤ 30 on Demo).
//   data.attributes.{token_prices, total_reserve_in_usd, last_trade_timestamp}: maps keyed by
//   address, values as decimal STRINGS (reserves can run to ~40 digits). Needs a key (401 keyless).
import { decimalFromApiNumber, toDecimalString } from "@shared/money/decimal";
import { z } from "zod";

export type CoinGeckoTier = "demo" | "pro";
export type CoinGeckoConfig = { apiKey: string; tier: CoinGeckoTier };
type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8_000;

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    /** HTTP status from CoinGecko, or 0 for network/timeout/parse failures. */
    public readonly status: number,
    /** CoinGecko error_code (e.g. 10002 missing key, 10010/10011 wrong key type), when present. */
    public readonly errorCode?: number,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

export function coinGeckoConfigFromEnv(env: Pick<Env, "COINGECKO_API_KEY" | "COINGECKO_API_TIER">) {
  // Typed as a literal by cf-typegen; widen so "pro" is accepted when wrangler.jsonc changes.
  const tier: CoinGeckoTier = (env.COINGECKO_API_TIER as string) === "pro" ? "pro" : "demo";
  return { apiKey: (env.COINGECKO_API_KEY ?? "").trim(), tier } satisfies CoinGeckoConfig;
}

const supportedVsCurrenciesSchema = z.array(z.string());
const simplePriceSchema = z.record(z.string(), z.record(z.string(), z.number().nullable()));
const pointSchema = z.tuple([z.number(), z.number()]);
const marketChartSchema = z.object({ prices: z.array(pointSchema) }).loose();
const coinsMarketsSchema = z.array(
  z
    .object({
      id: z.string(),
      symbol: z.string(),
      name: z.string(),
      image: z.string().nullish(),
      current_price: z.number().nullish(),
      price_change_percentage_24h: z.number().nullish(),
      last_updated: z.string().nullish(),
    })
    .loose(),
);
const stringMap = z.record(z.string(), z.string().nullable()).nullish();
const onchainTokenPriceSchema = z.object({
  data: z.object({
    attributes: z
      .object({
        token_prices: stringMap,
        total_reserve_in_usd: stringMap,
        last_trade_timestamp: stringMap,
      })
      .loose(),
  }),
});
const DECIMAL_RE = /^\d+(\.\d+)?$/;
const errorBodySchema = z
  .object({
    status: z.object({ error_code: z.number().optional(), error_message: z.string().optional() }),
  })
  .partial()
  .loose();

const CHANGE_SUFFIX = "_24h_change";

export type SimplePriceEntry = {
  /** vs_currency code → price as a plain decimal string. Missing/null prices are omitted. */
  prices: Record<string, string>;
  /** vs_currency code → 24 h price change in percent ("-0.0213" = −0.0213 %), as CoinGecko reports it. */
  change24h: Record<string, string>;
  /** Unix seconds, or null if CoinGecko didn't return it. */
  lastUpdatedAt: number | null;
};

/** One /coins/markets row. Numbers become plain decimal strings; missing values are null. */
export type CoinMarketRow = {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  currentPrice: string | null;
  /** 24 h price change in percent, as CoinGecko reports it. */
  change24h: string | null;
  lastUpdated: string | null;
};

/** One token from /onchain/simple/.../token_price. Strings are plain decimals; null when absent. */
export type OnchainTokenPrice = {
  priceUsd: string | null;
  reserveUsd: string | null;
  /** Unix seconds of the token's last trade, or null. */
  lastTradeAt: number | null;
};

/** One market_chart point: unix milliseconds + price as a plain decimal string. */
export type MarketChartPoint = { t: number; price: string };

export function createCoinGeckoClient(config: CoinGeckoConfig, fetchFn: FetchFn = fetch) {
  const baseUrl =
    config.apiKey && config.tier === "pro"
      ? "https://pro-api.coingecko.com/api/v3"
      : "https://api.coingecko.com/api/v3";
  // CoinGecko rejects requests without a descriptive User-Agent (403), and Workers fetch sends none.
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "merchant-pos/0.1 (Cloudflare Worker)",
  };
  if (config.apiKey) {
    headers[config.tier === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = config.apiKey;
  }

  async function get(path: string, params?: Record<string, string>): Promise<unknown> {
    const url = `${baseUrl}${path}${params ? `?${new URLSearchParams(params)}` : ""}`;
    let res: Response;
    try {
      res = await fetchFn(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new CoinGeckoError(`CoinGecko request failed: ${(err as Error).message}`, 0);
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const parsed = errorBodySchema.safeParse(body);
      const status = parsed.success ? parsed.data.status : undefined;
      throw new CoinGeckoError(
        `CoinGecko ${res.status}${status?.error_message ? `: ${status.error_message}` : ""}`,
        res.status,
        status?.error_code,
      );
    }
    return body;
  }

  return {
    /** Raw /simple/supported_vs_currencies — includes crypto, metals and non-fiat units. */
    async supportedVsCurrencies(): Promise<string[]> {
      const parsed = supportedVsCurrenciesSchema.safeParse(
        await get("/simple/supported_vs_currencies"),
      );
      if (!parsed.success) throw new CoinGeckoError("Unexpected supported_vs_currencies shape", 0);
      return parsed.data.map((c) => c.toLowerCase());
    },

    /** /simple/price with full precision and last_updated_at. Keyed by coin id. */
    async simplePrice(
      ids: string[],
      vsCurrencies: string[],
    ): Promise<Record<string, SimplePriceEntry>> {
      const raw = await get("/simple/price", {
        ids: ids.join(","),
        vs_currencies: vsCurrencies.join(","),
        include_last_updated_at: "true",
        include_24hr_change: "true",
        precision: "full",
      });
      const parsed = simplePriceSchema.safeParse(raw);
      if (!parsed.success) throw new CoinGeckoError("Unexpected simple/price shape", 0);

      const out: Record<string, SimplePriceEntry> = {};
      for (const [coinId, fields] of Object.entries(parsed.data)) {
        const prices: Record<string, string> = {};
        const change24h: Record<string, string> = {};
        let lastUpdatedAt: number | null = null;
        for (const [key, value] of Object.entries(fields)) {
          if (value === null) continue;
          if (key === "last_updated_at") lastUpdatedAt = value;
          else if (key.endsWith(CHANGE_SUFFIX)) {
            change24h[key.slice(0, -CHANGE_SUFFIX.length)] = toDecimalString(
              decimalFromApiNumber(value),
            );
          } else prices[key] = toDecimalString(decimalFromApiNumber(value));
        }
        out[coinId] = { prices, change24h, lastUpdatedAt };
      }
      return out;
    },

    /**
     * USD price, total pool reserve and last trade time per token address on an on-chain network
     * (GeckoTerminal data). Keyed by the address as requested. Missing tokens are absent.
     */
    async onchainTokenPrices(
      network: string,
      addresses: readonly string[],
    ): Promise<Record<string, OnchainTokenPrice>> {
      const raw = await get(
        `/onchain/simple/networks/${encodeURIComponent(network)}/token_price/${addresses.map(encodeURIComponent).join(",")}`,
        // last_trade_timestamp only comes back with include_inactive_source (checked live
        // 2026-12-15; the docs list the field but not the switch). Active tokens keep the same
        // price; the caller's trade-age guard refuses anything that hasn't traded lately.
        { include_total_reserve_in_usd: "true", include_inactive_source: "true" },
      );
      const parsed = onchainTokenPriceSchema.safeParse(raw);
      if (!parsed.success) throw new CoinGeckoError("Unexpected onchain token_price shape", 0);
      const a = parsed.data.data.attributes;
      // CoinGecko may echo addresses lower-cased; Solana addresses are case-sensitive base58, so
      // match case-insensitively but key by the address we asked for.
      const pick = (m: Record<string, string | null> | null | undefined, addr: string) => {
        if (!m) return null;
        const v =
          m[addr] ?? Object.entries(m).find(([k]) => k.toLowerCase() === addr.toLowerCase())?.[1];
        return v && DECIMAL_RE.test(v) ? v : null;
      };
      const out: Record<string, OnchainTokenPrice> = {};
      for (const addr of addresses) {
        const priceUsd = pick(a.token_prices, addr);
        const reserveUsd = pick(a.total_reserve_in_usd, addr);
        const ts = pick(a.last_trade_timestamp, addr);
        if (priceUsd === null && reserveUsd === null) continue;
        out[addr] = { priceUsd, reserveUsd, lastTradeAt: ts === null ? null : Number(ts) };
      }
      return out;
    },

    /** /coins/markets for the given ids (full precision). */
    async coinsMarkets(vsCurrency: string, ids: readonly string[]): Promise<CoinMarketRow[]> {
      const raw = await get("/coins/markets", {
        vs_currency: vsCurrency,
        ids: ids.join(","),
        per_page: String(Math.max(ids.length, 1)),
        precision: "full",
      });
      const parsed = coinsMarketsSchema.safeParse(raw);
      if (!parsed.success) throw new CoinGeckoError("Unexpected coins/markets shape", 0);
      const dec = (v: number | null | undefined) =>
        v === null || v === undefined ? null : toDecimalString(decimalFromApiNumber(v));
      try {
        return parsed.data.map((r) => ({
          id: r.id,
          symbol: r.symbol,
          name: r.name,
          image: r.image ?? null,
          currentPrice: dec(r.current_price),
          change24h: dec(r.price_change_percentage_24h),
          lastUpdated: r.last_updated ?? null,
        }));
      } catch {
        throw new CoinGeckoError("Unexpected coins/markets value", 0);
      }
    },

    /** /coins/{id}/market_chart price series (full precision), in CoinGecko's order. */
    async marketChart(
      coinId: string,
      vsCurrency: string,
      days: number,
      interval: "daily",
    ): Promise<MarketChartPoint[]> {
      const raw = await get(`/coins/${encodeURIComponent(coinId)}/market_chart`, {
        vs_currency: vsCurrency,
        days: String(days),
        interval,
        precision: "full",
      });
      const parsed = marketChartSchema.safeParse(raw);
      if (!parsed.success) throw new CoinGeckoError("Unexpected market_chart shape", 0);
      try {
        return parsed.data.prices.map(([t, price]) => ({
          t,
          price: toDecimalString(decimalFromApiNumber(price)),
        }));
      } catch {
        throw new CoinGeckoError("Unexpected market_chart value", 0);
      }
    },
  };
}

export type CoinGeckoClient = ReturnType<typeof createCoinGeckoClient>;
