import { describe, expect, it } from "vitest";
import { Decimal } from "./decimal";
import { formatFiatAmount } from "./fiat";
import { applyTax, formatTaxRate, isTaxRate, parseTaxRate } from "./tax";

const split = (lines: string, rate: string | null, inclusive: boolean, currency: string) => {
  const t = applyTax(new Decimal(lines), rate === null ? null : { rate, inclusive }, currency);
  return {
    subtotal: formatFiatAmount(t.subtotal, currency),
    tax: formatFiatAmount(t.tax, currency),
    total: formatFiatAmount(t.total, currency),
  };
};

describe("applyTax", () => {
  it("adds tax on top (Malaysia SST 6%)", () => {
    expect(split("9.00", "6", false, "myr")).toEqual({
      subtotal: "9.00",
      tax: "0.54",
      total: "9.54",
    });
    expect(split("22.50", "6", false, "myr")).toEqual({
      subtotal: "22.50",
      tax: "1.35",
      total: "23.85",
    });
  });

  it("takes tax out of prices that include it (Singapore GST 9%)", () => {
    expect(split("10.90", "9", true, "sgd")).toEqual({
      subtotal: "10.00",
      tax: "0.90",
      total: "10.90",
    });
  });

  it("rounds half-up once per sale, not per line", () => {
    // 0.25 × 6% = 0.015 → 0.02
    expect(split("0.25", "6", false, "myr").tax).toBe("0.02");
    // Three 0.25 lines are one 0.75 sale: 0.045 → 0.05 (per-line rounding would give 0.06).
    expect(split("0.75", "6", false, "myr").tax).toBe("0.05");
  });

  it("uses zero-decimal currencies (JPY)", () => {
    expect(split("1000", "10", true, "jpy")).toEqual({ subtotal: "909", tax: "91", total: "1000" });
    expect(split("1234", "8", false, "jpy")).toEqual({
      subtotal: "1234",
      tax: "99",
      total: "1333",
    });
  });

  it("uses three-decimal currencies (KWD)", () => {
    expect(split("1.234", "5", false, "kwd")).toEqual({
      subtotal: "1.234",
      tax: "0.062",
      total: "1.296",
    });
  });

  it("handles fractional rates", () => {
    expect(split("100.00", "8.875", false, "usd")).toEqual({
      subtotal: "100.00",
      tax: "8.88",
      total: "108.88",
    });
  });

  it("keeps total = subtotal + tax in both modes", () => {
    for (const lines of ["0.01", "1.99", "13.37", "999999.99"]) {
      for (const inclusive of [false, true]) {
        const t = applyTax(new Decimal(lines), { rate: "7", inclusive }, "thb");
        expect(t.subtotal.add(t.tax).eq(t.total)).toBe(true);
      }
    }
  });

  it("charges nothing at 0% or with tax off", () => {
    expect(split("12.50", "0", false, "eur")).toEqual({
      subtotal: "12.50",
      tax: "0.00",
      total: "12.50",
    });
    expect(split("12.50", null, false, "eur")).toEqual({
      subtotal: "12.50",
      tax: "0.00",
      total: "12.50",
    });
  });

  it("rejects bad rates", () => {
    expect(() => applyTax(new Decimal(1), { rate: "101", inclusive: false }, "usd")).toThrow();
    expect(() => applyTax(new Decimal(1), { rate: "-1", inclusive: false }, "usd")).toThrow();
    expect(() => applyTax(new Decimal(1), { rate: "6.0001", inclusive: false }, "usd")).toThrow();
  });
});

describe("tax rates", () => {
  it("parses and formats", () => {
    expect(parseTaxRate("6").toFixed()).toBe("6");
    expect(formatTaxRate("6.000")).toBe("6");
    expect(formatTaxRate("8.250")).toBe("8.25");
    expect(formatTaxRate("100")).toBe("100");
  });

  it("accepts only rates above 0 and up to 100", () => {
    expect(isTaxRate("6")).toBe(true);
    expect(isTaxRate("25.5")).toBe(true);
    expect(isTaxRate("100")).toBe(true);
    expect(isTaxRate("0")).toBe(false);
    expect(isTaxRate("100.001")).toBe(false);
    expect(isTaxRate("6%")).toBe(false);
    expect(isTaxRate("")).toBe(false);
    expect(isTaxRate("1e2")).toBe(false);
  });
});
