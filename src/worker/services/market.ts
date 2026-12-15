// Market data service. Fiat currency list, USDC reference prices, and prices of every payable asset.
// Business rules live here (fiat filtering, fallbacks, validation); I/O lives in adapters/coingecko.

import { type FiatCurrency, getFiatCurrency } from "@shared/currencies/iso4217";
import { COINGECKO_FIAT_SNAPSHOT } from "@shared/currencies/snapshot";
import type { PayAsset } from "@shared/domain";
import { type Decimal, parseDecimal } from "@shared/money/decimal";
import { PEG_REFERENCE_COINS, stablecoinPegCheck } from "@shared/money/peg";
import type {
  CurrenciesResponse,
  PricePoint,
  PricesResponse,
  StablecoinHistory,
  UsdcHistoryResponse,
} from "@shared/schemas/market";
import { SWAP_TOKENS, type SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import {
  type CoinGeckoClient,
  coinGeckoConfigFromEnv,
  createCoinGeckoClient,
  type MarketChartPoint,
} from "../adapters/coingecko/client";
import { AppError } from "../middleware/errors";

export const USDC_COIN_ID = "usd-coin";
/** Stablecoins charted next to USDC (reference only; settlement stays USDC). */
export const COMPARE_COINS = [{ coinId: "paypal-usd", symbol: "PYUSD" }] as const;
const FIAT_KV_KEY = "coingecko:fiat-codes:v1";
const FIAT_FRESH_MS = 60 * 60 * 1000; // refetch the list at most hourly
const PRICE_CACHE_MS = 30 * 1000; // CoinGecko serves simple/price with max-age=30
const MAX_PRICE_CACHE_ENTRIES = 200;
export const USDC_HISTORY_DAYS = 30;
const HISTORY_CACHE_MS = 10 * 60 * 1000; // daily points; the latest one moves slowly enough
const MAX_HISTORY_CACHE_ENTRIES = 50;

export type MarketDeps = {
  coingecko: CoinGeckoClient;
  kv: Pick<KVNamespace, "get" | "put">;
  priceMaxAgeSeconds: number;
  now: () => number;
  /** Peg cross-check tolerance (0.01 = 1%). Warning only. */
  pegTolerance?: Decimal;
  /** USDC/USD band new quotes require (USDC_DEPEG_MIN/MAX). Shown on the history chart. */
  pegBand?: { min: Decimal; max: Decimal };
  /** Per-stablecoin band (price in its peg currency) a quote requires. */
  pegBands?: Partial<Record<PayAsset, { min: Decimal; max: Decimal }>>;
};

const DEFAULT_PEG_TOLERANCE = "0.01";
/** Same values as wrangler.jsonc; only used when deps are built without env (tests). */
const DEFAULT_PEG_BAND = { min: "0.99", max: "1.01" };
const DEFAULT_PEG_BANDS: Partial<Record<PayAsset, { min: string; max: string }>> = {
  USDC: DEFAULT_PEG_BAND,
  MYRC: { min: "0.97", max: "1.03" },
};

export function marketDepsFromEnv(env: Env): MarketDeps {
  return {
    coingecko: createCoinGeckoClient(coinGeckoConfigFromEnv(env)),
    kv: env.CACHE,
    priceMaxAgeSeconds: Number(env.PRICE_MAX_AGE_SECONDS) || 300,
    now: Date.now,
    pegTolerance: parseDecimal(env.STABLECOIN_PEG_TOLERANCE || DEFAULT_PEG_TOLERANCE),
    pegBand: {
      min: parseDecimal(env.USDC_DEPEG_MIN || DEFAULT_PEG_BAND.min),
      max: parseDecimal(env.USDC_DEPEG_MAX || DEFAULT_PEG_BAND.max),
    },
    pegBands: pegBandsFromEnv(env),
  };
}

function pegBandsFromEnv(env: Env): Partial<Record<PayAsset, { min: Decimal; max: Decimal }>> {
  const vars = env as unknown as Record<string, string | undefined>;
  const out: Partial<Record<PayAsset, { min: Decimal; max: Decimal }>> = {};
  for (const t of Object.values(PAY_TOKENS)) {
    if (!t.pegBandVars) continue;
    const fallback = DEFAULT_PEG_BANDS[t.asset] ?? DEFAULT_PEG_BAND;
    out[t.asset] = {
      min: parseDecimal(vars[t.pegBandVars.min] || fallback.min),
      max: parseDecimal(vars[t.pegBandVars.max] || fallback.max),
    };
  }
  return out;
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
  const stored = await readStoredFiat(deps);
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
    fiatMemo = { stored: { codes, fetchedAt }, readAt: fetchedAt };
    return respond(codes, "live", fetchedAt);
  } catch (err) {
    console.warn("CoinGecko currency list unavailable, using fallback:", (err as Error).message);
    if (stored) return respond(stored.codes, "stale", stored.fetchedAt);
    return respond(COINGECKO_FIAT_SNAPSHOT, "snapshot", null);
  }
}

