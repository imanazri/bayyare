import { z } from "zod";
import { isoDate } from "./common";

/** The CSV files a merchant can export (records for an accountant; no tax filing). */
export const EXPORT_FILES = ["sales", "items", "payments", "products"] as const;
export type ExportFile = (typeof EXPORT_FILES)[number];

/** GET /api/exports/:file.csv?from&to — inclusive calendar dates (UTC). products ignores them. */
export const exportQuery = z.object({ from: isoDate, to: isoDate }).refine((v) => v.from <= v.to, {
  message: "The start date can't be after the end date",
  path: ["to"],
});
export type ExportQuery = z.infer<typeof exportQuery>;

export const exportParam = z.object({
  file: z.enum(EXPORT_FILES.map((f) => `${f}.csv`) as [string, ...string[]], "Unknown export file"),
});
