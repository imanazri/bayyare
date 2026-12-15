import { getFiatCurrency } from "../currencies/iso4217";
import { Decimal } from "./decimal";

/** Minor units for a fiat currency. Throws for unknown/non-fiat codes — never default to 2. */
export function fiatMinorUnits(currency: string): number {
  const fiat = getFiatCurrency(currency);
  if (!fiat) throw new RangeError(`Unsupported fiat currency: "${currency}"`);
  return fiat.minorUnits;
}

/** Round half-up to the currency's ISO minor units (JPY → 0 dp, EUR → 2 dp, KWD → 3 dp). */
export function roundFiat(amount: Decimal, currency: string): Decimal {
  return amount.toDecimalPlaces(fiatMinorUnits(currency), Decimal.ROUND_HALF_UP);
}

/** Fixed-scale string for display/storage, e.g. "1000.00", "160000", "12.500". */
export function formatFiatAmount(amount: Decimal, currency: string): string {
  return roundFiat(amount, currency).toFixed(fiatMinorUnits(currency));
}
