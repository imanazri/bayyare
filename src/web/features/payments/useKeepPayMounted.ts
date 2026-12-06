import type { InvoiceStatus } from "@shared/domain";
import { useState } from "react";

/**
 * Whether to render <PayWithUsdc>. True while the invoice is open, and stays true through
 * `pending` once it was open in this view, so a background refetch that sees `pending` mid-payment
 * doesn't unmount the live tracker. A page loaded already `pending` shows a notice instead.
 */
export function useKeepPayMounted(status: InvoiceStatus): boolean {
  const [wasOpen, setWasOpen] = useState(status === "open");
  if (status === "open" && !wasOpen) setWasOpen(true);
  return status === "open" || (status === "pending" && wasOpen);
}
