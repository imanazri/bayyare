import { describe, expect, it } from "vitest";
import { COUNTRY_CODES } from "./countries";
import { getFiatCurrency } from "./currencies/iso4217";
import { isTaxRate } from "./money/tax";
import { TAX_LIMITS } from "./schemas/profile";
import { countryDefaults } from "./tax-presets";

describe("tax presets", () => {
  const presets = COUNTRY_CODES.flatMap((code) => {
    const d = countryDefaults(code);
    return d ? [[code, d] as const] : [];
  });

  it("covers the main markets", () => {
    for (const code of ["MY", "SG", "ID", "TH", "PH", "VN", "JP", "AU", "GB", "DE", "US"]) {
      expect(countryDefaults(code), code).not.toBeNull();
    }
    expect(countryDefaults("ZZ")).toBeNull();
  });

  it("only suggests valid currencies, names and rates", () => {
    for (const [code, d] of presets) {
      expect(getFiatCurrency(d.currency), `${code} currency`).toBeTruthy();
      if (!d.tax) continue;
      expect(d.tax.name.length, `${code} name`).toBeGreaterThan(0);
      expect(d.tax.name.length, `${code} name`).toBeLessThanOrEqual(TAX_LIMITS.name);
      if (d.tax.rate !== null) expect(isTaxRate(d.tax.rate), `${code} rate`).toBe(true);
    }
  });

  it("suggests Malaysia's SST added at checkout and Singapore's GST in prices", () => {
    expect(countryDefaults("MY")).toMatchObject({
      currency: "myr",
      tax: { name: "SST", rate: "6", inclusive: false },
    });
    expect(countryDefaults("SG")).toMatchObject({
      currency: "sgd",
      tax: { name: "GST", rate: "9", inclusive: true },
    });
  });
});
