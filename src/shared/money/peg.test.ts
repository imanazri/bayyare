import { describe, expect, it } from "vitest";
import { Decimal } from "./decimal";
import { median, stablecoinPegCheck } from "./peg";

const NOW = 1_800_000_000;
const tolerance = new Decimal("0.01");
const peer = (coinId: string, usd: string | undefined, age = 10) => ({
  coinId,
  usd,
  lastUpdatedAt: NOW - age,
});

describe("median", () => {
  it("handles odd and even counts without floats", () => {
    expect(
      median([new Decimal("1.0003"), new Decimal("0.9999"), new Decimal("1.0001")]).toFixed(),
    ).toBe("1.0001");
    expect(median([new Decimal("1"), new Decimal("0.998")]).toFixed()).toBe("0.999");
  });
});

describe("stablecoinPegCheck", () => {
  const check = (usdcUsd: string, peers: ReturnType<typeof peer>[]) =>
    stablecoinPegCheck({ usdcUsd, peers, nowSeconds: NOW, maxAgeSeconds: 300, tolerance });

  it("ok when USDC is within tolerance of the peer median", () => {
    expect(
      check("0.9998", [
        peer("tether", "0.9996"),
        peer("paypal-usd", "1.0003"),
        peer("usds", "1.0003"),
      ]),
    ).toEqual({
      status: "ok",
      usdcUsd: "0.9998",
      medianUsd: "1.0003",
      deviation: "0.0005",
      peersUsed: 3,
    });
  });

  it("warns when USDC is more than the tolerance away (exactly 1% is still ok)", () => {
    expect(check("0.99", [peer("a", "1"), peer("b", "1")]).status).toBe("ok");
    expect(check("0.9899", [peer("a", "1"), peer("b", "1")]).status).toBe("warn");
  });

  it("ignores stale, missing, malformed and nonpositive peers", () => {
    const res = check("1", [
      peer("stale", "0.5", 3600),
      peer("missing", undefined),
      peer("bad", "1e0"),
      peer("zero", "0"),
      peer("ok", "1"),
    ]);
    expect(res).toMatchObject({ status: "unavailable", medianUsd: null, peersUsed: 1 });
  });
});
