import type { PublicInvoiceDto } from "@shared/schemas/invoice";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { DevnetBadge, networkLabel } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDate } from "@web/components/ui/format";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { StatusBadge } from "@web/components/ui/StatusBadge";
import { ItemsTable, SettlementNote, TotalsTable } from "@web/features/invoices/InvoiceAmounts";
import { ApiRequestError, api } from "@web/lib/api";
import { useParams } from "react-router";

/** Public, no login: the payer's view of an issued invoice. */
export function CheckoutPage() {
  const { token = "" } = useParams();
  const invoice = useQuery({
    queryKey: ["public-invoice", token],
    queryFn: () => api<PublicInvoiceDto>(`/public/invoices/${encodeURIComponent(token)}`),
    retry: (count, err) => !(err instanceof ApiRequestError && err.status < 500) && count < 2,
  });
  const notFound = invoice.error instanceof ApiRequestError && invoice.error.status === 404;

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col gap-4 px-4 pt-6 pb-12">
      {invoice.isPending && <LoadingState label="Loading invoice…" />}
      {notFound && (
        <EmptyState title="This payment link isn't valid">
          It may have been mistyped, voided or removed. Ask the sender for a new link.
        </EmptyState>
      )}
      {invoice.isError && !notFound && (
        <ErrorState message={errorMessage(invoice.error)} onRetry={() => void invoice.refetch()} />
      )}
      {invoice.data && <PublicInvoice invoice={invoice.data} />}
    </main>
  );
}

function PublicInvoice({ invoice }: { invoice: PublicInvoiceDto }) {
  const { business } = invoice;
  const payable = invoice.status === "open";

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-neutral-500 text-xs uppercase tracking-wide">Invoice from</p>
          <h1 className="break-words font-semibold text-2xl">
            {business.businessName ?? "Unnamed business"}
          </h1>
        </div>
        <StatusBadge status={invoice.status} />
      </header>

      <Card className="flex flex-col gap-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-neutral-500">Invoice</dt>
          <dd className="text-right">{invoice.invoiceNumber}</dd>
          <dt className="text-neutral-500">Billed to</dt>
          <dd className="text-right">{invoice.billedTo.name}</dd>
          <dt className="text-neutral-500">Issued</dt>
          <dd className="text-right">{formatDate(invoice.issueDate)}</dd>
          <dt className="text-neutral-500">Due</dt>
          <dd className="text-right">{formatDate(invoice.dueDate)}</dd>
        </dl>
        {(business.billingAddress || business.email || business.taxId) && (
          <div className="border-neutral-100 border-t pt-3 text-neutral-600 text-xs">
            {business.billingAddress && (
              <p className="whitespace-pre-line">{business.billingAddress}</p>
            )}
            {business.email && <p>{business.email}</p>}
            {business.taxId && <p>Tax ID: {business.taxId}</p>}
          </div>
        )}
        {invoice.description && (
          <p className="whitespace-pre-line text-neutral-700">{invoice.description}</p>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">Items</h2>
        <ItemsTable items={invoice.items} currency={invoice.currency} />
        <TotalsTable totals={invoice} label={`Total (${invoice.currency.toUpperCase()})`} />
        <SettlementNote currency={invoice.currency} network={invoice.network} />
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2">
          <p className="text-neutral-500 text-xs uppercase tracking-wide">Pays to (USDC)</p>
          <DevnetBadge network={invoice.network} />
        </div>
        <CopyValue value={invoice.recipientWallet} label="Copy recipient wallet address" />
        <p className="mt-1 text-neutral-500 text-xs">
          USDC on {networkLabel(invoice.network)}. Pay with the button below so your payment is
          matched to this invoice; don't send funds to this address manually.
        </p>
      </Card>

      {payable ? (
        <Card>
          <Button className="w-full" disabled>
            Pay with USDC
          </Button>
          <p className="mt-2 text-center text-neutral-500 text-xs">
            Payment opens in the next phase.
          </p>
        </Card>
      ) : (
        <p className="text-center text-neutral-600 text-sm">
          {invoice.status === "paid"
            ? "This invoice has been paid."
            : invoice.status === "void"
              ? "This invoice was voided and can't be paid."
              : invoice.status === "pending"
                ? "A payment is being confirmed on-chain."
                : invoice.status === "review"
                  ? "A payment was received and is being reviewed."
                  : "This invoice isn't payable yet."}
        </p>
      )}
    </>
  );
}
