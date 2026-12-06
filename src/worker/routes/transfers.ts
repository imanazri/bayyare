// POST /api/transfers/{prepare,submit,status}: wallet-to-wallet USDC transfers (PLAN §6 D).
// Verified transfers are recorded as EXTERNAL_TRANSFER payments: history only, never business
// income or expense.
import {
  prepareTransferInput,
  submitTransferInput,
  verifyTransferInput,
} from "@shared/schemas/transfer";
import { Hono } from "hono";
import { recordExternalTransfer } from "../adapters/nhost/payments";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import {
  prepareTransfer,
  submitTransfer,
  transferDepsFromEnv,
  transferRecord,
  transferStatus,
} from "../services/transfer";

export const transfers = new Hono<AppEnv>()
  .use(requireAuth)
  // Spike diagnostics: one line per call with path + status. No bodies, tokens or keys.
  .use(async (c, next) => {
    await next();
    console.info(`[transfers] ${c.req.method} ${new URL(c.req.url).pathname} → ${c.res.status}`);
  })
  .post("/prepare", validate("json", prepareTransferInput), async (c) =>
    c.json(
      await prepareTransfer(transferDepsFromEnv(c.env), c.get("session"), c.req.valid("json")),
    ),
  )
  .post("/submit", validate("json", submitTransferInput), async (c) =>
    c.json(await submitTransfer(transferDepsFromEnv(c.env), c.get("session"), c.req.valid("json"))),
  )
  .post("/status", validate("json", verifyTransferInput), async (c) => {
    const deps = transferDepsFromEnv(c.env);
    const status = await transferStatus(deps, c.var.session, c.req.valid("json").reference);
    try {
      const record = await transferRecord(deps, c.var.session, status);
      if (record) await recordExternalTransfer(c.var.db, c.var.user.userId, record);
    } catch (err) {
      // History is best effort; the transfer itself is final on-chain either way.
      console.warn("[transfers] could not record transfer:", (err as Error).message);
    }
    return c.json(status);
  });
