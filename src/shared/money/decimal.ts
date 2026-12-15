import DecimalJs from "decimal.js";

/**
 * Project-wide Decimal constructor. Always import Decimal from here, never from "decimal.js"
 * directly, so precision and rounding are configured once. Never use JS `number` for money.
 */
export const Decimal = DecimalJs.clone({
  precision: 40,
  rounding: DecimalJs.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 40,
});
export type Decimal = InstanceType<typeof Decimal>;

const DECIMAL_STRING = /^-?\d+(\.\d+)?$/;

/** Parse a plain decimal string ("12", "-0.5", "1000.00"). Rejects exponents, NaN, empty, spaces. */
export function parseDecimal(value: string): Decimal {
  if (!DECIMAL_STRING.test(value)) throw new RangeError(`Invalid decimal string: "${value}"`);
  return new Decimal(value);
}

/**
 * Convert a JSON number from an external API (e.g. a CoinGecko price) to Decimal.
 * Uses the shortest round-trip representation, so 0.92 stays 0.92 rather than its binary expansion.
 */
export function decimalFromApiNumber(value: number): Decimal {
  if (!Number.isFinite(value)) throw new RangeError(`Non-finite number: ${value}`);
  return new Decimal(String(value));
}

/** Plain (non-exponential) string for API/DB boundaries. */
export function toDecimalString(value: Decimal): string {
  return value.toFixed();
}
