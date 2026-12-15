import { USDC_DECIMALS } from "../domain";
import { Decimal, parseDecimal } from "./decimal";
import { formatFiatAmount } from "./fiat";

const SCALE = new Decimal(10).pow(USDC_DECIMALS);

/**
 * USDC base units required to settle `fiatTotal` given the USDC price in that fiat currency.
 * `payable = fiatTotal / price`, rounded UP to the smallest USDC unit so we never underquote.
 * (docs/PLAN.md §9)
 */
export function quoteUsdcBaseUnits(fiatTotal: Decimal, usdcPriceInFiat: Decimal): bigint {
  if (!usdcPriceInFiat.isFinite() || usdcPriceInFiat.lte(0)) {
    throw new RangeError("USDC price must be a positive number");
  }
  if (!fiatTotal.isFinite() || fiatTotal.lte(0)) {
    throw new RangeError("Fiat total must be a positive number");
  }
  const units = fiatTotal.div(usdcPriceInFiat).mul(SCALE).toDecimalPlaces(0, Decimal.ROUND_CEIL);
  return BigInt(units.toFixed(0));
}

/** 1086956522n → "1086.956522" (always 6 dp). */
export function usdcBaseUnitsToDecimalString(baseUnits: bigint): string {
  return new Decimal(baseUnits.toString()).div(SCALE).toFixed(USDC_DECIMALS);
}

/** "1086.956522" → 1086956522n. Rejects more than 6 decimal places rather than rounding. */
export function usdcDecimalStringToBaseUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
  if (!match) throw new RangeError(`Invalid USDC amount: "${value}"`);
  const [, whole = "0", frac = ""] = match;
  return BigInt(whole) * 10n ** BigInt(USDC_DECIMALS) + BigInt(frac.padEnd(USDC_DECIMALS, "0"));
}

/** Indicative fiat value of a USDC amount (unrounded; round with roundFiat for display/storage). */
export function usdcBaseUnitsToFiat(baseUnits: bigint, usdcPriceInFiat: Decimal): Decimal {
  return new Decimal(baseUnits.toString()).div(SCALE).mul(usdcPriceInFiat);
}

/**
 * Indicative value of a USDC balance (decimal string) at a reference price, as a fixed-scale
 * string in the currency's minor units: "19" USDC at 0.9196 EUR → "17.47", at 150.42 JPY →
 * "2858". For display (wallet balances); settled valuations are captured at settlement instead.
 * Throws on junk input or a currency without ISO minor units.
 */
export function usdcToIndicativeFiat(
  usdc: string,
  usdcPriceInFiat: string,
  currency: string,
): string {
  return formatFiatAmount(parseDecimal(usdc).mul(parseDecimal(usdcPriceInFiat)), currency);
}
