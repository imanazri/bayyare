// Profile: the merchant's business name, icon, base currency, country, store tax and whether
// customers may pay with other Solana coins. The wallet and email are Privy's copies, read-only here.

import { formatTaxRate, type TaxRule } from "@shared/money/tax";
import type { ProfileDto, updateProfileInput } from "@shared/schemas/profile";
import { knownStoreIcon } from "@shared/store-icons";
import type { z } from "zod";
import { type AppUser, getAppUserById, updateProfile } from "../adapters/nhost/app-users";
import type { NhostClient } from "../adapters/nhost/client";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { assertSupportedFiat, type MarketDeps } from "./market";

export function toProfileDto(u: AppUser): ProfileDto {
  return {
    businessName: u.businessName,
    baseCurrency: u.reportingCurrency,
    country: u.country,
    tax: {
      enabled: u.taxEnabled,
      name: u.taxName,
      rate: u.taxRate === null ? null : formatTaxRate(u.taxRate),
      inclusive: u.taxInclusive,
      registrationNo: u.taxRegistrationNo,
    },
    storeIcon: knownStoreIcon(u.storeIcon),
    acceptSwapTokens: u.acceptSwapTokens,
    walletAddress: u.walletAddress,
    email: u.email,
  };
}

/** The tax a new sale charges, from the merchant's saved settings; null when it's off. */
export type StoreTax = TaxRule & { name: string; registrationNo: string | null };

export function storeTax(u: AppUser): StoreTax | null {
  if (!u.taxEnabled || u.taxName === null || u.taxRate === null) return null;
  return {
    name: u.taxName,
    rate: formatTaxRate(u.taxRate),
    inclusive: u.taxInclusive,
    registrationNo: u.taxRegistrationNo,
  };
}

export async function loadOwnProfile(db: NhostClient, userId: string): Promise<AppUser> {
  const row = await withDb(() => getAppUserById(db, userId));
  if (!row) throw new AppError(401, "invalid_token", "Account not found. Please sign in again.");
  return row;
}

export async function getProfile(db: NhostClient, user: AuthedUser): Promise<ProfileDto> {
  return toProfileDto(await loadOwnProfile(db, user.userId));
}

export async function patchProfile(
  db: NhostClient,
  market: MarketDeps,
  user: AuthedUser,
  input: z.output<typeof updateProfileInput>,
): Promise<ProfileDto> {
  if (input.baseCurrency) await assertSupportedFiat(market, input.baseCurrency);
  const updated = await withDb(() =>
    updateProfile(db, user.userId, {
      businessName: input.businessName,
      reportingCurrency: input.baseCurrency,
      country: input.country,
      tax: input.tax && {
        enabled: input.tax.enabled,
        name: input.tax.name,
        rate: input.tax.rate,
        inclusive: input.tax.inclusive,
        registrationNo: input.tax.registrationNo ?? null,
      },
      storeIcon: input.storeIcon,
      acceptSwapTokens: input.acceptSwapTokens,
    }),
  );
  if (!updated) {
    throw new AppError(401, "invalid_token", "Account not found. Please sign in again.");
  }
  return toProfileDto(updated);
}
