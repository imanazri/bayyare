// Domain enums shared by web and worker. Values match DB columns (docs/PLAN.md §11).

export const SETTLEMENT_ASSET = "USDC" as const;
export const USDC_DECIMALS = 6;

export const InvoiceDirection = ["RECEIVABLE", "PAYABLE"] as const;
export type InvoiceDirection = (typeof InvoiceDirection)[number];

export const InvoiceStatus = ["draft", "open", "pending", "paid", "review", "void"] as const;
export type InvoiceStatus = (typeof InvoiceStatus)[number];

export const QuoteStatus = ["active", "expired", "paid", "superseded"] as const;
export type QuoteStatus = (typeof QuoteStatus)[number];

export const PaymentType = ["INVOICE_RECEIPT", "BILL_PAYMENT", "EXTERNAL_TRANSFER"] as const;
export type PaymentType = (typeof PaymentType)[number];

export const PaymentStatus = ["pending", "finalized", "failed", "review"] as const;
export type PaymentStatus = (typeof PaymentStatus)[number];

export const ContactRole = ["customer", "supplier", "both"] as const;
export type ContactRole = (typeof ContactRole)[number];
