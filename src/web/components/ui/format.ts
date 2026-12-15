import { getFiatCurrency } from "@shared/currencies";
import { type Decimal, parseDecimal } from "@shared/money";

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

/**
 * Price of 1 unit of a coin in `currency` with its local symbol: "$1.0001", "€0.9196", "₹92.72",
 * "RM 585.02", "$0.00001772". Two decimals from 10 up; below that four, or as many as it takes to
 * show four significant digits (so a stablecoin's wobble and a meme coin's price both show).
 */
export function formatRate(price: string, currency: string): string {
  const code = currency.toUpperCase();
  let d: Decimal;
  try {
    d = parseDecimal(price);
  } catch {
    return `${price} ${code}`;
  }
  const dp = d.gte(10) ? 2 : Math.min(12, Math.max(4, d.toSignificantDigits(4).decimalPlaces()));
  try {
    const fmt = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
      currencyDisplay: "symbol",
      minimumFractionDigits: dp,
      maximumFractionDigits: dp,
    });
    return (fmt.format as unknown as (v: string) => string)(d.toFixed(dp));
  } catch {
    return `${d.toFixed(dp)} ${code}`;
  }
}

/**
 * A fiat decimal string with its local symbol and ISO minor units, for headline figures: "$19.00",
 * "€17.47", "¥2,858", "CA$27.17", "KWD 5.835" (the same symbols as the USDC rate pill, so a
 * dollar that isn't the US dollar says so). Unknown codes fall back to formatFiat.
 */
export function formatFiatSymbol(amount: string, currency: string): string {
  const fiat = getFiatCurrency(currency);
  if (!fiat) return formatFiat(amount, currency);
  try {
    const fmt = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency.toUpperCase(),
      currencyDisplay: "symbol",
      minimumFractionDigits: fiat.minorUnits,
      maximumFractionDigits: fiat.minorUnits,
    });
    // String overload keeps full decimal precision (see formatFiat).
    return (fmt.format as unknown as (v: string) => string)(amount);
  } catch {
    return formatFiat(amount, currency);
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

/**
 * A USDC decimal string for headlines and chart labels: whole USDC from 1,000 up, else 2 dp, half
 * up, grouped ("4,280", "99.99"). Pass `dp` to fix the decimals (e.g. 2 for a column of amounts
 * that should line up). Decimal math only, no float.
 */
export function formatUsdcCompact(value: string, fixedDp?: number): string {
  let d: Decimal;
  try {
    d = parseDecimal(value);
  } catch {
    return value;
  }
  const dp = fixedDp ?? (d.abs().gte(1000) ? 0 : 2);
  const [whole = "0", frac] = d
    .toFixed(dp) /* project Decimal rounds half up */
    .split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${grouped}.${frac}` : grouped;
}

/** Localised currency name ("US Dollar") for an ISO code, falling back to the upper-cased code. */
export function currencyName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "currency" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code.toUpperCase();
  }
}
