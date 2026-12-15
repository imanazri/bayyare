// /api/pay/:reference — Solana Pay TRANSACTION REQUESTS: swap payments (services/swap.ts) and, on a
// public https origin, direct USDC/SOL/MYRC payments (services/pay-transaction.ts).
// Spec: https://docs.solanapay.com/spec#transaction-request (checked 2026-12-15).
//   GET  → { label, icon }               the wallet shows who's asking
//   POST { account } → { transaction, message }   an unsigned transaction for that wallet to sign
// PUBLIC (the customer's wallet has no session), the one exception to "no public data routes"
// (docs/decisions.md, 2026-12-15). It only answers for an active, unexpired request of an
// unpaid sale, found by its reference (32 random bytes), and reveals only the shop's name and a
// transaction that pays that sale. Rate-limited per IP, never cached.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { createJupiterClient } from "../adapters/jupiter";
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import { getPayRequestByReference, type PayRequestRecord } from "../adapters/nhost/sales";
import { createRpc } from "../adapters/solana/rpc";
import type { AppEnv } from "../env";
import { AppError } from "../middleware/errors";
import { rateLimit } from "../middleware/rate-limit";
import { withDb } from "../services/db";
import { marketDepsFromEnv } from "../services/market";
import { payConfigFromEnv } from "../services/pay-config";
import { buildTransferTransaction } from "../services/pay-transaction";
import { buildPayTransaction, type SwapDeps } from "../services/swap";
import { swapConfigFromEnv } from "../services/swap-config";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const postBody = z.object({ account: z.string().regex(BASE58) });

function deps(env: Env): SwapDeps {
  const pay = payConfigFromEnv(env);
  const swap = swapConfigFromEnv(env, pay);
  return {
    market: marketDepsFromEnv(env),
    swap,
    rpc: createRpc(env.SOLANA_RPC_URL),
    jupiter: createJupiterClient(swap.jupiterApiKey),
    now: Date.now,
  };
}

/** The request a wallet may still pay, or an error a wallet can show. */
async function payable(env: Env, reference: string, now: number): Promise<PayRequestRecord> {
  if (!BASE58.test(reference)) throw new AppError(404, "not_found", "Payment request not found");
  const db = createNhostClient(nhostConfigFromEnv(env));
  const req = await withDb(() => getPayRequestByReference(db, reference));
  if (!req) throw new AppError(404, "not_found", "Payment request not found");
  if (
    req.status !== "active" ||
    Date.parse(req.expiresAt) <= now ||
    req.sale.status !== "awaiting_payment"
  ) {
    throw new AppError(410, "request_expired", "This QR has expired. Ask the shop for a new one.");
  }
  return req;
}

/**
 * Errors as the standard shape plus a top-level `message`, which wallets show to the customer.
 * Never a raw provider or GraphQL error (AppError messages are written for people).
 */
function fail(err: unknown) {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: { message: err.message, error: { code: err.code, message: err.message } },
    };
  }
  console.warn("pay route failed:", (err as Error).message);
  const message = "Couldn't prepare the payment. Try again.";
  return { status: 503, body: { message, error: { code: "unavailable", message } } };
}

export const pay = new Hono<AppEnv>()
  .use(
    cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Content-Type"] }),
  )
  .use(rateLimit("pay"))
  .use(async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  })
  .get("/:reference", async (c) => {
    try {
      const req = await payable(c.env, c.req.param("reference"), Date.now());
      const origin = new URL(c.req.url).origin;
      return c.json({
        label: req.sale.businessName?.trim() || "Shop",
        icon: `${origin}/apple-touch-icon.png`,
      });
    } catch (err) {
      const f = fail(err);
      return c.json(f.body, f.status as 404);
    }
  })
  .post("/:reference", async (c) => {
    try {
      const body = postBody.safeParse(await c.req.json().catch(() => null));
      if (!body.success) throw new AppError(400, "invalid_request", "That isn't a Solana account");
      const d = deps(c.env);
      const req = await payable(c.env, c.req.param("reference"), d.now());
      return c.json(
        req.payWith
          ? await buildPayTransaction(d, req, body.data.account)
          : await buildTransferTransaction(d, req, body.data.account),
      );
    } catch (err) {
      const f = fail(err);
      return c.json(f.body, f.status as 400);
    }
  });
