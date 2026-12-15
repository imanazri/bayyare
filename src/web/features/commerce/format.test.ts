import { describe, expect, it } from "vitest";
import { assetLabel, formatAssetAmount, swapTokenLabel } from "./format";

describe("formatAssetAmount", () => {
  it("keeps stablecoins at 2 decimals", () => {
    expect(formatAssetAmount("25.000000", "USDC")).toBe("25.00");
    expect(formatAssetAmount("1234.5", "USDC")).toBe("1,234.50");
  });
  it("rounds up to at most 2 decimals from 1 up", () => {
    expect(formatAssetAmount("1.234567891", "SOL")).toBe("1.24");
    expect(formatAssetAmount("2.000000001", "SOL")).toBe("2.01");
    expect(formatAssetAmount("3.100000000", "SOL")).toBe("3.1");
    expect(formatAssetAmount("12.345001", "USDC")).toBe("12.35");
  });
  it("keeps 2 significant digits under 1, rounded up", () => {
    expect(formatAssetAmount("0.054321234", "SOL")).toBe("0.055");
    expect(formatAssetAmount("0.012500000", "SOL")).toBe("0.013");
    expect(formatAssetAmount("0.000001", "USDC")).toBe("0.000001");
    expect(formatAssetAmount("0.5", "USDC")).toBe("0.50");
  });
  it("shows zero plainly", () => {
    expect(formatAssetAmount("0.000000000", "SOL")).toBe("0");
    expect(formatAssetAmount("0", "USDC")).toBe("0.00");
  });
});

describe("labels", () => {
  it("adds the symbol", () => {
    expect(assetLabel("0.054321234", "SOL")).toBe("0.055 SOL");
    expect(swapTokenLabel("4.152689", "JUP")).toBe("4.16 JUP");
    expect(swapTokenLabel("1234567.123456", "BONK")).toBe("1,234,567.13 BONK");
  });
});
