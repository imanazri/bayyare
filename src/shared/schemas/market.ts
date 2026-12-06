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
  /** CoinGecko's last_updated_at for these prices (ISO 8601). */
  sourceUpdatedAt: string;
  ageSeconds: number;
  /** true when older than PRICE_MAX_AGE_SECONDS — quotes must not use stale prices. */
  stale: boolean;
};
