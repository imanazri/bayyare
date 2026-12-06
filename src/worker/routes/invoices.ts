// /api/invoices — receivables (invoices) and payables (bills), owner-scoped (§11, §12).
import { createInvoiceInput, listInvoicesQuery, updateInvoiceInput } from "@shared/schemas/invoice";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import {
  createOwnInvoice,
  deleteOwnDraft,
  getOwnInvoice,
  type InvoiceDeps,
  issueOwnInvoice,
  listOwnInvoices,
  quoteOwnBill,
  updateOwnDraft,
  voidOwnInvoice,
} from "../services/invoices";
import { marketDepsFromEnv } from "../services/market";
import { quoteDepsFromEnv } from "../services/quote";

const idParam = z.object({ id: z.uuid("Invoice not found") });
const deps = (c: { env: Env; var: { db: InvoiceDeps["db"] } }): InvoiceDeps => ({
  db: c.var.db,
  market: marketDepsFromEnv(c.env),
});

export const invoices = new Hono<AppEnv>()
  .use(requireAuth)
  .use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  })
  .get("/", validate("query", listInvoicesQuery), async (c) =>
    c.json({
      invoices: await listOwnInvoices(deps(c), c.var.user.userId, c.req.valid("query").direction),
    }),
  )
  .post("/", validate("json", createInvoiceInput), async (c) =>
    c.json(await createOwnInvoice(deps(c), c.var.user.userId, c.req.valid("json")), 201),
  )
  .get("/:id", validate("param", idParam), async (c) =>
    c.json(await getOwnInvoice(deps(c), c.var.user.userId, c.req.valid("param").id)),
  )
  .patch("/:id", validate("param", idParam), validate("json", updateInvoiceInput), async (c) =>
    c.json(
      await updateOwnDraft(
        deps(c),
        c.var.user.userId,
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    ),
  )
  .post("/:id/issue", validate("param", idParam), async (c) =>
    c.json(await issueOwnInvoice(deps(c), c.var.user.userId, c.req.valid("param").id)),
  )
  .post("/:id/quote", validate("param", idParam), async (c) => {
    const qd = quoteDepsFromEnv(c.env, c.var.db, marketDepsFromEnv(c.env));
    return c.json(await quoteOwnBill(qd, c.var.user.userId, c.req.valid("param").id), 201);
  })
  .post("/:id/void", validate("param", idParam), async (c) =>
    c.json(await voidOwnInvoice(deps(c), c.var.user.userId, c.req.valid("param").id)),
  )
  .delete("/:id", validate("param", idParam), async (c) => {
    await deleteOwnDraft(deps(c), c.var.user.userId, c.req.valid("param").id);
    return c.body(null, 204);
  });
