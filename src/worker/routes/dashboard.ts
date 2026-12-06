// GET /api/dashboard — balances, verified income/expense, outstanding, recent activity (§7, §12).
import { Hono } from "hono";
import { createRpc } from "../adapters/solana/rpc";
import type { AppEnv } from "../env";
import { requireAuth } from "../middleware/auth";
import { getDashboard } from "../services/dashboard";
import { marketDepsFromEnv } from "../services/market";

export const dashboard = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  c.header("cache-control", "no-store");
  return c.json(
    await getDashboard(
      {
        db: c.var.db,
        market: marketDepsFromEnv(c.env),
        rpc: createRpc(c.env.SOLANA_RPC_URL),
        network: c.env.SOLANA_NETWORK,
        usdcMint: c.env.USDC_MINT,
      },
      c.var.user.userId,
    ),
  );
});
