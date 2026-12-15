import { parseDecimal } from "@shared/money";

/** The analytics periods every page offers (Overview, Sales, Products). */
export type Range = "today" | "7d" | "30d" | "month";

export const RANGES: ReadonlyArray<{ value: Range; label: string }> = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "month", label: "This month" },
];

const DAY = 86_400_000;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Inclusive UTC dates (the server's analytics days are UTC). */
export function rangeDates(range: Range, now = Date.now()): { from: string; to: string } {
  const to = utcDay(now);
  if (range === "today") return { from: to, to };
  if (range === "7d") return { from: utcDay(now - 6 * DAY), to };
  if (range === "30d") return { from: utcDay(now - 29 * DAY), to };
  return { from: `${to.slice(0, 8)}01`, to };
}

/** "+12%" / "−5%" vs the previous period; null when there's nothing to compare with. */
export function change(current: string, previous: string): string | null {
  const prev = parseDecimal(previous);
  if (prev.isZero()) return null;
  const pct = parseDecimal(current).minus(prev).div(prev).mul(100).toDecimalPlaces(0);
  return `${pct.isNegative() ? "−" : "+"}${pct.abs().toFixed(0)}%`;
}

/** What the previous period is called next to a change figure. */
export const previousLabel = (range: Range) =>
  range === "today" ? "yesterday" : "previous period";

/**
 * A part's share of a whole as a whole-number percent string ("42%"), and as a 0–100 decimal
 * string for bar widths. "0%" when the whole is zero.
 */
export function share(part: string, whole: string): { text: string; width: string } {
  const w = parseDecimal(whole);
  if (w.isZero()) return { text: "0%", width: "0" };
  const pct = parseDecimal(part).div(w).mul(100);
  return { text: `${pct.toDecimalPlaces(0).toFixed(0)}%`, width: pct.toDecimalPlaces(2).toFixed() };
}
