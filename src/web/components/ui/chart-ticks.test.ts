import { describe, expect, it } from "vitest";
import { compactCount, compactMoney, niceMax, tickIndices } from "./chart-ticks";

describe("tickIndices", () => {
  it("labels every point when there are few", () => {
    expect(tickIndices(0, 4)).toEqual([]);
    expect(tickIndices(1, 4)).toEqual([0]);
    expect(tickIndices(3, 4)).toEqual([0, 1, 2]);
  });

  it("spreads labels evenly and keeps both ends", () => {
    expect(tickIndices(7, 4)).toEqual([0, 2, 4, 6]);
    expect(tickIndices(30, 4)).toEqual([0, 10, 19, 29]);
    expect(tickIndices(7, 3)).toEqual([0, 3, 6]);
    expect(tickIndices(15, 3)).toEqual([0, 7, 14]);
  });
});

describe("niceMax", () => {
  it("rounds up to 1, 2 or 5 × 10^k", () => {
    expect(niceMax("0")).toBe("1");
    expect(niceMax("7")).toBe("10");
    expect(niceMax("10")).toBe("10");
    expect(niceMax("11")).toBe("20");
    expect(niceMax("168.50")).toBe("200");
    expect(niceMax("2553")).toBe("5000");
    expect(niceMax("0.3")).toBe("0.5");
  });

  it("keeps count axes whole at half the top", () => {
    expect(niceMax("0", { even: true })).toBe("2");
    expect(niceMax("1", { even: true })).toBe("2");
    expect(niceMax("3", { even: true })).toBe("4");
    expect(niceMax("7", { even: true })).toBe("10");
    expect(niceMax("13", { even: true })).toBe("20");
    expect(niceMax("25", { even: true })).toBe("40");
  });
});

describe("compactMoney", () => {
  it("shortens with K, M and B", () => {
    expect(compactMoney("0", "myr")).toBe("MYR 0");
    expect(compactMoney("250", "myr")).toBe("MYR 250");
    expect(compactMoney("2500", "myr")).toBe("MYR 2.5K");
    expect(compactMoney("5000", "myr")).toBe("MYR 5K");
    expect(compactMoney("12000000", "idr")).toBe("IDR 12M");
    expect(compactMoney("0.5", "usd")).toBe("USD 0.5");
    expect(compactCount("20")).toBe("20");
  });
});
