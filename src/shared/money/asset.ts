// Amounts in a payable asset: USDC and MYRC (6 decimals) or SOL (9 decimals, lamports); decimals
// come from the token registry. Base units are bigint; decimal strings cross API and DB
// boundaries. Never JS numbers.
import type { PayAsset } from "../domain";
import { PAY_TOKENS } from "../tokens";
import { Decimal, parseDecimal } from "./decimal";
import { formatFiatAmount } from "./fiat";

export function assetDecimals(asset: PayAsset): number {
  return PAY_TOKENS[asset].decimals;
}

const scale = (asset: PayAsset) => new Decimal(10).pow(assetDecimals(asset));

/** 1500000n USDC → "1.500000"; 1500000n SOL → "0.001500000" (always the asset's full scale). */
export function baseUnitsToDecimalString(baseUnits: bigint, asset: PayAsset): string {
  return new Decimal(baseUnits.toString()).div(scale(asset)).toFixed(assetDecimals(asset));
}

/** "1.5" → base units. Rejects more decimal places than the asset has, rather than rounding. */
export function decimalStringToBaseUnits(value: string, asset: PayAsset): bigint {
  const dp = assetDecimals(asset);
  const match = new RegExp(`^(\\d+)(?:\\.(\\d{1,${dp}}))?$`).exec(value.trim());
  if (!match) throw new RangeError(`Invalid ${asset} amount: "${value}"`);
  const [, whole = "0", frac = ""] = match;
  return BigInt(whole) * 10n ** BigInt(dp) + BigInt(frac.padEnd(dp, "0"));
}

/**
 * Base units of `asset` worth `fiatAmount`, given 1 unit of the asset priced in that fiat.
 * Rounded UP to the smallest unit, so a sale paid in the asset is never short.
 */
export function fiatToAssetBaseUnits(
  fiatAmount: Decimal,
  assetPriceInFiat: Decimal,
  asset: PayAsset,
): bigint {
  if (!assetPriceInFiat.isFinite() || assetPriceInFiat.lte(0)) {
    throw new RangeError("Price must be a positive number");
  }
  if (!fiatAmount.isFinite() || fiatAmount.lte(0)) {
    throw new RangeError("Amount must be a positive number");
  }
  const units = fiatAmount
    .div(assetPriceInFiat)
    .mul(scale(asset))
    .toDecimalPlaces(0, Decimal.ROUND_CEIL);
  return BigInt(units.toFixed(0));
}

/**
 * Indicative fiat value of an asset amount, as a fixed-scale string in the currency's minor
 * units ("2.5" SOL at 600 MYR → "1500.00"). For display; settled values are stored at settlement.
 */
export function assetToIndicativeFiat(
  amount: string,
  assetPriceInFiat: string,
  currency: string,
): string {
  return formatFiatAmount(parseDecimal(amount).mul(parseDecimal(assetPriceInFiat)), currency);
}
