import { describe, expect, it } from "vitest";
import { explorerUrl, newReference, transferRequestUrl, trimAmount } from "./solana-pay";

describe("solana pay", () => {
  it("trims amounts without changing their value", () => {
    expect(trimAmount("12.500000")).toBe("12.5");
    expect(trimAmount("3.000000000")).toBe("3");
    expect(trimAmount("0.000001")).toBe("0.000001");
    expect(trimAmount("40")).toBe("40");
  });

  it("builds a token transfer request with percent-encoded text", () => {
    const url = transferRequestUrl({
      recipient: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
      amount: "10.101011",
      mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      reference: "9fPVSjsqj7cy7RpBJaHjhfz3Me8TuKMZjXUiLNJDEZ2c",
      label: "Kedai Kopi & Co",
      message: "Sale S-0042",
    });
    expect(url).toBe(
      "solana:GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz?amount=10.101011" +
        "&spl-token=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" +
        "&reference=9fPVSjsqj7cy7RpBJaHjhfz3Me8TuKMZjXUiLNJDEZ2c" +
        "&label=Kedai%20Kopi%20%26%20Co&message=Sale%20S-0042",
    );
  });

  it("omits spl-token for native SOL", () => {
    const url = transferRequestUrl({
      recipient: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
      amount: "0.250000000",
      mint: null,
      reference: "9fPVSjsqj7cy7RpBJaHjhfz3Me8TuKMZjXUiLNJDEZ2c",
      label: "Shop",
      message: "S-1",
    });
    expect(url).toContain("?amount=0.25&reference=");
    expect(url).not.toContain("spl-token");
  });

  it("makes distinct base58 references and cluster-aware explorer links", () => {
    const a = newReference();
    expect(a).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    expect(newReference()).not.toBe(a);
    expect(explorerUrl("sig", "devnet")).toBe("https://explorer.solana.com/tx/sig?cluster=devnet");
    expect(explorerUrl("sig", "mainnet-beta")).toBe("https://explorer.solana.com/tx/sig");
    expect(explorerUrl("sig", "mainnet")).toBe("https://explorer.solana.com/tx/sig");
  });
});
