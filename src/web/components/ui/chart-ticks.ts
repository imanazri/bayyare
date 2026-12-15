import { Decimal, parseDecimal } from "@shared/money/decimal";

/**
 * Which points get an x-axis label: `count` evenly spaced indices from the first to the last
 * (always both ends), or every index when there are no more points than that.
 */
export function tickIndices(length: number, count: number): number[] {
  if (length <= 0) return [];
  if (length <= count) return Array.from({ length }, (_, i) => i);
  const last = length - 1;
  const out = new Set<number>();
  for (let k = 0; k < count; k++) out.add(Math.round((k * last) / (count - 1)));
  return [...out];
}

const tickFmt = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "Dec 9" for a `yyyy-mm-dd` UTC day: the short form x-axis labels use. */
export function tickDate(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? isoDate : tickFmt.format(d);
}

/**
 * The top of a y-axis: the smallest 1, 2 or 5 × 10ᵏ at or above `max` (a decimal string), so the
 * gridlines at 0, half and the top read as round values. "1" when `max` isn't positive.
 */
export function niceMax(max: string, { even = false }: { even?: boolean } = {}): string {
  const m = parseDecimal(max);
  if (m.lte(0)) return even ? "2" : "1";
  const exp = Math.floor(Math.log10(m.toNumber()));
  // `even` (for counts): 2, 4 or 10 × 10ᵏ, never below 2, so half the top is a whole number.
  const factors = even ? [2, 4, 10] : [1, 2, 5];
  for (const e of [exp - 1, exp, exp + 1]) {
    if (even && e < 0) continue;
    const step = new Decimal(10).pow(e);
    for (const f of factors) {
      const v = step.mul(f);
      if (v.gte(m)) return v.toFixed();
    }
  }
  return new Decimal(10).pow(exp + 2).toFixed();
}

const SUFFIXES = [
  { at: "1000000000", s: "B" },
  { at: "1000000", s: "M" },
  { at: "1000", s: "K" },
] as const;

/** Short y-axis money: "MYR 0", "MYR 2.5K", "IDR 12M". Decimal maths, never a JS number. */
export function compactMoney(value: string, currency: string): string {
  const v = parseDecimal(value);
  const code = currency.toUpperCase();
  for (const { at, s } of SUFFIXES) {
    if (v.abs().gte(at)) {
      return `${code} ${v.div(at).toDecimalPlaces(1).toFixed().replace(/\.0$/, "")}${s}`;
    }
  }
  return `${code} ${v.toDecimalPlaces(v.abs().lt(10) && !v.isInteger() ? 1 : 0).toFixed()}`;
}

/** Short y-axis count: "0", "15", "1.2K". */
export function compactCount(value: string): string {
  return compactMoney(value, "").trim();
}