// Per-isolate copy of the KV fiat list. Every price lookup, quote and currency check validates
// against this list, so re-reading KV each time added a round trip to all of them. KV stays the
// shared source; the list itself only changes hourly at most.
const FIAT_MEMO_MS = 5 * 60 * 1000;
let fiatMemo: { stored: StoredFiatList; readAt: number } | null = null;

async function readStoredFiat(deps: MarketDeps): Promise<StoredFiatList | null> {
  const now = deps.now();
  if (fiatMemo && now - fiatMemo.readAt < FIAT_MEMO_MS) return fiatMemo.stored;
  const stored = await deps.kv.get<StoredFiatList>(FIAT_KV_KEY, "json");
  fiatMemo = stored ? { stored, readAt: now } : null;
  return stored;
}

// Per-isolate, best-effort memo to protect the CoinGecko rate limit. Not a source of truth.
const priceMemo = new Map<string, { value: PricesResponse; expiresAt: number }>();
const historyMemo = new Map<string, { value: UsdcHistoryResponse; expiresAt: number }>();

/** Throws 400 unless `code` is a fiat currency CoinGecko currently supports (lowercase). */
export async function assertSupportedFiat(deps: MarketDeps, code: string): Promise<void> {
  const { currencies } = await listFiatCurrencies(deps);
  if (!currencies.some((c) => c.code === code)) {
    throw new AppError(400, "unsupported_currency", `Unsupported currency: ${code.toUpperCase()}`);
  }
}

/** Test hook — clears the per-isolate price and fiat-list memos. */
export function resetPriceMemo() {
  fiatMemo = null;
  priceMemo.clear();
  fxMemo.clear();
  historyMemo.clear();
  assetMemo.clear();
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

  let response: Awaited<ReturnType<CoinGeckoClient["simplePrice"]>>;
  try {
    // Peer stablecoins ride along in the same request for the peg cross-check (no extra call).
    response = await deps.coingecko.simplePrice([USDC_COIN_ID, ...PEG_REFERENCE_COINS], currencies);
  } catch (err) {
    console.warn("CoinGecko price request failed:", (err as Error).message);
    // Never substitute fake or remembered-but-expired prices (PLAN §9, §17).
    throw new AppError(503, "price_unavailable", "Reference prices are temporarily unavailable");
  }

  const entry = response[USDC_COIN_ID];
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
  const pegCheck = stablecoinPegCheck({
    usdcUsd: prices.usd as string,
    peers: PEG_REFERENCE_COINS.map((coinId) => ({
      coinId,
      usd: response[coinId]?.prices.usd,
      lastUpdatedAt: response[coinId]?.lastUpdatedAt ?? null,
    })),
    nowSeconds: Math.floor(now / 1000),
    maxAgeSeconds: deps.priceMaxAgeSeconds,
    tolerance: deps.pegTolerance ?? parseDecimal(DEFAULT_PEG_TOLERANCE),
  });

  const value: PricesResponse = {
    asset: "USDC",
    coinId: USDC_COIN_ID,
    prices,
    change24h: Object.fromEntries(currencies.map((c) => [c, entry.change24h[c] ?? null])),
    sourceUpdatedAt: new Date(entry.lastUpdatedAt * 1000).toISOString(),
    ageSeconds: 0,
    stale: false,
    pegCheck,
  };
  if (priceMemo.size >= MAX_PRICE_CACHE_ENTRIES) priceMemo.clear();
  priceMemo.set(memoKey, { value, expiresAt: now + PRICE_CACHE_MS });
  return withAge(value, now, deps.priceMaxAgeSeconds);
}

