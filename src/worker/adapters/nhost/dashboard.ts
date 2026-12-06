// Read-only aggregates for the dashboard. Every query is filtered by the owner userId.
import type { InvoiceDirection, PaymentStatus, PaymentType } from "@shared/domain";
import type { NhostClient } from "./client";

type Agg = { aggregate: { count: number; sum: { reporting_value: string | null } } };
type CountAgg = { aggregate: { count: number } };

export type DashboardRaw = {
  income: { count: number; sum: string | null };
  incomeUnvalued: number;
  expense: { count: number; sum: string | null };
  expenseUnvalued: number;
  open: Array<{ direction: InvoiceDirection; currency: string; total: string; dueDate: string }>;
  needsReview: number;
  recent: Array<{
    id: string;
    type: PaymentType;
    status: PaymentStatus;
    reviewReason: string | null;
    signature: string;
    sender: string;
    recipient: string;
    baseUnits: string;
    network: string;
    settledAt: string;
    reportingValue: string | null;
    reportingCurrency: string | null;
    invoice: { id: string; invoiceNumber: string; contactName: string | null } | null;
  }>;
};

const QUERY = `query Dashboard($userId: uuid!, $currency: String!) {
  income: payments_aggregate(where: { user_id: { _eq: $userId }, type: { _eq: "INVOICE_RECEIPT" }, status: { _eq: "finalized" }, reporting_currency: { _eq: $currency } }) { aggregate { count sum { reporting_value } } }
  incomeUnvalued: payments_aggregate(where: { user_id: { _eq: $userId }, type: { _eq: "INVOICE_RECEIPT" }, status: { _eq: "finalized" }, _or: [{ reporting_currency: { _is_null: true } }, { reporting_currency: { _neq: $currency } }] }) { aggregate { count } }
  expense: payments_aggregate(where: { user_id: { _eq: $userId }, type: { _eq: "BILL_PAYMENT" }, status: { _eq: "finalized" }, reporting_currency: { _eq: $currency } }) { aggregate { count sum { reporting_value } } }
  expenseUnvalued: payments_aggregate(where: { user_id: { _eq: $userId }, type: { _eq: "BILL_PAYMENT" }, status: { _eq: "finalized" }, _or: [{ reporting_currency: { _is_null: true } }, { reporting_currency: { _neq: $currency } }] }) { aggregate { count } }
  open: invoices(where: { user_id: { _eq: $userId }, status: { _eq: "open" } }, limit: 1000) { direction currency total due_date }
  review: invoices_aggregate(where: { user_id: { _eq: $userId }, status: { _eq: "review" } }) { aggregate { count } }
  recent: payments(where: { user_id: { _eq: $userId } }, order_by: { settlement_time: desc }, limit: 10) {
    id type status review_reason signature sender recipient token_amount_base_units network settlement_time reporting_value reporting_currency
    invoice { id invoice_number contact_snapshot contact { name } }
  }
}`;

type RecentRow = {
  id: string;
  type: PaymentType;
  status: PaymentStatus;
  review_reason: string | null;
  signature: string;
  sender: string;
  recipient: string;
  token_amount_base_units: string;
  network: string;
  settlement_time: string;
  reporting_value: string | null;
  reporting_currency: string | null;
  invoice: {
    id: string;
    invoice_number: string;
    contact_snapshot: { name?: unknown } | null;
    contact: { name: string } | null;
  } | null;
};

export async function loadDashboard(
  db: NhostClient,
  userId: string,
  reportingCurrency: string,
): Promise<DashboardRaw> {
  const d = await db.request<{
    income: Agg;
    incomeUnvalued: CountAgg;
    expense: Agg;
    expenseUnvalued: CountAgg;
    open: Array<{ direction: InvoiceDirection; currency: string; total: string; due_date: string }>;
    review: CountAgg;
    recent: RecentRow[];
  }>(QUERY, { userId, currency: reportingCurrency });
  return {
    income: { count: d.income.aggregate.count, sum: d.income.aggregate.sum.reporting_value },
    incomeUnvalued: d.incomeUnvalued.aggregate.count,
    expense: { count: d.expense.aggregate.count, sum: d.expense.aggregate.sum.reporting_value },
    expenseUnvalued: d.expenseUnvalued.aggregate.count,
    open: d.open.map((o) => ({
      direction: o.direction,
      currency: o.currency,
      total: o.total,
      dueDate: o.due_date,
    })),
    needsReview: d.review.aggregate.count,
    recent: d.recent.map((r) => ({
      id: r.id,
      type: r.type,
      status: r.status,
      reviewReason: r.review_reason,
      signature: r.signature,
      sender: r.sender,
      recipient: r.recipient,
      baseUnits: r.token_amount_base_units,
      network: r.network,
      settledAt: r.settlement_time,
      reportingValue: r.reporting_value,
      reportingCurrency: r.reporting_currency,
      invoice: r.invoice
        ? {
            id: r.invoice.id,
            invoiceNumber: r.invoice.invoice_number,
            contactName:
              (typeof r.invoice.contact_snapshot?.name === "string"
                ? r.invoice.contact_snapshot.name
                : null) ??
              r.invoice.contact?.name ??
              null,
          }
        : null,
    })),
  };
}
