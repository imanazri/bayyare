import type { InvoiceStatus, PaymentStatus, PaymentType } from "@shared/domain";
import { z } from "zod";
import { solanaAddress } from "./common";

/** A Solana address used as the payment reference (read-only account on the transfer). */
const reference = solanaAddress;

/** Immutable, server-computed quote. Expires after QUOTE_TTL_SECONDS (60 s). */
export type QuoteDto = {
  reference: string;
  invoiceCurrency: string;
  /** Invoice total being paid (fiat decimal string). */
  invoiceTotal: string;
  /** Exact USDC to send, decimal string with 6 dp, rounded UP. */
  usdcAmount: string;
  usdcBaseUnits: string;
  /** Reference price: 1 USDC in the invoice currency (decimal string). Indicative, not an FX rate. */
  usdcPrice: string;
  priceSourceAt: string;
  createdAt: string;
  expiresAt: string;
  /** USDC recipient wallet (owner of the receiving token account). */
  recipient: string;
  network: string;
  mint: string;
};

export const preparePaymentInput = z.object({ reference });
export type PreparePaymentInput = z.input<typeof preparePaymentInput>;

export type PreparePaymentResponse = {
  reference: string;
  /** Unsigned wire transaction (base64) for the payer to sign in Privy. */
  transaction: string;
  usdcAmount: string;
  usdcBaseUnits: string;
  recipient: string;
  payer: string;
  createsRecipientAccount: boolean;
  network: string;
  /** Sign before this (quote expiry); afterwards request a new quote. */
  expiresAt: string;
};

export const submitPaymentInput = z.object({
  reference,
  signedTransaction: z.string().min(1).max(4096),
});
export type SubmitPaymentInput = z.input<typeof submitPaymentInput>;

export const verifyPaymentInput = z.object({ reference });
export type VerifyPaymentInput = z.input<typeof verifyPaymentInput>;

/**
 * Payment progress for one quote reference.
 * - awaiting_payment: nothing on-chain yet and the quote is still valid
 * - pending: a transaction was submitted, not finalized yet
 * - paid: finalized and matched the quote exactly; invoice is paid
 * - review: funds arrived but something is off (late, under/overpaid, invoice already paid)
 * - failed: the submitted transaction failed on-chain (nothing moved)
 * - expired: the quote expired with no payment; request a new quote
 */
export type PaymentProgress =
  | "awaiting_payment"
  | "pending"
  | "paid"
  | "review"
  | "failed"
  | "expired";

export type PaymentStatusDto = {
  reference: string;
  status: PaymentProgress;
  /** e.g. late, underpaid, overpaid, invoice_paid, transaction_failed */
  reason: string | null;
  signature: string | null;
  explorerUrl: string | null;
  receivedUsdc: string | null;
  invoiceStatus: InvoiceStatus;
};

/** A recorded on-chain settlement (owner views only). */
export type PaymentDto = {
  id: string;
  type: PaymentType;
  status: PaymentStatus;
  reviewReason: string | null;
  signature: string;
  explorerUrl: string;
  sender: string;
  recipient: string;
  usdcAmount: string;
  network: string;
  settledAt: string;
  /** Captured at settlement, never recomputed. Null if the price source was unavailable then. */
  reportingCurrency: string | null;
  reportingPrice: string | null;
  reportingValue: string | null;
  valuationTimestamp: string | null;
};