/**
 * 30 days of daily USDC prices in `currency` and in USD (the peg), oldest first, for charts only.
 * Quotes never use this. Rejects empty or nonpositive series; never substitutes fake data.
 */
export async function getUsdcHistory(
  deps: MarketDeps,
  currency: string,
): Promise<UsdcHistoryResponse> {
  const code = currency.trim().toLowerCase();
  await assertSupportedFiat(deps, code);

  const now = deps.now();
  const memo = historyMemo.get(code);
  if (memo && memo.expiresAt > now) return memo.value;

  // The comparison coins load alongside USDC but fail on their own: a missing PYUSD series turns
  // into `compare: null` (and isn't memoized), never a failed USDC chart or substituted data.
  const comparePromise: Promise<StablecoinHistory[] | null> = Promise.all(
    COMPARE_COINS.map(async (c) => ({
      ...c,
      usd: toPricePoints(
        await deps.coingecko.marketChart(c.coinId, "usd", USDC_HISTORY_DAYS, "daily"),
        c.symbol,
        "usd",
      ),
    })),
  ).catch((err: unknown) => {
    console.warn("CoinGecko comparison history unavailable:", (err as Error).message);
    return null;
  });

  let fiatSeries: MarketChartPoint[];
  let usdSeries: MarketChartPoint[];
  try {
    const fetchSeries = (vs: string) =>
      deps.coingecko.marketChart(USDC_COIN_ID, vs, USDC_HISTORY_DAYS, "daily");
    if (code === "usd") {
      fiatSeries = await fetchSeries("usd");
      usdSeries = fiatSeries;
    } else {
      [fiatSeries, usdSeries] = await Promise.all([fetchSeries(code), fetchSeries("usd")]);
    }
  } catch (err) {
    console.warn("CoinGecko market_chart request failed:", (err as Error).message);
    throw new AppError(503, "price_unavailable", "Price history is temporarily unavailable");
  }

  const band = deps.pegBand ?? {
    min: parseDecimal(DEFAULT_PEG_BAND.min),
    max: parseDecimal(DEFAULT_PEG_BAND.max),
  };
  const value: UsdcHistoryResponse = {
    currency: code,
    days: USDC_HISTORY_DAYS,
    prices: toPricePoints(fiatSeries, "USDC", code),
    usd: toPricePoints(usdSeries, "USDC", "usd"),
    pegBand: { min: band.min.toFixed(), max: band.max.toFixed() },
    pegPeers: [...PEG_REFERENCE_COINS],
    compare: await comparePromise,
  };
  if (value.compare !== null) {
    if (historyMemo.size >= MAX_HISTORY_CACHE_ENTRIES) historyMemo.clear();
    historyMemo.set(code, { value, expiresAt: now + HISTORY_CACHE_MS });
  }
  return value;
}

