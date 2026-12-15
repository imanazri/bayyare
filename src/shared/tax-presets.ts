// Suggestions only: what onboarding and Profile prefill when a merchant picks their country. The
// merchant can change every value, and the app never claims these are correct for their business.
// Standard rates as of TAX_PRESETS_AS_OF, from tax authority and secondary sources (see
// docs/decisions.md, 2026-12-15). Many countries have reduced rates and thresholds that this table
// does not cover. Update the date whenever a value changes.

export const TAX_PRESETS_AS_OF = "2026-12-15";

export type TaxPreset = {
  /** What receipts call it ("SST", "GST", "VAT"). */
  name: string;
  /** Standard rate in percent, or null where there's no single national rate (US). */
  rate: string | null;
  /** Whether shop prices usually include it there. */
  inclusive: boolean;
  /** One short line on what the rate doesn't cover. */
  note?: string;
};

export type CountryDefaults = {
  /** Lowercase ISO 4217 code, offered as the base currency. Check it's supported before using it. */
  currency: string;
  tax: TaxPreset | null;
};

const vat = (rate: string): TaxPreset => ({ name: "VAT", rate, inclusive: true });
const eur = (rate: string): CountryDefaults => ({ currency: "eur", tax: vat(rate) });

const DEFAULTS: Record<string, CountryDefaults> = {
  // Southeast Asia
  MY: {
    currency: "myr",
    tax: {
      name: "SST",
      rate: "6",
      inclusive: false,
      note: "Service tax is 6% for food and drink and 8% for most other services.",
    },
  },
  SG: {
    currency: "sgd",
    tax: { name: "GST", rate: "9", inclusive: true, note: "Prices must include GST." },
  },
  ID: {
    currency: "idr",
    tax: {
      name: "PPN",
      rate: "11",
      inclusive: true,
      note: "11% in effect; 12% applies to luxury goods.",
    },
  },
  TH: { currency: "thb", tax: vat("7") },
  PH: { currency: "php", tax: vat("12") },
  VN: {
    currency: "vnd",
    tax: { name: "VAT", rate: "8", inclusive: true, note: "8% until 31 Dec 2026, then 10%." },
  },
  // East Asia
  JP: {
    currency: "jpy",
    tax: {
      name: "Tax",
      rate: "10",
      inclusive: true,
      note: "8% for food and drink to take away.",
    },
  },
  KR: { currency: "krw", tax: vat("10") },
  TW: { currency: "twd", tax: { name: "VAT", rate: "5", inclusive: true } },
  HK: { currency: "hkd", tax: null },
  // Oceania
  AU: { currency: "aud", tax: { name: "GST", rate: "10", inclusive: true } },
  NZ: { currency: "nzd", tax: { name: "GST", rate: "15", inclusive: true } },
  // Middle East
  AE: { currency: "aed", tax: vat("5") },
  SA: { currency: "sar", tax: vat("15") },
  // Europe
  GB: { currency: "gbp", tax: vat("20") },
  CH: { currency: "chf", tax: vat("8.1") },
  NO: { currency: "nok", tax: { name: "MVA", rate: "25", inclusive: true } },
  AT: eur("20"),
  BE: eur("21"),
  BG: eur("20"),
  HR: eur("25"),
  CY: eur("19"),
  CZ: { currency: "czk", tax: vat("21") },
  DK: { currency: "dkk", tax: { name: "Moms", rate: "25", inclusive: true } },
  EE: eur("24"),
  FI: eur("25.5"),
  FR: eur("20"),
  DE: eur("19"),
  GR: eur("24"),
  HU: { currency: "huf", tax: vat("27") },
  IE: eur("23"),
  IT: eur("22"),
  LV: eur("21"),
  LT: eur("21"),
  LU: eur("17"),
  MT: eur("18"),
  NL: eur("21"),
  PL: { currency: "pln", tax: vat("23") },
  PT: eur("23"),
  RO: { currency: "ron", tax: vat("21") },
  SK: eur("23"),
  SI: eur("22"),
  ES: eur("21"),
  SE: { currency: "sek", tax: { name: "Moms", rate: "25", inclusive: true } },
  // Americas
  US: {
    currency: "usd",
    tax: {
      name: "Sales tax",
      rate: null,
      inclusive: false,
      note: "Rates vary by state and city.",
    },
  },
  CA: { currency: "cad", tax: null },
};

/** The suggested currency and tax for an uppercase alpha-2 country code, or null if none. */
export function countryDefaults(code: string): CountryDefaults | null {
  return DEFAULTS[code] ?? null;
}
