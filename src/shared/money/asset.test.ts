import { describe, expect, it } from "vitest";
import {
  assetToIndicativeFiat,
  baseUnitsToDecimalString,
  decimalStringToBaseUnits,
  fiatToAssetBaseUnits,
} from "./asset";
import { parseDecimal } from "./decimal";

describe("asset base units", () => {
  it("formats at the asset's full scale", () => {
    expect(baseUnitsToDecimalString(1_500_000n, "USDC")).toBe("1.500000");
    expect(baseUnitsToDecimalString(1_500_000n, "SOL")).toBe("0.001500000");
    expect(baseUnitsToDecimalString(0n, "SOL")).toBe("0.000000000");
  });

  it("parses decimal strings and rejects extra precision", () => {
    expect(decimalStringToBaseUnits("1.5", "USDC")).toBe(1_500_000n);
    expect(decimalStringToBaseUnits("0.000000001", "SOL")).toBe(1n);
    expect(decimalStringToBaseUnits("12", "SOL")).toBe(12_000_000_000n);
    expect(() => decimalStringToBaseUnits("0.0000001", "USDC")).toThrow(RangeError);
    expect(() => decimalStringToBaseUnits("-1", "USDC")).toThrow(RangeError);
    expect(() => decimalStringToBaseUnits("1e3", "SOL")).toThrow(RangeError);
  });

  it("converts fiat to the asset, rounding up", () => {
    // RM 100 at 4.4 MYR per USDC = 22.727272727… → 22.727273 USDC
    expect(fiatToAssetBaseUnits(parseDecimal("100"), parseDecimal("4.4"), "USDC")).toBe(
      22_727_273n,
    );
    // ¥10,000 at 21,000 JPY per SOL = 0.476190476190… → 0.476190477 SOL
    expect(fiatToAssetBaseUnits(parseDecimal("10000"), parseDecimal("21000"), "SOL")).toBe(
      476_190_477n,
    );
    expect(() => fiatToAssetBaseUnits(parseDecimal("1"), parseDecimal("0"), "SOL")).toThrow();
    expect(() => fiatToAssetBaseUnits(parseDecimal("0"), parseDecimal("1"), "SOL")).toThrow();
  });

  it("doesn't bump an exact conversion", () => {
    // RM 44 at 4.4 MYR per USDC = exactly 10 USDC; RM 546.8 at 273.4 MYR per SOL = exactly 2 SOL.
    expect(fiatToAssetBaseUnits(parseDecimal("44"), parseDecimal("4.4"), "USDC")).toBe(10_000_000n);
    expect(fiatToAssetBaseUnits(parseDecimal("546.8"), parseDecimal("273.4"), "SOL")).toBe(
      2_000_000_000n,
    );
  });

  it("values an amount in fiat minor units", () => {
    expect(assetToIndicativeFiat("2.5", "600", "myr")).toBe("1500.00");
    expect(assetToIndicativeFiat("1.234567", "150.5", "jpy")).toBe("186");
    // KWD has 3 minor units: 2.5 × 0.3075 = 0.76875 → 0.769 (half-up).
    expect(assetToIndicativeFiat("2.5", "0.3075", "kwd")).toBe("0.769");
  });

  it("uses the registry's decimals for local stablecoins", () => {
    // MYRC has 6 decimals, like USDC. RM 10 at 0.99 MYR per MYRC = 10.101010… → 10.101011 MYRC.
    expect(baseUnitsToDecimalString(1_500_000n, "MYRC")).toBe("1.500000");
    expect(decimalStringToBaseUnits("10", "MYRC")).toBe(10_000_000n);
    expect(fiatToAssetBaseUnits(parseDecimal("10"), parseDecimal("0.99"), "MYRC")).toBe(
      10_101_011n,
    );
  });
});
