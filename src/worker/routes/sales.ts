// /api/sales — the POS. Manual sales, Solana QR checkout, asset switching, payment sync, void.
// Prices, amounts and wallets are server-side; the client only sends product ids and quantities.
import {
  checkoutInput,
  listSalesQuery,
  recordSaleInput,
  switchAssetInput,
} from "@shared/schemas/sale";
import { Hono } from "hono";
import { z } from "zod";
import { createRpc } from "../adapters/solana/rpc";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { marketDepsFromEnv } from "../services/market";
import { payConfigFromEnv } from "../services/pay-config";
import {
  checkout,
  getSaleDto,
  listSales,
  nextSaleNumber,
  recordSale,
  type SaleDeps,
  switchAsset,
  voidSale,
} from "../services/sales";
import { type SettlementDeps, syncSale } from "../services/settlement";
import { swapConfigFromEnv } from "../services/swap-config";

const idParam = z.object({ id: z.uuid("Sale not found") });

function deps(c: {
  env: Env;
  var: AppEnv["Variables"];
  req: { url: string };
}): SaleDeps & SettlementDeps {
  const pay = payConfigFromEnv(c.env);
  const swap = swapConfigFromEnv(c.env, pay);
  return {
    db: c.var.db,
    market: marketDepsFromEnv(c.env),
    pay,
    swap,
    // Wallets fetch the swap transaction from here, so it must be the app's public https origin.
    payBaseUrl: swap.publicAppUrl ?? new URL(c.req.url).origin,
    rpc: createRpc(c.env.SOLANA_RPC_URL),
    now: Date.now,
  };
}

export const sales = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", validate("query", listSalesQuery), async (c) =>
    c.json(await listSales(deps(c), c.var.user, c.req.valid("query"))),
  )
  .post("/", validate("json", recordSaleInput), async (c) =>
    c.json(await recordSale(deps(c), c.var.user, c.req.valid("json")), 201),
  )
  .get("/next-number", async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await nextSaleNumber(deps(c), c.var.user));
  })
  .post("/checkout", validate("json", checkoutInput), async (c) =>
    c.json(await checkout(deps(c), c.var.user, c.req.valid("json")), 201),
  )
  .get("/:id", validate("param", idParam), async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await getSaleDto(deps(c), c.var.user, c.req.valid("param").id));
  })
  .post("/:id/request", validate("param", idParam), validate("json", switchAssetInput), async (c) =>
    c.json(
      await switchAsset(
        deps(c),
        c.var.user,
        c.req.valid("param").id,
        c.req.valid("json").asset,
        c.req.valid("json").payToken,
      ),
    ),
  )
  .post("/:id/sync", validate("param", idParam), async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await syncSale(deps(c), c.var.user, c.req.valid("param").id));
  })
  .post("/:id/void", validate("param", idParam), async (c) =>
    c.json(await voidSale(deps(c), c.var.user, c.req.valid("param").id)),
  );
