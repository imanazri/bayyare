// GET /api/analytics?from&to — the Overview: paid sales in the merchant's base currency (sales in
// other currencies converted at CoinGecko's current rate).
import { analyticsQuery } from "@shared/schemas/analytics";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { getAnalytics } from "../services/analytics";
import { marketDepsFromEnv } from "../services/market";

export const analytics = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", validate("query", analyticsQuery), async (c) => {
    c.header("cache-control", "no-store");
    return c.json(
      await getAnalytics(c.var.db, marketDepsFromEnv(c.env), c.var.user, c.req.valid("query")),
    );
  });
