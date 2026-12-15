// Store-wide sales tax: one rate per merchant, added on top of prices or already included in them.
// Tax is worked out once per sale (never per line) and rounded half-up to the currency's minor
// units. See .claude/skills/money-math.
import { Decimal, parseDecimal } from "./decimal";
import { roundFiat } from "./fiat";

/** The tax a sale charges: a percentage, added at checkout or included in prices. */
export type TaxRule = { rate: string; inclusive: boolean };

export type TaxedAmount = { subtotal: Decimal; tax: Decimal; total: Decimal };

const RATE = /^\d{1,3}(\.\d{1,3})?$/;
const HUNDRED = new Decimal(100);

/** A tax rate as a percentage string ("6", "8.25"): 0–100 with at most 3 decimals. */
export function parseTaxRate(rate: string): Decimal {
  if (!RATE.test(rate)) throw new RangeError(`Invalid tax rate: "${rate}"`);
  const r = parseDecimal(rate);
  if (r.gt(HUNDRED)) throw new RangeError(`Tax rate above 100%: "${rate}"`);
  return r;
}

/** True for a usable rate: a percentage above 0 and at most 100, with up to 3 decimals. */
export function isTaxRate(rate: string): boolean {
  if (!RATE.test(rate)) return false;
  const r = parseDecimal(rate);
  return r.gt(0) && r.lte(HUNDRED);
}

/** "6.000" → "6", "8.250" → "8.25": the rate as people write it. */
export function formatTaxRate(rate: string): string {
  return parseTaxRate(rate).toFixed();
}

/**
 * Splits a sale into subtotal, tax and total. `lines` is the sum of the line totals.
 *   added:    tax = round(lines × r / 100);        total = lines + tax
 *   included: tax = round(lines × r / (100 + r));  subtotal = lines − tax
 * No rule (tax off) gives a zero tax and total = subtotal = lines.
 */
export function applyTax(lines: Decimal, rule: TaxRule | null, currency: string): TaxedAmount {
  if (!rule) return { subtotal: lines, tax: new Decimal(0), total: lines };
  const r = parseTaxRate(rule.rate);
  if (rule.inclusive) {
    const tax = roundFiat(lines.mul(r).div(r.add(HUNDRED)), currency);
    return { subtotal: lines.sub(tax), tax, total: lines };
  }
  const tax = roundFiat(lines.mul(r).div(HUNDRED), currency);
  return { subtotal: lines, tax, total: lines.add(tax) };
}
