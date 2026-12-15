// GET /api/prices?currencies=eur,myr — reference price of 1 USDC per currency (+ usd). Public.
// GET /api/prices/usdc-history?currency=myr — 30 days of daily USDC prices for charts. Public.
// GET /api/prices/assets?currency=myr — 1 unit of each payable asset in one currency. Public.
// Indicative display only; payment requests fetch their own fresh prices server-side.

import type { PayAsset } from "@shared/domain";
import {
  type AssetPricesResponse,
  assetPricesQuery,
  pricesQuery,
  usdcHistoryQuery,
} from "@shared/schemas/market";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import {
  type AssetPrice,
  getAssetPrices,
  getUsdcHistory,
  getUsdcReferencePrices,
  marketDepsFromEnv,
} from "../services/market";

export const prices = new Hono<AppEnv>()
  .get("/", validate("query", pricesQuery), async (c) => {
    const { currencies } = c.req.valid("query");
    const result = await getUsdcReferencePrices(marketDepsFromEnv(c.env), currencies.split(","));
    c.header("cache-control", "public, max-age=15");
    return c.json(result);
  })
  .get("/usdc-history", validate("query", usdcHistoryQuery), async (c) => {
    const { currency } = c.req.valid("query");
    const result = await getUsdcHistory(marketDepsFromEnv(c.env), currency);
    c.header("cache-control", "public, max-age=300");
    return c.json(result);
  })
  .get("/assets", validate("query", assetPricesQuery), async (c) => {
    const p = await getAssetPrices(marketDepsFromEnv(c.env), c.req.valid("query").currency);
    const entries = Object.entries(p.prices) as [PayAsset, AssetPrice][];
    const oldest = entries.reduce<string | null>(
      (min, [, v]) => (min === null || v.updatedAt < min ? v.updatedAt : min),
      null,
    );
    const body: AssetPricesResponse = {
      currency: p.currency,
      prices: Object.fromEntries(entries.map(([a, v]) => [a, v.price])),
      swapPrices: p.swapPrices,
      sourceUpdatedAt: oldest ?? new Date().toISOString(),
      stale: entries.length === 0 || entries.some(([, v]) => v.stale),
    };
    c.header("cache-control", "public, max-age=15");
    return c.json(body);
  });
