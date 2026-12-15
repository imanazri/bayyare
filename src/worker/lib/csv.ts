// RFC 4180 CSV with a guard against spreadsheet formula injection.

export type CsvCell = string | null | undefined;
export type CsvColumn = { header: string; kind?: "text" | "value" };

/** Spreadsheets run cells that start with these as formulas (OWASP CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: CsvCell, kind: CsvColumn["kind"]): string {
  if (value === null || value === undefined) return "";
  // Text from users (names, descriptions) is neutralised; numbers and dates we produce are not,
  // so spreadsheets still read them as numbers.
  const safe = kind === "value" ? value : FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Header + rows → CSV text with CRLF line endings and a UTF-8 BOM (so Excel reads non-Latin text). */
export function toCsv(
  columns: readonly CsvColumn[],
  rows: ReadonlyArray<readonly CsvCell[]>,
): string {
  const lines = [columns.map((c) => cell(c.header, "text")).join(",")];
  for (const row of rows) lines.push(columns.map((c, i) => cell(row[i], c.kind)).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
