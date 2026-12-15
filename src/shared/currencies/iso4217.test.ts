import { describe, expect, it } from "vitest";
import { getFiatCurrency, ISO_4217_FIAT, isFiatCurrency } from "./iso4217";
import { COINGECKO_FIAT_SNAPSHOT } from "./snapshot";

describe("ISO 4217 fiat allowlist", () => {
  it("contains active fiat with correct minor units", () => {
    expect(getFiatCurrency("JPY")?.minorUnits).toBe(0);
    expect(getFiatCurrency("myr")?.minorUnits).toBe(2);
    expect(getFiatCurrency("bhd")?.minorUnits).toBe(3);
  });

  it("excludes every non-fiat code CoinGecko returns", () => {
    const nonFiat = [
      "btc",
      "eth",
      "ltc",
      "bch",
      "bnb",
      "eos",
      "xrp",
      "xlm",
      "link",
      "dot",
      "yfi",
      "sol",
    ];
    for (const code of [...nonFiat, "xdr", "xag", "xau", "bits", "sats", "vef"]) {
      expect(isFiatCurrency(code), code).toBe(false);
    }
  });

  it("has unique lowercase 3-letter codes", () => {
    for (const code of ISO_4217_FIAT.keys()) expect(code).toMatch(/^[a-z]{3}$/);
  });

  it("snapshot is a subset of the allowlist", () => {
    for (const code of COINGECKO_FIAT_SNAPSHOT) expect(isFiatCurrency(code), code).toBe(true);
  });
});
