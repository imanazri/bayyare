import type { PayAsset } from "@shared/domain";
import type { PegCheck } from "@shared/money/peg";
import type { SwapToken } from "@shared/swap-tokens";
import { z } from "zod";

/** GET /api/prices?currencies=eur,myr — up to 20 three-letter codes, comma-separated. */
export const pricesQuery = z.object({
  currencies: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{3}(,[a-zA-Z]{3}){0,19}$/, "Use 1–20 comma-separated 3-letter currency codes"),
});
export type PricesQuery = z.infer<typeof pricesQuery>;

export type FiatCurrencyDto = { code: string; name: string; minorUnits: number };

export type CurrenciesResponse = {
  currencies: FiatCurrencyDto[];
  /** live = fetched now; cache = recent copy; stale = last-known-good after an API failure; snapshot = bundled fallback. */
  source: "live" | "cache" | "stale" | "snapshot";
  asOf: string | null;
};

export type PricesResponse = {
  asset: "USDC";
  coinId: "usd-coin";
  /** Price of 1 USDC in each currency, as decimal strings (never floats). Reference only. */
  prices: Record<string, string>;
  /**
   * CoinGecko's 24 h change of each price, in percent as a decimal string ("-0.02" = −0.02 %);
   * null where CoinGecko didn't report one. Display only.
   */
  change24h: Record<string, string | null>;
  /** CoinGecko's last_updated_at for these prices (ISO 8601). */
  sourceUpdatedAt: string;
  ageSeconds: number;
  /** true when older than PRICE_MAX_AGE_SECONDS — quotes must not use stale prices. */
  stale: boolean;
  /** USDC vs the median of other USD stablecoins. Warning only; never changes the price. */
  pegCheck: PegCheck;
};

/** GET /api/prices/assets?currency=myr — one fiat code. */
export const assetPricesQuery = z.object({
  currency: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{3}$/, "Use a 3-letter currency code"),
});

/**
 * Price of 1 unit of each payable asset in one fiat currency (CoinGecko), decimal strings.
 * An asset CoinGecko had no usable price for is missing (never substituted). Indicative: the
 * server fetches its own fresh price when it creates a payment request.
 */
export type AssetPricesResponse = {
  currency: string;
  prices: Partial<Record<PayAsset, string>>;
  /** 1 swap token in the currency (display only; swap quotes use on-chain prices). */
  swapPrices: Partial<Record<SwapToken, string>>;
  sourceUpdatedAt: string;
  stale: boolean;
};

/** GET /api/prices/usdc-history?currency=myr — one fiat code (lowercase on the way out). */
export const usdcHistoryQuery = z.object({
  currency: z
    .string()
    .trim()
    .regex(/^[a-zA-Z]{3}$/, "Use a 3-letter currency code"),
});
export type UsdcHistoryQuery = z.infer<typeof usdcHistoryQuery>;

/** One CoinGecko data point: ISO timestamp + decimal-string price (never a float). */
export type PricePoint = { t: string; price: string };

/**
 * USDC price history from CoinGecko /coins/usd-coin/market_chart (interval=daily, 30 days):
 * daily 00:00 UTC points plus CoinGecko's latest point at the end. Reference data for charts only;
 * quotes never use it.
 */
export type UsdcHistoryResponse = {
  /** Lowercase fiat code the `prices` series is in. */
  currency: string;
  days: number;
  /** 1 USDC in `currency`, oldest first. */
  prices: PricePoint[];
  /** 1 USDC in USD, oldest first: the peg. */
  usd: PricePoint[];
  /** The band new quotes require USDC/USD to sit in (USDC_DEPEG_MIN/MAX), decimal strings. */
  pegBand: { min: string; max: string };
  /** Fiat peers in the quote-time cross-check (CoinGecko ids), for the explanation copy. */
  pegPeers: string[];
  /**
   * Other USD stablecoins in USD over the same days, for a side-by-side chart only (settlement is
   * USDC-only). `null` when CoinGecko couldn't supply them; the USDC series above still stand.
   */
  compare: StablecoinHistory[] | null;
};

/** One stablecoin's USD price history (CoinGecko id, display symbol, oldest first). */
export type StablecoinHistory = { coinId: string; symbol: string; usd: PricePoint[] };
