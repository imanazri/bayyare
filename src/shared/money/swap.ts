// Amounts for paying in a swap token (src/shared/swap-tokens.ts): how much of the token covers an
// exact USDC amount, and how far a route's price strays from the market price. Base units are
// bigint, prices are Decimal. Never JS numbers.
import { Decimal } from "./decimal";

const BPS = new Decimal(10_000);

export const pow10 = (decimals: number) => new Decimal(10).pow(decimals);

/** base units → decimal string at the token's full scale ("123450000", 6 → "123.450000"). */
export function tokenBaseUnitsToDecimalString(baseUnits: bigint, decimals: number): string {
  return new Decimal(baseUnits.toString()).div(pow10(decimals)).toFixed(decimals);
}

/**
 * Base units of a token to swap so the route covers `usdcBaseUnits` (6 dp) at market prices, plus
 * `bufferBps` for slippage and fees. Rounded UP, so the customer never comes up short because of
 * rounding; any surplus USDC from the swap stays in the customer's wallet.
 */
export function tokenInForUsdc(input: {
  usdcBaseUnits: bigint;
  usdcUsd: Decimal;
  tokenUsd: Decimal;
  tokenDecimals: number;
  bufferBps: number;
}): bigint {
  const { usdcUsd, tokenUsd } = input;
  if (!usdcUsd.isFinite() || usdcUsd.lte(0) || !tokenUsd.isFinite() || tokenUsd.lte(0)) {
    throw new RangeError("Prices must be positive numbers");
  }
  if (input.usdcBaseUnits <= 0n) throw new RangeError("Amount must be positive");
  if (!Number.isInteger(input.bufferBps) || input.bufferBps < 0 || input.bufferBps > 5_000) {
    throw new RangeError("Buffer must be 0–5000 bps");
  }
  const usdc = new Decimal(input.usdcBaseUnits.toString()).div(pow10(6));
  const tokens = usdc
    .mul(usdcUsd)
    .div(tokenUsd)
    .mul(BPS.plus(input.bufferBps).div(BPS))
    .mul(pow10(input.tokenDecimals))
    .toDecimalPlaces(0, Decimal.ROUND_CEIL);
  return BigInt(tokens.toFixed(0));
}

/**
 * The USD price of one token implied by a route: `usdcOut` USDC (6 dp, worth `usdcUsd` each) for
 * `tokenIn` base units.
 */
export function impliedTokenUsd(input: {
  tokenIn: bigint;
  tokenDecimals: number;
  usdcOut: bigint;
  usdcUsd: Decimal;
}): Decimal {
  if (input.tokenIn <= 0n || input.usdcOut <= 0n) throw new RangeError("Amounts must be positive");
  const tokens = new Decimal(input.tokenIn.toString()).div(pow10(input.tokenDecimals));
  const usdc = new Decimal(input.usdcOut.toString()).div(pow10(6));
  return usdc.mul(input.usdcUsd).div(tokens);
}

/** |a − b| / b in basis points, rounded up. */
export function deviationBps(a: Decimal, b: Decimal): number {
  if (b.lte(0)) throw new RangeError("Reference price must be positive");
  return a.minus(b).abs().div(b).mul(BPS).toDecimalPlaces(0, Decimal.ROUND_CEIL).toNumber();
}

/**
 * Price of token A in token B (UI units) from an Orca Whirlpool's sqrt price (Q64.64):
 * (sqrtPrice / 2^64)² × 10^(decimalsA − decimalsB).
 */
export function whirlpoolPrice(
  sqrtPriceX64: bigint,
  decimalsA: number,
  decimalsB: number,
): Decimal {
  const sqrt = new Decimal(sqrtPriceX64.toString()).div(new Decimal(2).pow(64));
  return sqrt.pow(2).mul(pow10(decimalsA - decimalsB));
}

/** sqrt price (Q64.64) for a price of token A in token B (UI units): the inverse of the above. */
export function whirlpoolSqrtPrice(price: Decimal, decimalsA: number, decimalsB: number): bigint {
  if (price.lte(0)) throw new RangeError("Price must be positive");
  const raw = price.div(pow10(decimalsA - decimalsB));
  return BigInt(
    raw.sqrt().mul(new Decimal(2).pow(64)).toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed(0),
  );
}

