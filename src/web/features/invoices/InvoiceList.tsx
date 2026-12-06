import type { InvoiceDirection } from "@shared/domain";
import { ButtonLink } from "@web/components/ui/Button";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDate, formatFiat } from "@web/components/ui/format";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { StatusBadge } from "@web/components/ui/StatusBadge";
import { Link } from "react-router";
import { DIRECTION } from "./direction";
import { useInvoices } from "./useInvoices";

export function InvoiceList({ direction }: { direction: InvoiceDirection }) {
  const cfg = DIRECTION[direction];
  const invoices = useInvoices(direction);

  if (invoices.isPending) return <LoadingState label={`Loading ${cfg.noun}s…`} />;
  if (invoices.isError) {
    return (
      <ErrorState message={errorMessage(invoices.error)} onRetry={() => void invoices.refetch()} />
    );
  }
  if (invoices.data.invoices.length === 0) {
    return (
      <EmptyState
        title={`No ${cfg.noun}s yet`}
        action={<ButtonLink to={`${cfg.base}/new`}>New {cfg.noun}</ButtonLink>}
      >
        {direction === "RECEIVABLE"
          ? "Create an invoice in any currency and get paid in USDC."
          : "Record a supplier bill to pay it in USDC."}
      </EmptyState>
    );
  }

  return (
    <ul className="divide-y divide-neutral-200 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
      {invoices.data.invoices.map((inv) => (
        <li key={inv.id}>
          <Link
            to={`${cfg.base}/${inv.id}`}
            className="flex min-h-16 flex-col gap-1 px-4 py-3 focus-visible:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-neutral-900 focus-visible:-outline-offset-2"
          >
            {/* Name and amount share a line when they fit; a long amount wraps below instead
                of squeezing the name to "株…". Amounts are never truncated. */}
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span
                className="line-clamp-2 min-w-0 flex-1 basis-32 font-medium [overflow-wrap:anywhere]"
                title={inv.contactName}
              >
                {inv.contactName}
              </span>
              <span className="ml-auto text-right font-medium text-sm tabular-nums [overflow-wrap:anywhere]">
                {formatFiat(inv.total, inv.currency)}
              </span>
            </span>
            <span className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-neutral-500 text-xs">
                {inv.externalBillRef ?? inv.invoiceNumber} · Due {formatDate(inv.dueDate)}
              </span>
              <StatusBadge status={inv.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
