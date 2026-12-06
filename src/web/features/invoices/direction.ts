import type { InvoiceDirection } from "@shared/domain";

/** Per-direction copy and routes so invoices (receivables) and bills (payables) share one UI. */
export type DirectionConfig = {
  /** Base path for new/detail/edit routes. */
  base: string;
  /** Where the list lives. */
  listPath: string;
  listLabel: string;
  noun: string;
  Noun: string;
  contactRole: "customer" | "supplier";
  contactLabel: string;
};

export const DIRECTION: Record<InvoiceDirection, DirectionConfig> = {
  RECEIVABLE: {
    base: "/invoices",
    listPath: "/invoices",
    listLabel: "Invoices",
    noun: "invoice",
    Noun: "Invoice",
    contactRole: "customer",
    contactLabel: "Customer",
  },
  PAYABLE: {
    base: "/pay/bills",
    listPath: "/pay",
    listLabel: "Pay",
    noun: "bill",
    Noun: "Bill",
    contactRole: "supplier",
    contactLabel: "Supplier",
  },
};
