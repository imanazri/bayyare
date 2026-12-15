import { describe, expect, it } from "vitest";
import { decimalFromApiNumber, parseDecimal } from "./decimal";
import { fiatMinorUnits, formatFiatAmount, roundFiat } from "./fiat";

describe("fiat rounding", () => {
  it("uses ISO minor units: JPY 0, EUR 2, KWD 3", () => {
    expect(formatFiatAmount(parseDecimal("1234.5"), "jpy")).toBe("1235");
    expect(formatFiatAmount(parseDecimal("1234.565"), "EUR")).toBe("1234.57");
    expect(formatFiatAmount(parseDecimal("1.23456"), "kwd")).toBe("1.235");
  });

  it("rounds half up", () => {
    expect(roundFiat(parseDecimal("0.005"), "usd").toFixed(2)).toBe("0.01");
    expect(roundFiat(parseDecimal("0.5"), "jpy").toFixed(0)).toBe("1");
  });

  it("refuses crypto, metals, SDR and withdrawn codes instead of defaulting", () => {
    for (const code of ["btc", "sats", "xau", "xdr", "vef", "zzz"]) {
      expect(() => fiatMinorUnits(code), code).toThrow(RangeError);
    }
  });
});

describe("decimal parsing", () => {
  it("rejects exponents, NaN and whitespace", () => {
    for (const bad of ["1e3", "NaN", "", " 1", "1,000", "Infinity"]) {
      expect(() => parseDecimal(bad), bad).toThrow(RangeError);
    }
  });

  it("converts API numbers via shortest round-trip form", () => {
    expect(decimalFromApiNumber(0.92).toFixed()).toBe("0.92");
    expect(decimalFromApiNumber(0.9995136322785159).toFixed()).toBe("0.9995136322785159");
    expect(decimalFromApiNumber(1e-7).toFixed()).toBe("0.0000001");
    expect(() => decimalFromApiNumber(Number.NaN)).toThrow(RangeError);
  });
});
