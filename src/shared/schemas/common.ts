import { z } from "zod";

/** Solana base58 address (32–44 chars). Full validation happens server-side with @solana/kit. */
export const solanaAddress = z
  .string()
  .trim()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "Enter a valid Solana address");

/** Lowercase 3-letter fiat code. The server also checks it against the supported fiat list. */
export const currencyCode = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{3}$/, "Choose a currency");

/** Optional free text: trims, and turns "" into null so forms can clear a field. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

/** Non-negative decimal string (never a JS number), up to `dp` decimal places. */
export const decimalString = (label: string, dp = 6) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{1,15}(\\.\\d{1,${dp}})?$`), `${label}: enter a number like 12.50`);

/** Percentage 0–100 as a decimal string with up to 4 dp. */
export const percentString = (label: string) =>
  decimalString(label, 4).refine((v) => {
    const [int = "0", frac = ""] = v.split(".");
    return (
      Number.parseInt(int, 10) < 100 || (int.replace(/^0+/, "") === "100" && /^0*$/.test(frac))
    );
  }, `${label} must be between 0 and 100`);

/** Calendar date YYYY-MM-DD. */
export const isoDate = z.iso.date("Use a date like 2026-12-31");

export const uuid = z.uuid();
