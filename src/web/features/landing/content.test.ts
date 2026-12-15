import { Decimal, quoteUsdcBaseUnits } from "@shared/money";
import { describe, expect, it } from "vitest";
import { EXAMPLE_CART, EXAMPLE_USDC_PRICE, quoteCart } from "./content";

const exampleSale = quoteCart(EXAMPLE_CART);

describe("landing example sale", () => {
  it("adds 6% tax on 2 × 9.00 + 12.50", () => {
    expect(exampleSale.subtotal).toBe("30.50");
    expect(exampleSale.tax).toBe("1.83");
    expect(exampleSale.total).toBe("32.33");
  });

  it("asks for the USDC amount rounded up to the base unit, at the fixed example rate", () => {
    // 32.33 / 4.1776 = 7.738893…, rounded up to 6 decimals.
    expect(exampleSale.usdcUnits).toBe(7_738_894n);
    expect(exampleSale.usdcUnits).toBe(
      quoteUsdcBaseUnits(new Decimal("32.33"), new Decimal(EXAMPLE_USDC_PRICE)),
    );
    expect(exampleSale.usdcLabel).toMatch(/ USDC$/);
  });
});

describe("quoteCart", () => {
  it("quotes an empty cart as zero and asks for no USDC", () => {
    const q = quoteCart([]);
    expect(q.count).toBe(0);
    expect(q.total).toBe("0.00");
    expect(q.usdcUnits).toBe(0n);
  });

  it("sums lines, adds 6% tax and rounds the USDC up", () => {
    const q = quoteCart([
      { id: "kopi", qty: 3 },
      { id: "chocolate", qty: 1 },
    ]);
    // 3 × 3.50 + 8.00 = 18.50; tax 1.11; total 19.61
    expect(q.count).toBe(4);
    expect(q.subtotal).toBe("18.50");
    expect(q.tax).toBe("1.11");
    expect(q.total).toBe("19.61");
    expect(q.usdcUnits).toBe(
      quoteUsdcBaseUnits(new Decimal("19.61"), new Decimal(EXAMPLE_USDC_PRICE)),
    );
  });
});
