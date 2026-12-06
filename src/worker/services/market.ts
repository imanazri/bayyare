// Market data service — docs/PLAN.md §9. Fiat currency list + USDC reference prices.
// Business rules live here (fiat filtering, fallbacks, validation); I/O lives in adapters/coingecko.

import { type FiatCurrency, getFiatCurrency } from "@shared/currencies/iso4217";
import { COINGECKO_FIAT_SNAPSHOT } from "@shared/currencies/snapshot";
import { parseDecimal } from "@shared/money/decimal";
import type { CurrenciesResponse, PricesResponse } from "@shared/schemas/market";
import {
  type CoinGeckoClient,
  coinGeckoConfigFromEnv,
  createCoinGeckoClient,
} from "../adapters/coingecko/client";
import { AppError } from "../middleware/errors";

export const USDC_COIN_ID = "usd-coin";
const FIAT_KV_KEY = "coingecko:fiat-codes:v1";
const FIAT_FRESH_MS = 60 * 60 * 1000; // refetch the list at most hourly
const PRICE_CACHE_MS = 30 * 1000; // CoinGecko serves simple/price with max-age=30
const MAX_PRICE_CACHE_ENTRIES = 200;

export type MarketDeps = {
  coingecko: CoinGeckoClient;
  kv: Pick<KVNamespace, "get" | "put">;
  priceMaxAgeSeconds: number;
  now: () => number;
};

export function marketDepsFromEnv(env: Env): MarketDeps {
  return {
    coingecko: createCoinGeckoClient(coinGeckoConfigFromEnv(env)),
    kv: env.CACHE,
    priceMaxAgeSeconds: Number(env.PRICE_MAX_AGE_SECONDS) || 300,
    now: Date.now,
  };
}

type StoredFiatList = { codes: string[]; fetchedAt: number };

/** Keep only active ISO 4217 fiat; drop crypto, metals, SDR, withdrawn codes. Sorted, deduped. */
export function filterFiat(codes: Iterable<string>): FiatCurrency[] {
  const seen = new Map<string, FiatCurrency>();
  for (const code of codes) {
    const fiat = getFiatCurrency(code);
    if (fiat) seen.set(fiat.code, fiat);
  }
  return [...seen.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * All fiat currencies CoinGecko supports (∩ ISO 4217). Never a hand-picked shortlist.
 * Order of preference: fresh KV copy → live API → stale KV copy (last-known-good) → bundled snapshot.
 */
export async function listFiatCurrencies(deps: MarketDeps): Promise<CurrenciesResponse> {
  const stored = await deps.kv.get<StoredFiatList>(FIAT_KV_KEY, "json");
  const respond = (
    codes: Iterable<string>,
    source: CurrenciesResponse["source"],
    at: number | null,
  ) => ({
    currencies: filterFiat(codes),
    source,
    asOf: at === null ? null : new Date(at).toISOString(),
  });

  if (stored && deps.now() - stored.fetchedAt < FIAT_FRESH_MS) {
    return respond(stored.codes, "cache", stored.fetchedAt);
  }

  try {
    const fiat = filterFiat(await deps.coingecko.supportedVsCurrencies());
    if (fiat.length === 0) throw new Error("CoinGecko returned no fiat currencies");
    const fetchedAt = deps.now();
    const codes = fiat.map((f) => f.code);
    await deps.kv.put(FIAT_KV_KEY, JSON.stringify({ codes, fetchedAt } satisfies StoredFiatList));
    return respond(codes, "live", fetchedAt);
  } catch (err) {
    console.warn("CoinGecko currency list unavailable, using fallback:", (err as Error).message);
    if (stored) return respond(stored.codes, "stale", stored.fetchedAt);
    return respond(COINGECKO_FIAT_SNAPSHOT, "snapshot", null);
  }
}

// Per-isolate, best-effort memo to protect the CoinGecko rate limit. Not a source of truth.
const priceMemo = new Map<string, { value: PricesResponse; expiresAt: number }>();

/** Throws 400 unless `code` is a fiat currency CoinGecko currently supports (lowercase). */
export async function assertSupportedFiat(deps: MarketDeps, code: string): Promise<void> {
  const { currencies } = await listFiatCurrencies(deps);
  if (!currencies.some((c) => c.code === code)) {
    throw new AppError(400, "unsupported_currency", `Unsupported currency: ${code.toUpperCase()}`);
  }
}

/** Test hook — clears the per-isolate price memo. */
export function resetPriceMemo() {
  priceMemo.clear();
}

/**
 * Reference price of 1 USDC in each requested fiat currency (+ USD, always, for depeg checks).
 * Rejects unsupported codes and missing/nonpositive prices. Flags (does not hide) stale prices.
 */
export async function getUsdcReferencePrices(
  deps: MarketDeps,
  requested: string[],
): Promise<PricesResponse> {
  const supported = new Set((await listFiatCurrencies(deps)).currencies.map((c) => c.code));
  const currencies = [...new Set(["usd", ...requested.map((c) => c.trim().toLowerCase())])].sort();

  const unsupported = currencies.filter((c) => !supported.has(c));
  if (unsupported.length > 0) {
    throw new AppError(
      400,
      "unsupported_currency",
      `Unsupported currency: ${unsupported.join(", ")}`,
    );
  }

  const memoKey = currencies.join(",");
  const memo = priceMemo.get(memoKey);
  const now = deps.now();
  if (memo && memo.expiresAt > now) return withAge(memo.value, now, deps.priceMaxAgeSeconds);

  let entry: Awaited<ReturnType<CoinGeckoClient["simplePrice"]>>[string] | undefined;
  try {
    entry = (await deps.coingecko.simplePrice([USDC_COIN_ID], currencies))[USDC_COIN_ID];
  } catch (err) {
    console.warn("CoinGecko price request failed:", (err as Error).message);
    // Never substitute fake or remembered-but-expired prices (PLAN §9, §17).
    throw new AppError(503, "price_unavailable", "Reference prices are temporarily unavailable");
  }

  if (!entry || entry.lastUpdatedAt === null) {
    throw new AppError(502, "price_unavailable", "Price source returned no USDC data");
  }
  const prices: Record<string, string> = {};
  for (const code of currencies) {
    const price = entry.prices[code];
    if (price === undefined || !isPositiveDecimal(price)) {
      throw new AppError(502, "price_unavailable", `No valid USDC price for ${code.toUpperCase()}`);
    }
    prices[code] = price;
  }

  const value: PricesResponse = {
    asset: "USDC",
    coinId: USDC_COIN_ID,
    prices,
    sourceUpdatedAt: new Date(entry.lastUpdatedAt * 1000).toISOString(),
    ageSeconds: 0,
    stale: false,
  };
  if (priceMemo.size >= MAX_PRICE_CACHE_ENTRIES) priceMemo.clear();
  priceMemo.set(memoKey, { value, expiresAt: now + PRICE_CACHE_MS });
  return withAge(value, now, deps.priceMaxAgeSeconds);
}

function withAge(value: PricesResponse, now: number, maxAgeSeconds: number): PricesResponse {
  const ageSeconds = Math.max(0, Math.round((now - Date.parse(value.sourceUpdatedAt)) / 1000));
  return { ...value, ageSeconds, stale: ageSeconds > maxAgeSeconds };
}

function isPositiveDecimal(value: string): boolean {
  try {
    return parseDecimal(value).gt(0);
  } catch {
    return false;
  }
}
