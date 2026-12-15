import { z } from "zod";
import { isCountryCode } from "../countries";
import { formatTaxRate, isTaxRate } from "../money/tax";
import { isStoreIcon } from "../store-icons";
import { currencyCode, optionalText } from "./common";

export const TAX_LIMITS = { name: 20, registrationNo: 40 } as const;

/** "" → null, so a form can leave a field blank. */
const blankToNull = (v: string) => (v === "" ? null : v);

/**
 * The store's sales tax, always sent whole. Off by default. When it's on it needs a name and a
 * rate; when it's off they're kept, so switching it back on restores them.
 */
export const taxSettingsInput = z
  .object({
    enabled: z.boolean(),
    name: z
      .string()
      .trim()
      .max(TAX_LIMITS.name, `Keep it under ${TAX_LIMITS.name} characters`)
      .transform(blankToNull)
      .nullable(),
    rate: z
      .string()
      .trim()
      .transform(blankToNull)
      .nullable()
      .refine((v) => v === null || isTaxRate(v), "Enter a rate above 0 and up to 100")
      .transform((v) => (v === null ? null : formatTaxRate(v))),
    inclusive: z.boolean(),
    registrationNo: optionalText(TAX_LIMITS.registrationNo),
  })
  .superRefine((t, ctx) => {
    if (!t.enabled) return;
    if (!t.name) ctx.addIssue({ code: "custom", path: ["name"], message: "Name the tax" });
    if (!t.rate) ctx.addIssue({ code: "custom", path: ["rate"], message: "Enter the rate" });
  });
export type TaxSettingsInput = z.input<typeof taxSettingsInput>;

/** PATCH /api/profile — every field optional; omitted fields stay unchanged. */
export const updateProfileInput = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, "Enter a name")
    .max(60, "Keep it under 60 characters")
    .optional(),
  baseCurrency: currencyCode.optional(),
  /** ISO 3166-1 alpha-2, or null to clear. */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isCountryCode, "Choose a country")
    .nullable()
    .optional(),
  tax: taxSettingsInput.optional(),
  /** An emoji from STORE_ICONS, or null to clear. */
  storeIcon: z.string().refine(isStoreIcon, "Choose an icon").nullable().optional(),
  /** Let customers pay with the swap tokens (settled to the merchant in USDC). */
  acceptSwapTokens: z.boolean().optional(),
});
export type UpdateProfileInput = z.input<typeof updateProfileInput>;

export type TaxSettings = {
  enabled: boolean;
  /** "SST", "GST", "VAT"… */
  name: string | null;
  /** Percent as a decimal string ("6", "8.25"). */
  rate: string | null;
  /** Prices already include the tax (otherwise it's added at checkout). */
  inclusive: boolean;
  /** Printed on receipts when set. */
  registrationNo: string | null;
};

/** GET/PATCH /api/profile response. */
export type ProfileDto = {
  /** Shown to customers in their wallet when they pay, and on exports. */
  businessName: string | null;
  /** Default currency for new products, and the currency of the Overview. */
  baseCurrency: string;
  /** ISO 3166-1 alpha-2 (uppercase), for tax suggestions. */
  country: string | null;
  /** One store-wide rate, applied to every sale at checkout. */
  tax: TaxSettings;
  /** The store's picture: an emoji from STORE_ICONS. */
  storeIcon: string | null;
  /** Customers may pay with the swap tokens (MeResponse.swapTokens); on by default. */
  acceptSwapTokens: boolean;
  /** The wallet QR payments go to (synced from Privy, read-only). */
  walletAddress: string | null;
  email: string | null;
};
