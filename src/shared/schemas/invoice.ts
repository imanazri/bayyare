import { InvoiceDirection, type InvoiceStatus } from "@shared/domain";
import { z } from "zod";
import { currencyCode, decimalString, isoDate, optionalText, percentString, uuid } from "./common";
import type { PaymentDto } from "./payment";

export const invoiceItemInput = z.object({
  description: z.string().trim().min(1, "Describe the item").max(500),
  quantity: decimalString("Quantity", 4).refine(
    (v) => /[1-9]/.test(v),
    "Quantity must be more than 0",
  ),
  unitPrice: decimalString("Unit price", 6),
});
export type InvoiceItemInput = z.input<typeof invoiceItemInput>;

const invoiceFields = {
  contactId: uuid,
  /** Payables: the supplier's own bill number. Receivables get an auto number (INV-0001). */
  externalBillRef: optionalText(120),
  description: optionalText(2000),
  issueDate: isoDate,
  dueDate: isoDate,
  currency: currencyCode,
  discountPercent: percentString("Discount").default("0"),
  taxPercent: percentString("Tax").default("0"),
  items: z.array(invoiceItemInput).min(1, "Add at least one line item").max(100),
};

const dueAfterIssue = (v: { issueDate?: string; dueDate?: string }) =>
  !v.issueDate || !v.dueDate || v.dueDate >= v.issueDate;
const dueMessage = { message: "Due date can't be before the issue date", path: ["dueDate"] };

/** POST /api/invoices — creates a DRAFT. Totals are computed by the server. */
export const createInvoiceInput = z
  .object({ direction: z.enum(InvoiceDirection), ...invoiceFields })
  .refine(dueAfterIssue, dueMessage);
export type CreateInvoiceInput = z.input<typeof createInvoiceInput>;

/** PATCH /api/invoices/:id — drafts only. `items`, when present, replaces all lines. */
export const updateInvoiceInput = z
  .object(invoiceFields)
  .partial()
  .refine(dueAfterIssue, dueMessage);
export type UpdateInvoiceInput = z.input<typeof updateInvoiceInput>;

export const listInvoicesQuery = z.object({ direction: z.enum(InvoiceDirection) });

export type InvoiceItemDto = {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
};

export type InvoiceContactSnapshot = {
  name: string;
  email: string | null;
  country: string | null;
  billingAddress: string | null;
};
export type BusinessSnapshot = {
  businessName: string | null;
  billingAddress: string | null;
  email: string | null;
  taxId: string | null;
};

export type InvoiceSummaryDto = {
  id: string;
  direction: InvoiceDirection;
  invoiceNumber: string;
  externalBillRef: string | null;
  contactId: string;
  /** Live contact name for drafts, the issued snapshot otherwise. */
  contactName: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  /** Decimal string in the currency's minor units. */
  total: string;
  status: InvoiceStatus;
  createdAt: string;
};

export type InvoiceDto = InvoiceSummaryDto & {
  description: string | null;
  discountPercent: string;
  taxPercent: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  items: InvoiceItemDto[];
  /** Receivables only, once issued: path of the public payment page, e.g. /checkout/<token>. */
  publicPath: string | null;
  /** Frozen at issue: where USDC must be sent (owner's wallet for receivables, supplier's for bills). */
  recipientWallet: string | null;
  contactSnapshot: InvoiceContactSnapshot | null;
  issuedAt: string | null;
  updatedAt: string;
  /** On-chain settlements recorded against this invoice/bill (newest first). */
  payments: PaymentDto[];
};

export type InvoicesResponse = { invoices: InvoiceSummaryDto[] };

/** GET /api/public/invoices/:token — minimal read-only view for the payer. No internal ids. */
export type PublicInvoiceDto = {
  invoiceNumber: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  currency: string;
  description: string | null;
  items: Array<Omit<InvoiceItemDto, "id">>;
  discountPercent: string;
  taxPercent: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  total: string;
  business: BusinessSnapshot;
  billedTo: { name: string };
  recipientWallet: string;
  network: string;
  /** Receipt of the settling payment once the invoice is paid (or under review). */
  receipt: {
    signature: string;
    explorerUrl: string;
    usdcAmount: string;
    settledAt: string;
  } | null;
};
