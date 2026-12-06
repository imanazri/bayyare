// GET /api/currencies — every CoinGecko-supported fiat currency (∩ ISO 4217). Public, cached.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { listFiatCurrencies, marketDepsFromEnv } from "../services/market";

export const currencies = new Hono<AppEnv>().get("/", async (c) => {
  const result = await listFiatCurrencies(marketDepsFromEnv(c.env));
  c.header("cache-control", "public, max-age=300");
  return c.json(result);
});
