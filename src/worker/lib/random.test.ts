import { describe, expect, it } from "vitest";
import { cryptoRandInt, newPublicToken } from "./random";

describe("cryptoRandInt", () => {
  it("stays in range and covers it", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = cryptoRandInt(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      seen.add(v);
    }
    expect(seen.size).toBe(7);
    expect(cryptoRandInt(1)).toBe(0);
  });

  it("rejects bad bounds", () => {
    expect(() => cryptoRandInt(0)).toThrow(RangeError);
    expect(() => cryptoRandInt(1.5)).toThrow(RangeError);
  });
});

describe("newPublicToken", () => {
  it("is 43 base64url characters and unique", () => {
    const a = newPublicToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newPublicToken()).not.toBe(a);
  });
});
