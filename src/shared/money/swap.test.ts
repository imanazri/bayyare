import { describe, expect, it } from "vitest";
import { Decimal } from "./decimal";
import {
  alignTick,
  amountsForLiquidity,
  deviationBps,
  impliedTokenUsd,
  liquidityForAmountA,
  liquidityForAmountB,
  sqrtPriceAtTick,
  tickAtSqrtPrice,
  tokenBaseUnitsToDecimalString,
  tokenInForUsdc,
  whirlpoolPrice,
  whirlpoolSqrtPrice,
  whirlpoolSwapOut,
} from "./swap";

const d = (v: string) => new Decimal(v);

describe("tokenInForUsdc", () => {
  it("covers the USDC amount at market prices plus the buffer, rounded up", () => {
    // 2.154365 USDC at $1.00, JUP at $0.50, 1% buffer → 4.3518173 JUP → 4.351818 (6 dp, up).
    expect(
      tokenInForUsdc({
        usdcBaseUnits: 2_154_365n,
        usdcUsd: d("1"),
        tokenUsd: d("0.5"),
        tokenDecimals: 6,
        bufferBps: 100,
      }),
    ).toBe(4_351_818n);
  });

  it("handles BONK's 5 decimals and tiny prices", () => {
    // 1 USDC, BONK at $0.00002 → 50,000 BONK, +0.5% → 50,250 BONK = 5,025,000,000 base units.
    expect(
      tokenInForUsdc({
        usdcBaseUnits: 1_000_000n,
        usdcUsd: d("1"),
        tokenUsd: d("0.00002"),
        tokenDecimals: 5,
        bufferBps: 50,
      }),
    ).toBe(5_025_000_000n);
  });

  it("handles ZEC's 8 decimals and rounds a fraction of a base unit up", () => {
    // 3 USDC at $0.9999, ZEC at $47 → 0.0638234042… ZEC → 6382341 (8 dp, up).
    expect(
      tokenInForUsdc({
        usdcBaseUnits: 3_000_000n,
        usdcUsd: d("0.9999"),
        tokenUsd: d("47"),
        tokenDecimals: 8,
        bufferBps: 0,
      }),
    ).toBe(6_382_341n);
  });

  it("rejects non-positive prices, amounts and silly buffers", () => {
    const base = {
      usdcBaseUnits: 1n,
      usdcUsd: d("1"),
      tokenUsd: d("1"),
      tokenDecimals: 6,
      bufferBps: 0,
    };
    expect(() => tokenInForUsdc({ ...base, tokenUsd: d("0") })).toThrow(RangeError);
    expect(() => tokenInForUsdc({ ...base, usdcUsd: d("-1") })).toThrow(RangeError);
    expect(() => tokenInForUsdc({ ...base, usdcBaseUnits: 0n })).toThrow(RangeError);
    expect(() => tokenInForUsdc({ ...base, bufferBps: 9_000 })).toThrow(RangeError);
  });
});

describe("route price checks", () => {
  it("derives the token's USD price from a route", () => {
    // 4 JUP in, 2 USDC out at $1 → $0.50 a JUP.
    expect(
      impliedTokenUsd({
        tokenIn: 4_000_000n,
        tokenDecimals: 6,
        usdcOut: 2_000_000n,
        usdcUsd: d("1"),
      }).toFixed(),
    ).toBe("0.5");
  });

  it("measures deviation in bps, rounded up", () => {
    expect(deviationBps(d("0.515"), d("0.5"))).toBe(300);
    expect(deviationBps(d("0.4851"), d("0.5"))).toBe(298);
    expect(deviationBps(d("0.5"), d("0.5"))).toBe(0);
  });
});

