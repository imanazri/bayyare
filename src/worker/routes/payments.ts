// POST /api/payments/{prepare,submit,verify} — PLAN §10, §12.
// prepare/submit need a Privy session (the payer; no business profile needed for customers).
// verify is public and rate-limited: it only re-checks the chain by reference and settles.
import {
  preparePaymentInput,
  submitPaymentInput,
  verifyPaymentInput,
} from "@shared/schemas/payment";
import { Hono } from "hono";
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireSession } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import { marketDepsFromEnv } from "../services/market";
import {
  paymentDepsFromEnv,
  preparePayment,
  submitPayment,
  verifyPayment,
} from "../services/payments";

const deps = (env: Env) =>
  paymentDepsFromEnv(env, createNhostClient(nhostConfigFromEnv(env)), marketDepsFromEnv(env));

export const payments = new Hono<AppEnv>()
  .use(async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
    console.info(`[payments] ${c.req.method} ${new URL(c.req.url).pathname} → ${c.res.status}`);
  })
  .post("/prepare", requireSession, validate("json", preparePaymentInput), async (c) =>
    c.json(await preparePayment(deps(c.env), c.var.session, c.req.valid("json").reference)),
  )
  .post("/submit", requireSession, validate("json", submitPaymentInput), async (c) =>
    c.json(await submitPayment(deps(c.env), c.var.session, c.req.valid("json"))),
  )
  .post("/verify", rateLimit("payment-verify"), validate("json", verifyPaymentInput), async (c) =>
    c.json(await verifyPayment(deps(c.env), c.req.valid("json").reference)),
  );
