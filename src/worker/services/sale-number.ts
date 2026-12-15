// The sale number and the one-line order summary a customer's wallet shows. Its own module so the
// payment builders (pay-transaction, swap) can use it without importing services/sales.
import { parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";

export const saleNumber = (seq: number) => `S-${String(seq).padStart(4, "0")}`;

/**
 * What a customer's wallet shows as the payment's message: "Order S-0042 · 9.00 MYR". The shop's
 * name is the request's label, so it isn't repeated here.
 */
export function orderLine(sale: { seq: number; total: string; currency: string }): string {
  const total = formatFiatAmount(parseDecimal(sale.total), sale.currency);
  return `Order ${saleNumber(sale.seq)} · ${total} ${sale.currency.toUpperCase()}`;
}