describe("whirlpool prices", () => {
  it("round-trips a price through the Q64.64 sqrt price", () => {
    // JUP (6 dp) priced at 0.5 USDC (6 dp).
    const sqrt = whirlpoolSqrtPrice(d("0.5"), 6, 6);
    expect(whirlpoolPrice(sqrt, 6, 6).toDecimalPlaces(12).toFixed()).toBe("0.5");
    // BONK (5 dp) at 0.00002 USDC (6 dp).
    const bonk = whirlpoolSqrtPrice(d("0.00002"), 5, 6);
    expect(whirlpoolPrice(bonk, 5, 6).toDecimalPlaces(14).toFixed()).toBe("0.00002");
    // USDC as token A, ZEC (8 dp) as B: price of 1 USDC in ZEC.
    const zec = whirlpoolSqrtPrice(d("0.02"), 6, 8);
    expect(whirlpoolPrice(zec, 6, 8).toDecimalPlaces(12).toFixed()).toBe("0.02");
  });

  it("formats token base units at full scale", () => {
    expect(tokenBaseUnitsToDecimalString(4_351_818n, 6)).toBe("4.351818");
    expect(tokenBaseUnitsToDecimalString(5_025_000_000n, 5)).toBe("50250.00000");
  });
});

describe("Whirlpool liquidity math", () => {
  it("maps ticks and sqrt prices both ways", () => {
    expect(sqrtPriceAtTick(0)).toBe(2n ** 64n);
    for (const tick of [-443_636, -6932, -1, 0, 1, 6931, 100_000]) {
      expect(tickAtSqrtPrice(sqrtPriceAtTick(tick))).toBe(tick);
      expect(tickAtSqrtPrice(sqrtPriceAtTick(tick) + 1n)).toBe(tick);
    }
    // 0.5 USDC per JUP (both 6 dp) sits just above tick −6932.
    expect(tickAtSqrtPrice(whirlpoolSqrtPrice(new Decimal("0.5"), 6, 6))).toBe(-6932);
  });

  it("aligns ticks to the pool's spacing, down or up", () => {
    expect(alignTick(-6932, 64)).toBe(-6976);
    expect(alignTick(-6932, 64, true)).toBe(-6912);
    expect(alignTick(128, 64, true)).toBe(128);
  });

  it("sizes a position from its USDC side and asks for no more than it was given", () => {
    const current = whirlpoolSqrtPrice(new Decimal("0.5"), 6, 6);
    const tick = tickAtSqrtPrice(current);
    const lower = sqrtPriceAtTick(alignTick(tick - 2231, 64));
    const upper = sqrtPriceAtTick(alignTick(tick + 100, 64, true));
    const usdc = 20_000_000n; // 20 USDC as token B
    const liquidity = liquidityForAmountB(usdc, lower, current);
    const need = amountsForLiquidity(liquidity, lower, current, upper);
    expect(need.b).toBeLessThanOrEqual(usdc + 1n);
    expect(need.b).toBeGreaterThan(usdc - 2n);
    // Mostly USDC: the token side is worth a small fraction of it at 0.5 USDC per token.
    expect(need.a * 5n).toBeLessThan(usdc * 10n);
    expect(liquidityForAmountA(need.a, current, upper)).toBeGreaterThanOrEqual(liquidity - 1n);
  });
});

describe("whirlpoolSwapOut", () => {
  const p = whirlpoolSqrtPrice(new Decimal("0.5"), 6, 6); // 0.5 B per A

  it("pays about the spot price less the fee when the pool is deep", () => {
    const out = whirlpoolSwapOut({
      liquidity: 10n ** 15n,
      sqrtPrice: p,
      amountIn: 4_000_000n,
      aToB: true,
      feeRate: 3000,
    });
    // 4 A × 0.5 × (1 − 0.3 %) = 1.994 B, a hair less for price impact
    expect(out).toBeLessThanOrEqual(1_994_000n);
    expect(out).toBeGreaterThan(1_993_990n);
    const back = whirlpoolSwapOut({
      liquidity: 10n ** 15n,
      sqrtPrice: p,
      amountIn: 2_000_000n,
      aToB: false,
      feeRate: 3000,
    });
    expect(back).toBeLessThanOrEqual(3_988_000n);
    expect(back).toBeGreaterThan(3_987_900n);
  });

  it("falls well short in a thin pool, and is zero with no liquidity", () => {
    const thin = whirlpoolSwapOut({
      liquidity: 3_000_000n,
      sqrtPrice: p,
      amountIn: 4_000_000n,
      aToB: true,
      feeRate: 3000,
    });
    expect(thin).toBeLessThan(1_500_000n);
    expect(
      whirlpoolSwapOut({ liquidity: 0n, sqrtPrice: p, amountIn: 1n, aToB: true, feeRate: 0 }),
    ).toBe(0n);
  });
});
