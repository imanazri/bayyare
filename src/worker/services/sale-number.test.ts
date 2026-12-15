import { describe, expect, it } from "vitest";
import { orderLine, saleNumber } from "./sale-number";

describe("orderLine", () => {
  it("reads as the order number and its total in the shop's currency", () => {
    expect(orderLine({ seq: 42, total: "9", currency: "myr" })).toBe("Order S-0042 · 9.00 MYR");
  });

  it("keeps each currency's minor units (JPY 0, KWD 3)", () => {
    expect(orderLine({ seq: 7, total: "1500", currency: "jpy" })).toBe("Order S-0007 · 1500 JPY");
    expect(orderLine({ seq: 12345, total: "2.5", currency: "kwd" })).toBe(
      "Order S-12345 · 2.500 KWD",
    );
  });

  it("pads the sale number to four digits", () => {
    expect(saleNumber(1)).toBe("S-0001");
  });
});
