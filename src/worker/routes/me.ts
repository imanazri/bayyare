// GET /api/me — verified Privy identity, embedded Solana wallet and Devnet balances (Phase 0 spike).
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { requireSession } from "../middleware/auth";
import { getMe, meDepsFromEnv } from "../services/me";

export const me = new Hono<AppEnv>().use(requireSession).get("/", async (c) => {
  c.header("cache-control", "no-store");
  return c.json(await getMe(meDepsFromEnv(c.env), c.get("session")));
});