// ── Whirlpool liquidity (the Devnet pool script, scripts/devnet-swap-pools.ts) ────────────────
// Concentrated-liquidity math in Q64.64 sqrt prices, as Orca's program does it. Ticks are
// integers (1.0001^tick is the raw price of A in B), not money.

const Q64 = 2n ** 64n;
const TICK_BASE = new Decimal("1.0001");

/** sqrt price (Q64.64) at a tick: sqrt(1.0001^tick) × 2^64, rounded down. */
export function sqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick)) throw new RangeError("Tick must be an integer");
  return BigInt(
    TICK_BASE.pow(tick)
      .sqrt()
      .mul(new Decimal(2).pow(64))
      .toDecimalPlaces(0, Decimal.ROUND_DOWN)
      .toFixed(0),
  );
}

/** The tick whose price range holds `sqrtPriceX64` (the greatest tick at or below it). */
export function tickAtSqrtPrice(sqrtPriceX64: bigint): number {
  const raw = new Decimal(sqrtPriceX64.toString()).div(new Decimal(2).pow(64)).pow(2);
  let tick = Math.floor(raw.ln().div(TICK_BASE.ln()).toNumber());
  // Correct the last step of floating error against the exact definition.
  while (sqrtPriceAtTick(tick + 1) <= sqrtPriceX64) tick++;
  while (sqrtPriceAtTick(tick) > sqrtPriceX64) tick--;
  return tick;
}

/** Round a tick down (or up) to a multiple of the pool's tick spacing. */
export function alignTick(tick: number, spacing: number, up = false): number {
  const q = Math.floor(tick / spacing) * spacing;
  return up && q < tick ? q + spacing : q;
}

/** Liquidity that `amountB` of token B provides between `sqrtLower` and the current price. */
export function liquidityForAmountB(
  amountB: bigint,
  sqrtLower: bigint,
  sqrtCurrent: bigint,
): bigint {
  if (sqrtCurrent <= sqrtLower) throw new RangeError("Current price must be above the lower bound");
  return (amountB * Q64) / (sqrtCurrent - sqrtLower);
}

/** Liquidity that `amountA` of token A provides between the current price and `sqrtUpper`. */
export function liquidityForAmountA(
  amountA: bigint,
  sqrtCurrent: bigint,
  sqrtUpper: bigint,
): bigint {
  if (sqrtUpper <= sqrtCurrent) throw new RangeError("Current price must be below the upper bound");
  return (amountA * ((sqrtCurrent * sqrtUpper) / Q64)) / (sqrtUpper - sqrtCurrent);
}

/** Token amounts (rounded up) a position of `liquidity` needs with the price inside its range. */
export function amountsForLiquidity(
  liquidity: bigint,
  sqrtLower: bigint,
  sqrtCurrent: bigint,
  sqrtUpper: bigint,
): { a: bigint; b: bigint } {
  const ceilDiv = (n: bigint, d: bigint) => (n + d - 1n) / d;
  const a = ceilDiv(liquidity * Q64 * (sqrtUpper - sqrtCurrent), sqrtCurrent * sqrtUpper);
  const b = ceilDiv(liquidity * (sqrtCurrent - sqrtLower), Q64);
  return { a, b };
}

/**
 * Output of an exact-input Whirlpool swap at the pool's current liquidity, after the pool fee
 * (`feeRate` in millionths: 3000 = 0.3 %). Exact while the swap stays inside the current range;
 * an upper bound when it would cross out of it, so a shortfall here means the swap can't pay.
 */
export function whirlpoolSwapOut(input: {
  liquidity: bigint;
  sqrtPrice: bigint;
  amountIn: bigint;
  aToB: boolean;
  feeRate: number;
}): bigint {
  const { liquidity: l, sqrtPrice: p } = input;
  if (l <= 0n || p <= 0n || input.amountIn <= 0n) return 0n;
  const net = (input.amountIn * (1_000_000n - BigInt(input.feeRate))) / 1_000_000n;
  if (input.aToB) {
    // Selling A lowers the price: √P' = L·√P / (L + Δa·√P), then Δb = L·(√P − √P').
    const next = (l * p) / (l + (net * p) / Q64);
    return (l * (p - next)) / Q64;
  }
  // Selling B raises it: √P' = √P + Δb / L, then Δa = L·(√P' − √P) / (√P·√P').
  const next = p + (net * Q64) / l;
  return (l * (next - p) * Q64) / (p * next);
}
