// GET /api/exports/{sales,items,payments,products}.csv?from&to — the owner's records as CSV.
import { type ExportFile, exportParam, exportQuery } from "@shared/schemas/export";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { buildExport } from "../services/exports";

export const exportsRouter = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/:file", validate("param", exportParam), validate("query", exportQuery), async (c) => {
    const { file } = c.req.valid("param");
    const range = c.req.valid("query");
    const name = file.replace(/\.csv$/, "") as ExportFile;
    const csv = await buildExport(c.var.db, c.var.user.userId, name, range, c.env.SOLANA_NETWORK);
    const filename = name === "products" ? "products.csv" : `${name}-${range.from}_${range.to}.csv`;
    return c.body(csv, 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    });
  });
