import { describe, expect, it } from "vitest";
import { OPTION_LIMITS, optionLineName, optionsExtra, SALE_ITEM_NAME_MAX } from "./product-options";

const SHIRT = [
  {
    name: "Size",
    choices: [
      { name: "S", priceDelta: "0" },
      { name: "XL", priceDelta: "5.00" },
    ],
  },
  {
    name: "Colour",
    choices: [
      { name: "Black", priceDelta: "0" },
      { name: "Gold", priceDelta: "2.50" },
    ],
  },
];

describe("product options", () => {
  it("adds the picked choices' extra prices, one per group in order", () => {
    expect(optionsExtra(SHIRT, ["XL", "Gold"])?.toFixed()).toBe("7.5");
    expect(optionsExtra(SHIRT, ["S", "Black"])?.toFixed()).toBe("0");
    expect(optionsExtra([], [])?.toFixed()).toBe("0");
  });

  it("refuses missing, extra, unknown or out-of-order choices", () => {
    expect(optionsExtra(SHIRT, ["XL"])).toBeNull();
    expect(optionsExtra(SHIRT, ["XL", "Gold", "S"])).toBeNull();
    expect(optionsExtra(SHIRT, ["M", "Gold"])).toBeNull();
    expect(optionsExtra(SHIRT, ["Gold", "XL"])).toBeNull();
    expect(optionsExtra([], ["S"])).toBeNull();
  });

  it("names the line after its choices and keeps it within the sale item limit", () => {
    expect(optionLineName("T-shirt", ["XL", "Gold"])).toBe("T-shirt · XL / Gold");
    expect(optionLineName("Latte", [])).toBe("Latte");
    const long = optionLineName("x".repeat(80), ["y".repeat(OPTION_LIMITS.name), "z".repeat(20)]);
    expect(long.length).toBeLessThanOrEqual(SALE_ITEM_NAME_MAX);
    expect(long.endsWith(` · ${"y".repeat(20)} / ${"z".repeat(20)}`)).toBe(true);
    expect(long).toContain("…");
  });
});
