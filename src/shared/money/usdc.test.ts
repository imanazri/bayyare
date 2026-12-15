import { describe, expect, it } from "vitest";
import { Decimal, parseDecimal } from "./decimal";
import {
  quoteUsdcBaseUnits,
  usdcBaseUnitsToDecimalString,
  usdcBaseUnitsToFiat,
  usdcDecimalStringToBaseUnits,
  usdcToIndicativeFiat,
} from "./usdc";

const d = (v: string) => parseDecimal(v);

describe("quoteUsdcBaseUnits", () => {
  it("matches the PLAN §5 example: EUR 1,000 at 0.92 → 1,086.956522 USDC (rounded up)", () => {
    const units = quoteUsdcBaseUnits(d("1000"), d("0.92"));
    expect(units).toBe(1_086_956_522n);
    expect(usdcBaseUnitsToDecimalString(units)).toBe("1086.956522");
  });

  it("does not bump an exact division", () => {
    expect(quoteUsdcBaseUnits(d("2000"), d("1"))).toBe(2_000_000_000n);
    expect(quoteUsdcBaseUnits(d("10"), d("0.5"))).toBe(20_000_000n);
  });

  it("always rounds up, even for a tiny remainder", () => {
    // 1 / 3 = 0.333333(3…) → 0.333334
    expect(quoteUsdcBaseUnits(d("1"), d("3"))).toBe(333_334n);
  });

  it("handles zero-decimal fiat with large prices (JPY)", () => {
    // ¥160,000 at 160.6468915772941 JPY per USDC
    const units = quoteUsdcBaseUnits(d("160000"), d("160.6468915772941"));
    expect(usdcBaseUnitsToDecimalString(units)).toBe("995.973209"); // 995.97320825… rounded up (checked with Python decimal);
  });

  it("rejects zero, negative and non-finite prices or totals", () => {
    expect(() => quoteUsdcBaseUnits(d("100"), d("0"))).toThrow(RangeError);
    expect(() => quoteUsdcBaseUnits(d("100"), d("-1"))).toThrow(RangeError);
    expect(() => quoteUsdcBaseUnits(d("0"), d("1"))).toThrow(RangeError);
    expect(() => quoteUsdcBaseUnits(d("100"), new Decimal(Number.NaN))).toThrow(RangeError);
  });
});

describe("USDC string ↔ base units", () => {
  it("round-trips", () => {
    expect(usdcDecimalStringToBaseUnits("1086.956522")).toBe(1_086_956_522n);
    expect(usdcDecimalStringToBaseUnits("913.04")).toBe(913_040_000n);
    expect(usdcDecimalStringToBaseUnits("0")).toBe(0n);
    expect(usdcBaseUnitsToDecimalString(1n)).toBe("0.000001");
  });

  it("rejects more than 6 dp, negatives and junk instead of rounding", () => {
    for (const bad of ["1.0000001", "-1", "1e3", "", " 1", "abc", "1."]) {
      expect(() => usdcDecimalStringToBaseUnits(bad), bad).toThrow(RangeError);
    }
  });

  it("keeps precision for very large amounts", () => {
    const big = "999999999999.999999";
    expect(usdcBaseUnitsToDecimalString(usdcDecimalStringToBaseUnits(big))).toBe(big);
  });
});

describe("usdcBaseUnitsToFiat", () => {
  it("values settled USDC in the reporting currency (PLAN §5: 1,086.956522 USDC × 4.40 MYR)", () => {
    expect(usdcBaseUnitsToFiat(1_086_956_522n, d("4.40")).toFixed(2)).toBe("4782.61");
  });
});

describe("usdcToIndicativeFiat", () => {
  it("rounds half-up to the currency's minor units (2, 0 and 3 dp)", () => {
    expect(usdcToIndicativeFiat("19.000000", "0.9196", "eur")).toBe("17.47"); // 17.4724
    expect(usdcToIndicativeFiat("19.000000", "150.42", "jpy")).toBe("2858"); // 2857.98
    expect(usdcToIndicativeFiat("19.000000", "0.30712", "kwd")).toBe("5.835"); // 5.83528
    expect(usdcToIndicativeFiat("0.005", "1", "usd")).toBe("0.01"); // half-up, not banker's
  });

  it("keeps full precision for huge balances and rates (no floats)", () => {
    expect(usdcToIndicativeFiat("1234567890.123456", "12345678.9012", "inr")).toBe(
      "15241578753196150.60",
    );
  });

  it("values an empty wallet at zero", () => {
    expect(usdcToIndicativeFiat("0", "1.0001", "usd")).toBe("0.00");
  });

  it("throws on an unknown currency or junk input rather than guessing", () => {
    expect(() => usdcToIndicativeFiat("19", "1", "xyz")).toThrow();
    expect(() => usdcToIndicativeFiat("abc", "1", "usd")).toThrow();
  });
});
