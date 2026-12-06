// GET /api/public/invoices/:token — minimal read-only invoice view for payers. No auth, rate-limited,
// looked up only by the opaque token (§11, §12).
import { Hono } from "hono";
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import type { AppEnv } from "../env";
import { rateLimit } from "../middleware/rate-limit";
import { getPublicInvoice, quotePublicInvoice } from "../services/invoices";
import { marketDepsFromEnv } from "../services/market";
import { quoteDepsFromEnv } from "../services/quote";

export const publicRoutes = new Hono<AppEnv>()
  .use(rateLimit("public-invoice"))
  .get("/invoices/:token", async (c) => {
    const db = createNhostClient(nhostConfigFromEnv(c.env));
    const dto = await getPublicInvoice(db, c.env.SOLANA_NETWORK, c.req.param("token"));
    c.header("cache-control", "no-store");
    c.header("x-robots-tag", "noindex");
    return c.json(dto);
  })
  .post("/invoices/:token/quote", rateLimit("public-quote"), async (c) => {
    const db = createNhostClient(nhostConfigFromEnv(c.env));
    const deps = quoteDepsFromEnv(c.env, db, marketDepsFromEnv(c.env));
    c.header("cache-control", "no-store");
    return c.json(await quotePublicInvoice(deps, c.req.param("token")), 201);
  });
