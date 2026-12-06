import { z } from "zod";
import { currencyCode, optionalText } from "./common";

export const billingDetails = z.object({
  address: optionalText(1000),
  email: z
    .union([z.literal(""), z.email("Enter a valid email")])
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  taxId: optionalText(64),
});
export type BillingDetails = {
  address?: string | null;
  email?: string | null;
  taxId?: string | null;
};

/** PATCH /api/profile — every field optional; omitted fields stay unchanged. */
export const updateProfileInput = z.object({
  businessName: z.string().trim().min(1, "Enter your business name").max(200).optional(),
  billingDetails: billingDetails.optional(),
  reportingCurrency: currencyCode.optional(),
});
export type UpdateProfileInput = z.input<typeof updateProfileInput>;

/** GET/PATCH /api/profile response. */
export type ProfileDto = {
  businessName: string | null;
  billingDetails: BillingDetails;
  reportingCurrency: string;
  /** Privy embedded wallet (synced from Privy, read-only here). */
  walletAddress: string | null;
  email: string | null;
};
