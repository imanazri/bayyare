import { usePrivy } from "@privy-io/react-auth";
import type { PublicInvoiceDto } from "@shared/schemas/invoice";
import type { QuoteDto } from "@shared/schemas/payment";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { DevnetBadge, networkLabel } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDate, formatDateTime } from "@web/components/ui/format";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { StatusBadge } from "@web/components/ui/StatusBadge";
import { ItemsTable, SettlementNote, TotalsTable } from "@web/features/invoices/InvoiceAmounts";
import { ExplorerLink, UsdcAmount } from "@web/features/payments/PaymentBits";
import { PayWithUsdc } from "@web/features/payments/PayWithUsdc";
import { useKeepPayMounted } from "@web/features/payments/useKeepPayMounted";
import { ApiRequestError, api } from "@web/lib/api";
import { useParams } from "react-router";

/** Public: anyone can view; paying needs a Privy sign-in (no business profile). */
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
      {invoice.data && (
        <PublicInvoice
          invoice={invoice.data}
          token={token}
          onRefresh={() => void invoice.refetch()}
        />
      )}
    </main>
  );
}

function PublicInvoice({
  invoice,
  token,
  onRefresh,
}: {
  invoice: PublicInvoiceDto;
  token: string;
  onRefresh: () => void;
}) {
  const { business } = invoice;
  const showPay = useKeepPayMounted(invoice.status);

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
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 [&_dd]:[overflow-wrap:anywhere] gap-y-1">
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-neutral-500 text-xs uppercase tracking-wide">Pays to (USDC)</p>
          <DevnetBadge network={invoice.network} />
        </div>
        <CopyValue value={invoice.recipientWallet} label="Copy recipient wallet address" />
        <p className="mt-1 text-neutral-500 text-xs">
          USDC on {networkLabel(invoice.network)}. Pay with the button below so your payment is
          matched to this invoice; don't send funds to this address manually.
        </p>
      </Card>

      {showPay ? (
        <CheckoutPay token={token} />
      ) : (
        <CheckoutOutcome invoice={invoice} onRefresh={onRefresh} />
      )}
    </>
  );
}

/** Sign in (any Privy user, no business profile needed), then pay with the public quote endpoint. */
function CheckoutPay({ token }: { token: string }) {
  const { ready, authenticated, login } = usePrivy();
  const queryClient = useQueryClient();

  if (!ready) return <LoadingState label="Loading sign-in…" />;

  if (!authenticated) {
    return (
      <Card className="flex flex-col gap-2">
        <Button className="w-full" onClick={() => login()}>
          Sign in to pay
        </Button>
        <p className="text-center text-neutral-500 text-xs">
          No account setup needed — a Solana wallet is created for you. You approve every transfer.
        </p>
      </Card>
    );
  }

  return (
    <section className="flex flex-col gap-2" aria-labelledby="pay-heading">
      <h2 id="pay-heading" className="font-semibold">
        Pay with USDC
      </h2>
      <PayWithUsdc
        getQuote={() =>
          api<QuoteDto>(`/public/invoices/${encodeURIComponent(token)}/quote`, { method: "POST" })
        }
        onSettled={() =>
          void queryClient.invalidateQueries({ queryKey: ["public-invoice", token] })
        }
      />
    </section>
  );
}

function CheckoutOutcome({
  invoice,
  onRefresh,
}: {
  invoice: PublicInvoiceDto;
  onRefresh: () => void;
}) {
  const { receipt } = invoice;

  if (invoice.status === "paid" || invoice.status === "review") {
    const review = invoice.status === "review";
    return (
      <Card
        className={`flex flex-col gap-2 ${review ? "border-amber-200 bg-amber-50" : "border-green-200 bg-green-50"}`}
      >
        <p className={`font-semibold ${review ? "text-amber-900" : "text-green-900"}`}>
          {review ? "Payment received — under review" : "Paid · verified on-chain"}
        </p>
        {review && (
          <p className="text-amber-900 text-sm">
            A payment arrived but didn't match the quote exactly. The business will check it and
            follow up. Don't pay again.
          </p>
        )}
        {receipt ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 [&_dd]:[overflow-wrap:anywhere] gap-y-1 text-sm">
            <dt className="text-neutral-600">Amount</dt>
            <dd className="text-right">
              <UsdcAmount amount={receipt.usdcAmount} network={invoice.network} />
            </dd>
            <dt className="text-neutral-600">Settled</dt>
            <dd className="text-right">{formatDateTime(receipt.settledAt)}</dd>
            <dt className="self-center text-neutral-600">Transaction</dt>
            <dd className="text-right">
              <ExplorerLink signature={receipt.signature} url={receipt.explorerUrl} />
            </dd>
          </dl>
        ) : (
          <p className="text-neutral-600 text-sm">Receipt details are not available yet.</p>
        )}
      </Card>
    );
  }

  if (invoice.status === "pending") {
    return (
      <Card className="flex flex-col gap-2">
        <p className="font-medium">A payment is being confirmed on Solana.</p>
        <p className="text-neutral-600 text-sm">
          This usually takes under a minute. Don't pay again while it's pending.
        </p>
        <Button variant="secondary" onClick={onRefresh}>
          Check again
        </Button>
      </Card>
    );
  }

  return (
    <p className="text-center text-neutral-600 text-sm">
      {invoice.status === "void"
        ? "This invoice was cancelled and can't be paid."
        : "This invoice isn't payable yet."}
    </p>
  );
}
