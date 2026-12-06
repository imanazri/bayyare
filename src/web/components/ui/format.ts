import { getFiatCurrency } from "@shared/currencies";

/**
 * Display a fiat decimal string (e.g. "1086.50") in its currency with ISO minor units.
 * The decimal string goes straight to Intl (NumberFormat v3 accepts strings exactly), so large
 * amounts never pass through a float.
 */
export function formatFiat(amount: string, currency: string): string {
  const fiat = getFiatCurrency(currency);
  const code = currency.toUpperCase();
  if (!fiat) return `${amount} ${code}`;
  try {
    const fmt = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      currencyDisplay: "code",
      minimumFractionDigits: fiat.minorUnits,
      maximumFractionDigits: fiat.minorUnits,
    });
    // TS's lib typing lacks the string overload of NumberFormat.format (ES2023, all modern browsers).
    return (fmt.format as unknown as (value: string) => string)(amount);
  } catch {
    return `${amount} ${code}`;
  }
}

/** USDC decimal string → "1,086.956522" (group the whole part, up to 6 dp, at least 2). No floats. */
export function formatUsdc(value: string): string {
  const [whole = "0", frac = ""] = value.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${trimmed.padEnd(2, "0")}`;
}

/** "2026-12-31" → "31 Dec 2026" (rendered in UTC so the calendar date never shifts). */
export function formatDate(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/** Local calendar date as YYYY-MM-DD, optionally offset by whole days. */
export function localIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** ISO timestamp → "6 Dec 2026, 14:05" in the viewer's local time. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** "7mqxAbc…kM4p" for addresses and signatures (display only; always offer the full value too). */
export function shortenMiddle(value: string, keep = 4): string {
  return value.length <= keep * 2 + 1 ? value : `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

/** Trim trailing fractional zeros from a decimal string: "151.230000" → "151.23". No floats. */
export function trimDecimal(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}
