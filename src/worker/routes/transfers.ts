// Phase 0 spike: POST /api/transfers/{prepare,submit,status}. All require a Privy session.
// Becomes the payments routes in Phase 2 (PLAN §12: /api/payments/prepare + /verify).
import {
  prepareTransferInput,
  submitTransferInput,
  verifyTransferInput,
} from "@shared/schemas/transfer";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireSession } from "../middleware/auth";
import {
  prepareTransfer,
  submitTransfer,
  transferDepsFromEnv,
  transferStatus,
} from "../services/transfer";

export const transfers = new Hono<AppEnv>()
  .use(requireSession)
  .post("/prepare", validate("json", prepareTransferInput), async (c) =>
    c.json(
      await prepareTransfer(transferDepsFromEnv(c.env), c.get("session"), c.req.valid("json")),
    ),
  )
  .post("/submit", validate("json", submitTransferInput), async (c) =>
    c.json(await submitTransfer(transferDepsFromEnv(c.env), c.get("session"), c.req.valid("json"))),
  )
  .post("/status", validate("json", verifyTransferInput), async (c) =>
    c.json(
      await transferStatus(
        transferDepsFromEnv(c.env),
        c.get("session"),
        c.req.valid("json").reference,
      ),
    ),
  );
