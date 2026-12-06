import type { PaymentProgress } from "@shared/schemas/payment";

const REASONS: Record<string, string> = {
  late: "it arrived after the quote expired",
  underpaid: "less USDC arrived than the quote required",
  overpaid: "more USDC arrived than the quote required",
  invoice_paid: "the invoice was already paid",
  transaction_failed: "the transaction failed on-chain",
  ambiguous: "the transfer couldn't be matched unambiguously",
};

/** Human copy for a server review/failure reason code. Unknown codes are de-snaked, not hidden. */
export function reasonLabel(reason: string | null): string {
  if (!reason) return "the transfer didn't match the quote exactly";
  return REASONS[reason] ?? reason.replaceAll("_", " ");
}

/** Statuses after which polling stops. */
export const TERMINAL_PROGRESS: ReadonlySet<PaymentProgress> = new Set([
  "paid",
  "review",
  "failed",
  "expired",
]);
