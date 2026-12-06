import type { PaymentStatus, PaymentType } from "@shared/domain";

/** Money totals in the user's reporting currency (decimal strings). */
export type ReportedTotal = {
  /** Sum of valuations captured AT SETTLEMENT in the current reporting currency. */
  total: string;
  count: number;
  /** Settled payments without a valuation in this currency (price unavailable then, or valued
   * in a previous reporting currency). Excluded from `total`, shown so totals aren't overstated. */
  unvalued: number;
};

export type OutstandingSummary = {
  count: number;
  overdue: number;
  /** Open amounts per invoice currency (exact, decimal strings). */
  byCurrency: Array<{ currency: string; total: string; count: number }>;
  /** Indicative sum converted to the reporting currency at live reference prices; null if
   * prices are unavailable. Not an FX rate or guaranteed value. */
  indicativeTotal: string | null;
};

export type ActivityItem = {
  id: string;
  type: PaymentType;
  status: PaymentStatus;
  reviewReason: string | null;
  /** in = USDC received, out = USDC sent. */
  direction: "in" | "out";
  usdcAmount: string;
  network: string;
  /** Contact name for invoice/bill payments; the other wallet for transfers. */
  counterparty: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  settledAt: string;
  signature: string;
  explorerUrl: string;
  reportingValue: string | null;
  reportingCurrency: string | null;
};

export type DashboardDto = {
  reportingCurrency: string;
  wallet: {
    address: string;
    network: string;
    /** Decimal strings; null when the balance lookup failed. */
    usdc: string | null;
    sol: string | null;
    /** Live, indicative value of the USDC balance in the reporting currency. */
    indicativeValue: string | null;
    priceAsOf: string | null;
  } | null;
  /** Verified customer payments (INVOICE_RECEIPT). Wallet top-ups and transfers never count. */
  income: ReportedTotal;
  /** Verified supplier payments (BILL_PAYMENT). External transfers never count. */
  expense: ReportedTotal;
  receivables: OutstandingSummary;
  payables: OutstandingSummary;
  /** Invoices/bills flagged for review. */
  needsReview: number;
  recent: ActivityItem[];
};
