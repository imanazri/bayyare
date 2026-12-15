// Domain enums shared by web and worker. Values match DB columns (nhost/migrations).

export const USDC_DECIMALS = 6;
export const SOL_DECIMALS = 9;

/**
 * What a customer can pay a sale in. Native SOL, or an SPL token from the registry
 * (src/shared/tokens.ts). One asset per payment request; no swaps.
 */
export const PayAsset = ["USDC", "SOL", "MYRC"] as const;
export type PayAsset = (typeof PayAsset)[number];

/**
 * solana_qr: paid on-chain through a per-sale Solana Pay QR.
 * cash / other: logged by hand by the merchant (no on-chain record).
 * card: no longer offered (2026-12-15); kept so past card sales still display, total and export.
 */
export const SaleChannel = ["solana_qr", "cash", "card", "other"] as const;
export type SaleChannel = (typeof SaleChannel)[number];

/** Channels the merchant can record by hand today (card removed 2026-12-15). */
export const ManualChannel = ["cash", "other"] as const;
export type ManualChannel = (typeof ManualChannel)[number];

/**
 * awaiting_payment: a QR sale waiting for its on-chain payment. paid: settled (QR) or logged
 * (manual). expired: the QR sale's window closed unpaid. void: cancelled by the merchant.
 * review: an on-chain payment didn't match (wrong amount, or a second payment); a human must look.
 */
export const SaleStatus = ["awaiting_payment", "paid", "expired", "void", "review"] as const;
export type SaleStatus = (typeof SaleStatus)[number];

/** active: the QR on screen. superseded: the merchant switched asset. paid / expired: final. */
export const PaymentRequestStatus = ["active", "paid", "expired", "superseded"] as const;
export type PaymentRequestStatus = (typeof PaymentRequestStatus)[number];

/** finalized: verified exact payment. review: received, but it didn't match the request. */
export const PaymentStatus = ["finalized", "review"] as const;
export type PaymentStatus = (typeof PaymentStatus)[number];
