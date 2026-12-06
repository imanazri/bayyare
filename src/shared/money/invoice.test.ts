import { describe, expect, it } from "vitest";
import { computeInvoiceTotals } from "./invoice";

const base = { discountPercent: "0", taxPercent: "0" };

describe("computeInvoiceTotals", () => {
  it("sums multiple lines with a fractional quantity (1.5 × 33.33 rounds half-up per line)", () => {
    const t = computeInvoiceTotals({
      ...base,
      currency: "eur",
      items: [
        { quantity: "1.5", unitPrice: "33.33" }, // 49.995 → 50.00
        { quantity: "2", unitPrice: "10" },
      ],
    });
    expect(t.lineTotals).toEqual(["50.00", "20.00"]);
    expect(t.subtotal).toBe("70.00");
    expect(t.total).toBe("70.00");
  });

  it("applies discount BEFORE tax", () => {
    const t = computeInvoiceTotals({
      currency: "myr",
      items: [{ quantity: "1", unitPrice: "1000" }],
      discountPercent: "10",
      taxPercent: "6",
    });
    expect(t).toMatchObject({
      subtotal: "1000.00",
      discountAmount: "100.00",
      taxAmount: "54.00", // 6% of 900, not of 1000
      total: "954.00",
    });
  });

  it("rounds to zero decimals for JPY", () => {
    const t = computeInvoiceTotals({
      currency: "jpy",
      items: [{ quantity: "3", unitPrice: "333.5" }], // 1000.5 → 1001
      discountPercent: "5", // 50.05 → 50
      taxPercent: "10", // 95.1 → 95
    });
    expect(t).toMatchObject({
      subtotal: "1001",
      discountAmount: "50",
      taxAmount: "95",
      total: "1046",
    });
  });

  it("rounds to three decimals for KWD", () => {
    const t = computeInvoiceTotals({
      ...base,
      currency: "kwd",
      items: [{ quantity: "0.333", unitPrice: "10.5" }], // 3.4965 → 3.497
      taxPercent: "5", // 0.17485 → 0.175
    });
    expect(t).toMatchObject({ subtotal: "3.497", taxAmount: "0.175", total: "3.672" });
  });

  it("keeps precision for large amounts", () => {
    const t = computeInvoiceTotals({
      ...base,
      currency: "usd",
      items: [{ quantity: "1", unitPrice: "999999999999.99" }],
    });
    expect(t.total).toBe("999999999999.99");
  });

  it("allows a 100% discount (zero total) — issuing is blocked elsewhere", () => {
    const t = computeInvoiceTotals({
      currency: "usd",
      items: [{ quantity: "1", unitPrice: "5" }],
      discountPercent: "100",
      taxPercent: "10",
    });
    expect(t.total).toBe("0.00");
  });

  it("rejects invalid input", () => {
    const ok = { currency: "usd", items: [{ quantity: "1", unitPrice: "1" }], ...base };
    const bad: Array<Partial<typeof ok>> = [
      { items: [] },
      { items: [{ quantity: "0", unitPrice: "1" }] },
      { items: [{ quantity: "-1", unitPrice: "1" }] },
      { items: [{ quantity: "1", unitPrice: "-0.01" }] },
      { items: [{ quantity: "NaN", unitPrice: "1" }] },
      { items: [{ quantity: "1", unitPrice: "1e3" }] },
      { discountPercent: "100.01" },
      { discountPercent: "-1" },
      { taxPercent: "101" },
      { currency: "btc" },
    ];
    for (const patch of bad) {
      expect(() => computeInvoiceTotals({ ...ok, ...patch }), JSON.stringify(patch)).toThrow(
        RangeError,
      );
    }
  });
});
