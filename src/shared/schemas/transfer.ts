import { z } from "zod";

/** Solana base58 address (32–44 chars). Full validation happens server-side with @solana/kit. */
const solanaAddress = z
  .string()
  .trim()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "Enter a valid Solana address");

export const prepareTransferInput = z.object({
  recipient: solanaAddress,
  /** USDC as a decimal string, max 6 dp. Never a number. */
  amount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,6})?$/, "Enter a USDC amount with up to 6 decimals"),
});
export type PrepareTransferInput = z.infer<typeof prepareTransferInput>;

export const submitTransferInput = z.object({
  reference: solanaAddress,
  signedTransaction: z.string().min(1).max(4096),
});

export const verifyTransferInput = z.object({ reference: solanaAddress });

export type PrepareTransferResponse = {
  reference: string;
  /** Unsigned wire transaction (base64) for the user to sign in Privy. */
  transaction: string;
  amount: string;
  amountBaseUnits: string;
  recipient: string;
  createsRecipientAccount: boolean;
  network: string;
  expiresAt: string;
};

export type TransferStatusResponse = {
  reference: string;
  status: "awaiting_signature" | "pending" | "verified" | "review" | "failed" | "expired";
  reason?: string;
  signature: string | null;
  receivedBaseUnits?: string;
  explorerUrl: string | null;
};
