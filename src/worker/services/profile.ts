// Business profile (app_users row of the signed-in user).
import type { BillingDetails, ProfileDto, updateProfileInput } from "@shared/schemas/profile";
import type { z } from "zod";
import { type AppUser, getAppUserById, updateProfile } from "../adapters/nhost/app-users";
import type { NhostClient } from "../adapters/nhost/client";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { assertSupportedFiat, type MarketDeps } from "./market";

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export function toBillingDetails(raw: Record<string, unknown>): BillingDetails {
  return { address: str(raw.address), email: str(raw.email), taxId: str(raw.taxId) };
}

export function toProfileDto(u: AppUser): ProfileDto {
  return {
    businessName: u.businessName,
    billingDetails: toBillingDetails(u.billingDetails),
    reportingCurrency: u.reportingCurrency,
    walletAddress: u.walletAddress,
    email: u.email,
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
  if (input.reportingCurrency) await assertSupportedFiat(market, input.reportingCurrency);
  let billingDetails: Record<string, unknown> | undefined;
  if (input.billingDetails) {
    // Merge so a partial billing update doesn't wipe other fields.
    const current = toBillingDetails((await loadOwnProfile(db, user.userId)).billingDetails);
    billingDetails = { ...current, ...stripUndefined(input.billingDetails) };
  }
  const updated = await withDb(() =>
    updateProfile(db, user.userId, {
      businessName: input.businessName,
      billingDetails,
      reportingCurrency: input.reportingCurrency,
    }),
  );
  if (!updated)
    throw new AppError(401, "invalid_token", "Account not found. Please sign in again.");
  return toProfileDto(updated);
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
