// Invoice/bill totals — docs/PLAN.md §11, .claude/skills/money-math. Pure; the server is the
// source of truth, the web form uses the same function for live previews.
import { parseDecimal } from "./decimal";
import { fiatMinorUnits, roundFiat } from "./fiat";

export type InvoiceLineInput = { quantity: string; unitPrice: string };
export type InvoiceTotalsInput = {
  currency: string;
  items: readonly InvoiceLineInput[];
  /** Percentage 0–100 as a decimal string. */
  discountPercent: string;
  /** Single user-entered percentage 0–100, applied AFTER discount. */
  taxPercent: string;
};
export type InvoiceTotals = {
  /** Fixed-scale decimal strings in the currency's minor units, e.g. "1000.00", "160000". */
  lineTotals: string[];
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  total: string;
};

const HUNDRED = parseDecimal("100");

export function computeInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotals {
  const { currency } = input;
  const scale = fiatMinorUnits(currency); // throws for unsupported/non-fiat codes
  const discountPct = parseDecimal(input.discountPercent);
  const taxPct = parseDecimal(input.taxPercent);
  if (discountPct.isNegative() || discountPct.gt(HUNDRED)) {
    throw new RangeError("Discount must be between 0 and 100%");
  }
  if (taxPct.isNegative() || taxPct.gt(HUNDRED)) {
    throw new RangeError("Tax must be between 0 and 100%");
  }
  if (input.items.length === 0) throw new RangeError("Add at least one line item");

  const lines = input.items.map(({ quantity, unitPrice }) => {
    const q = parseDecimal(quantity);
    const p = parseDecimal(unitPrice);
    if (!q.gt(0)) throw new RangeError("Quantity must be greater than 0");
    if (p.isNegative()) throw new RangeError("Unit price can't be negative");
    return roundFiat(q.mul(p), currency);
  });

  const subtotal = lines.reduce((sum, l) => sum.add(l), parseDecimal("0"));
  const discount = roundFiat(subtotal.mul(discountPct).div(HUNDRED), currency);
  const taxable = subtotal.sub(discount);
  const tax = roundFiat(taxable.mul(taxPct).div(HUNDRED), currency);
  const total = taxable.add(tax);

  return {
    lineTotals: lines.map((l) => l.toFixed(scale)),
    subtotal: subtotal.toFixed(scale),
    discountAmount: discount.toFixed(scale),
    taxAmount: tax.toFixed(scale),
    total: total.toFixed(scale),
  };
}