/** Oldest first, ISO timestamps. Throws 502 on an empty series or any invalid point. */
function toPricePoints(series: MarketChartPoint[], asset: string, code: string): PricePoint[] {
  const invalid = () =>
    new AppError(
      502,
      "price_unavailable",
      `No valid ${asset} price history for ${code.toUpperCase()}`,
    );
  if (series.length === 0) throw invalid();
  return [...series]
    .sort((a, b) => a.t - b.t)
    .map((p) => {
      const at = new Date(p.t);
      if (Number.isNaN(at.getTime()) || !isPositiveDecimal(p.price)) throw invalid();
      return { t: at.toISOString(), price: p.price };
    });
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

/** One payable asset priced in one fiat currency. */
export type AssetPrice = {
  /** Price of 1 unit in the requested currency (decimal string). */
  price: string;
  /** Price in the token's peg currency (stablecoins), for the depeg guard. */
  pegPrice: string | null;
  /** CoinGecko's last update for this coin. */
  updatedAt: string;
  ageSeconds: number;
  stale: boolean;
};

/** Every payable asset in one fiat currency. Assets CoinGecko had no usable price for are absent. */
export type AssetPrices = {
  currency: string;
  prices: Partial<Record<PayAsset, AssetPrice>>;
  /**
   * Swap tokens (src/shared/swap-tokens.ts) in the same currency, from the same call. Display only:
   * quotes price swap tokens from CoinGecko's on-chain data (services/swap.ts), never from these.
   */
  swapPrices: Partial<Record<SwapToken, string>>;
};

type StoredAssetPrice = Omit<AssetPrice, "ageSeconds" | "stale">;
const assetMemo = new Map<
  string,
  {
    value: Partial<Record<PayAsset, StoredAssetPrice>>;
    swap: Partial<Record<SwapToken, string>>;
    expiresAt: number;
  }
>();

/**
 * Prices of every payable asset (src/shared/tokens.ts) in `currency`, in one CoinGecko call. A
 * missing or nonpositive price leaves that asset out (never substituted); staleness is reported,
 * and quoting rejects it (priceForQuote). CoinGecko being down is a 503.
 */
export async function getAssetPrices(deps: MarketDeps, currency: string): Promise<AssetPrices> {
  const code = currency.trim().toLowerCase();
  await assertSupportedFiat(deps, code);
  const now = deps.now();
  const memo = assetMemo.get(code);
  if (memo && memo.expiresAt > now) {
    return withAssetAges(code, memo.value, memo.swap, now, deps);
  }

  const tokens = Object.values(PAY_TOKENS);
  const vs = new Set([code]);
  for (const t of tokens) if (t.pegCurrency) vs.add(t.pegCurrency);
  let response: Awaited<ReturnType<CoinGeckoClient["simplePrice"]>>;
  try {
    response = await deps.coingecko.simplePrice(
      [
        ...tokens.map((t) => t.coingeckoId),
        ...Object.values(SWAP_TOKENS).map((t) => t.coingeckoId),
      ],
      [...vs],
    );
  } catch (err) {
    console.warn("CoinGecko price request failed:", (err as Error).message);
    throw new AppError(503, "price_unavailable", "Prices are temporarily unavailable");
  }

  const value: Partial<Record<PayAsset, StoredAssetPrice>> = {};
  for (const t of tokens) {
    const entry = response[t.coingeckoId];
    const price = entry?.prices[code];
    if (!entry?.lastUpdatedAt || !price || !isPositiveDecimal(price)) continue;
    const peg = t.pegCurrency ? entry.prices[t.pegCurrency] : undefined;
    value[t.asset] = {
      price,
      pegPrice: peg && isPositiveDecimal(peg) ? peg : null,
      updatedAt: new Date(entry.lastUpdatedAt * 1000).toISOString(),
    };
  }
  const swap: Partial<Record<SwapToken, string>> = {};
  for (const t of Object.values(SWAP_TOKENS)) {
    const price = response[t.coingeckoId]?.prices[code];
    if (price && isPositiveDecimal(price)) swap[t.symbol] = price;
  }
  if (assetMemo.size >= MAX_PRICE_CACHE_ENTRIES) assetMemo.clear();
  assetMemo.set(code, { value, swap, expiresAt: now + PRICE_CACHE_MS });
  return withAssetAges(code, value, swap, now, deps);
}

function withAssetAges(
  currency: string,
  stored: Partial<Record<PayAsset, StoredAssetPrice>>,
  swapPrices: Partial<Record<SwapToken, string>>,
  now: number,
  deps: MarketDeps,
): AssetPrices {
  const prices: Partial<Record<PayAsset, AssetPrice>> = {};
  for (const [asset, p] of Object.entries(stored) as [PayAsset, StoredAssetPrice][]) {
    const ageSeconds = Math.max(0, Math.round((now - Date.parse(p.updatedAt)) / 1000));
    prices[asset] = { ...p, ageSeconds, stale: ageSeconds > deps.priceMaxAgeSeconds };
  }
  return { currency, prices, swapPrices };
}

/** Fiat cross rates into one currency: `rates.get("myr")` = 1 MYR in that currency. */
export type FiatRates = { rates: ReadonlyMap<string, Decimal>; at: string | null };
const fxMemo = new Map<string, { value: FiatRates; expiresAt: number }>();

/**
 * Indicative rates for converting fiat `from` codes into `to`, for reports only (never a quote). One
 * /simple/price call for USDC in every code: USDC-in-`to` ÷ USDC-in-code is CoinGecko's own fiat
 * cross rate (USDC's own price cancels out). A code with no fresh, positive price is left out, and
 * CoinGecko being down gives no rates rather than an error, so the report still loads.
 */
export async function getFiatRates(
  deps: MarketDeps,
  to: string,
  from: Iterable<string>,
): Promise<FiatRates> {
  const target = to.toLowerCase();
  const codes = [...new Set([...from].map((c) => c.toLowerCase()))]
    .filter((c) => c !== target)
    .sort();
  if (codes.length === 0) return { rates: new Map(), at: null };
  const key = `${target}:${codes.join(",")}`;
  const now = deps.now();
  const memo = fxMemo.get(key);
  if (memo && memo.expiresAt > now) return memo.value;

  let entry: Awaited<ReturnType<CoinGeckoClient["simplePrice"]>>[string] | undefined;
  try {
    entry = (await deps.coingecko.simplePrice([USDC_COIN_ID], [target, ...codes]))[USDC_COIN_ID];
  } catch (err) {
    console.warn("CoinGecko rate request failed:", (err as Error).message);
    return { rates: new Map(), at: null };
  }
  const updated = entry?.lastUpdatedAt ? entry.lastUpdatedAt * 1000 : null;
  const fresh = updated !== null && now - updated <= deps.priceMaxAgeSeconds * 1000;
  const inTarget = entry?.prices[target];
  const rates = new Map<string, Decimal>();
  if (entry && fresh && inTarget && isPositiveDecimal(inTarget)) {
    for (const code of codes) {
      const inCode = entry.prices[code];
      if (inCode && isPositiveDecimal(inCode)) {
        rates.set(code, parseDecimal(inTarget).div(parseDecimal(inCode)));
      }
    }
  }
  const value: FiatRates = {
    rates,
    at: rates.size > 0 && updated !== null ? new Date(updated).toISOString() : null,
  };
  if (fxMemo.size >= MAX_PRICE_CACHE_ENTRIES) fxMemo.clear();
  fxMemo.set(key, { value, expiresAt: now + PRICE_CACHE_MS });
  return value;
}

/** The price a payment request uses, and whether it's quoted at par. */
export type QuotePrice = { price: Decimal; priceAt: string; atPar: boolean };

/**
 * Quoting a sale in `asset` needs a fresh CoinGecko price, and for a stablecoin a price in its peg
 * currency inside the token's band. When the sale currency IS the peg currency (an RM sale paid
 * in MYRC, a USD sale in USDC) the quote is 1:1, still only after that fresh, in-band price.
 */
export function priceForQuote(deps: MarketDeps, prices: AssetPrices, asset: PayAsset): QuotePrice {
  const token = PAY_TOKENS[asset];
  const p = prices.prices[asset];
  if (!p) {
    throw new AppError(
      503,
      "price_unavailable",
      `There's no ${token.symbol} price right now. Try another asset.`,
    );
  }
  if (p.stale) {
    throw new AppError(503, "price_stale", "Prices are out of date. Try again in a minute.");
  }
  if (token.pegCurrency) {
    const band = deps.pegBands?.[asset] ?? defaultBand(asset);
    if (!p.pegPrice) {
      throw new AppError(
        503,
        "price_unavailable",
        `There's no ${token.symbol} peg price right now.`,
      );
    }
    const peg = parseDecimal(p.pegPrice);
    if (peg.lt(band.min) || peg.gt(band.max)) {
      throw new AppError(
        409,
        "stablecoin_depegged",
        `${token.symbol} is at ${peg.toFixed(4)} ${token.pegCurrency.toUpperCase()}, outside its ${band.min.toFixed()}–${band.max.toFixed()} band. Try another asset.`,
      );
    }
    if (token.pegCurrency === prices.currency) {
      return { price: parseDecimal("1"), priceAt: p.updatedAt, atPar: true };
    }
  }
  return { price: parseDecimal(p.price), priceAt: p.updatedAt, atPar: false };
}

function defaultBand(asset: PayAsset): { min: Decimal; max: Decimal } {
  const b = DEFAULT_PEG_BANDS[asset] ?? DEFAULT_PEG_BAND;
  return { min: parseDecimal(b.min), max: parseDecimal(b.max) };
}
