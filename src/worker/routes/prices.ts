// GET /api/prices?currencies=eur,myr — reference price of 1 USDC per currency (+ usd). Public.
// Indicative display only; quotes fetch their own fresh prices server-side (PLAN §9).
import { pricesQuery } from "@shared/schemas/market";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { getUsdcReferencePrices, marketDepsFromEnv } from "../services/market";

export const prices = new Hono<AppEnv>().get("/", validate("query", pricesQuery), async (c) => {
  const { currencies } = c.req.valid("query");
  const result = await getUsdcReferencePrices(marketDepsFromEnv(c.env), currencies.split(","));
  c.header("cache-control", "public, max-age=15");
  return c.json(result);
});
