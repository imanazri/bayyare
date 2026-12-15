// GET /api/me — verified Privy identity, embedded Solana wallet and Devnet balances. Uses
// requireAuth, so the first call after login creates the app_users row and syncs the wallet copy.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { requireAuth } from "../middleware/auth";
import { getMe, meDepsFromEnv } from "../services/me";

export const me = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  c.header("cache-control", "no-store");
  return c.json(await getMe(meDepsFromEnv(c.env), c.get("user")));
});
