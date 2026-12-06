import type { InvoiceDirection } from "@shared/domain";
import type { InvoiceDto } from "@shared/schemas/invoice";
import type { QuoteDto } from "@shared/schemas/payment";
import { useQueryClient } from "@tanstack/react-query";
import { Button, ButtonLink } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { CLIENT_NETWORK, DevnetBadge, networkLabel } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatDate } from "@web/components/ui/format";
import { PageHeader } from "@web/components/ui/PageHeader";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { StatusBadge } from "@web/components/ui/StatusBadge";
import { PaymentsList } from "@web/features/payments/PaymentsList";
import { PayWithUsdc } from "@web/features/payments/PayWithUsdc";
import { useKeepPayMounted } from "@web/features/payments/useKeepPayMounted";
import { ApiRequestError } from "@web/lib/api";
import { useApi } from "@web/lib/useApi";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { DIRECTION } from "./direction";
import { ItemsTable, SettlementNote, TotalsTable } from "./InvoiceAmounts";
import { useDeleteInvoice, useInvoice, useInvoiceTransition } from "./useInvoices";

export function InvoiceDetailPage({ direction }: { direction: InvoiceDirection }) {
  const { id = "" } = useParams();
  const invoice = useInvoice(id);
  const cfg = DIRECTION[invoice.data?.direction ?? direction];

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={
          invoice.data ? (invoice.data.externalBillRef ?? invoice.data.invoiceNumber) : cfg.Noun
        }
        back={{ to: cfg.listPath, label: cfg.listLabel }}
        action={invoice.data && <StatusBadge status={invoice.data.status} />}
      />
      {invoice.isPending && <LoadingState label={`Loading ${cfg.noun}…`} />}
      {invoice.isError && (
        <ErrorState
          message={
            invoice.error instanceof ApiRequestError && invoice.error.status === 404
              ? `This ${cfg.noun} doesn't exist or was deleted.`
              : errorMessage(invoice.error)
          }
          onRetry={() => void invoice.refetch()}
        />
      )}
      {invoice.data && <InvoiceDetail invoice={invoice.data} />}
    </section>
  );
}

function InvoiceDetail({ invoice }: { invoice: InvoiceDto }) {
  const cfg = DIRECTION[invoice.direction];
  const contactName = invoice.contactSnapshot?.name ?? invoice.contactName;
  const issued = invoice.status !== "draft";

  return (
    <>
      <Card className="flex flex-col gap-3">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 [&_dd]:[overflow-wrap:anywhere] gap-y-1 text-sm">
          <dt className="text-neutral-500">{cfg.contactLabel}</dt>
          <dd className="text-right">
            <Link to={`/contacts/${invoice.contactId}`} className="underline">
              {contactName}
            </Link>
          </dd>
          {invoice.direction === "PAYABLE" && (
            <>
              <dt className="text-neutral-500">Our ref</dt>
              <dd className="text-right">{invoice.invoiceNumber}</dd>
            </>
          )}
          <dt className="text-neutral-500">Issued</dt>
          <dd className="text-right">{formatDate(invoice.issueDate)}</dd>
          <dt className="text-neutral-500">Due</dt>
          <dd className="text-right">{formatDate(invoice.dueDate)}</dd>
          <dt className="text-neutral-500">Currency</dt>
          <dd className="text-right">{invoice.currency.toUpperCase()}</dd>
        </dl>
        {invoice.description && (
          <p className="whitespace-pre-line text-neutral-700 text-sm">{invoice.description}</p>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">Items</h2>
        <ItemsTable items={invoice.items} currency={invoice.currency} />
        <TotalsTable totals={invoice} label={`Total (${invoice.currency.toUpperCase()})`} />
        <SettlementNote currency={invoice.currency} network={CLIENT_NETWORK} />
      </Card>

      {issued && invoice.direction === "RECEIVABLE" && invoice.publicPath && (
        <ShareLink path={invoice.publicPath} invoiceNumber={invoice.invoiceNumber} />
      )}

      {issued && invoice.recipientWallet && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-neutral-500 text-xs uppercase tracking-wide">USDC destination</p>
            <DevnetBadge />
          </div>
          <CopyValue value={invoice.recipientWallet} label="Copy USDC destination address" />
          <p className="mt-1 text-neutral-500 text-xs">
            {invoice.direction === "RECEIVABLE"
              ? `Your wallet on ${networkLabel(CLIENT_NETWORK)}.`
              : `Supplier wallet on ${networkLabel(CLIENT_NETWORK)}, frozen when the bill was issued. Verify it with the supplier out-of-band.`}
          </p>
        </Card>
      )}

      {invoice.direction === "PAYABLE" && <BillPayment invoice={invoice} />}

      <PaymentsList payments={invoice.payments ?? []} />

      <Actions invoice={invoice} />
    </>
  );
}

function BillPayment({ invoice }: { invoice: InvoiceDto }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const refetch = useInvoice(invoice.id).refetch;
  const showPay = useKeepPayMounted(invoice.status);

  if (invoice.status === "pending" && !showPay) {
    return (
      <Card className="flex flex-col gap-2">
        <p className="font-medium">A payment is being confirmed on Solana.</p>
        <p className="text-neutral-600 text-sm">Don't pay again while it's pending.</p>
        <Button variant="secondary" onClick={() => void refetch()}>
          Check again
        </Button>
      </Card>
    );
  }
  if (!showPay) return null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="pay-bill-heading">
      <h2 id="pay-bill-heading" className="font-semibold">
        Pay this bill
      </h2>
      {invoice.recipientWallet && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" role="note">
          <p className="font-medium text-amber-900">
            Check the supplier wallet address out-of-band before paying
          </p>
          <p className="mt-1 text-amber-900 text-xs">
            Confirm it with the supplier by phone or another channel. USDC sent to a wrong address
            can't be recovered.
          </p>
          <p className="mt-2 break-all font-mono text-xs">{invoice.recipientWallet}</p>
        </div>
      )}
      <PayWithUsdc
        getQuote={() =>
          api<QuoteDto>(`/invoices/${encodeURIComponent(invoice.id)}/quote`, { method: "POST" })
        }
        onSettled={() => {
          void queryClient.invalidateQueries({ queryKey: ["invoice", invoice.id] });
          void queryClient.invalidateQueries({ queryKey: ["invoices", "PAYABLE"] });
        }}
      />
    </section>
  );
}

function ShareLink({ path, invoiceNumber }: { path: string; invoiceNumber: string }) {
  const url = `${window.location.origin}${path}`;
  const canShare = typeof navigator.share === "function";
  return (
    <Card>
      <p className="text-neutral-500 text-xs uppercase tracking-wide">Payment link</p>
      <CopyValue value={url} label="Copy payment link" />
      <p className="mt-1 text-neutral-500 text-xs">
        Anyone with this link can view the invoice and pay it. No login needed to view.
      </p>
      {canShare && (
        <Button
          variant="secondary"
          className="mt-3 w-full"
          onClick={() => {
            navigator.share({ title: `Invoice ${invoiceNumber}`, url }).catch(() => {
              // User cancelled the share sheet: nothing to do.
            });
          }}
        >
          Share link
        </Button>
      )}
    </Card>
  );
}

function Actions({ invoice }: { invoice: InvoiceDto }) {
  const cfg = DIRECTION[invoice.direction];
  const navigate = useNavigate();
  const issue = useInvoiceTransition(invoice.id, "issue");
  const voidIt = useInvoiceTransition(invoice.id, "void");
  const del = useDeleteInvoice(invoice.id, invoice.direction);
  const [lastAction, setLastAction] = useState<"issue" | "void" | "delete" | null>(null);
  const busy = issue.isPending || voidIt.isPending || del.isPending;
  const error =
    lastAction === "issue"
      ? issue.error
      : lastAction === "void"
        ? voidIt.error
        : lastAction === "delete"
          ? del.error
          : null;

  if (invoice.status !== "draft" && invoice.status !== "open") return null;

  return (
    <Card className="flex flex-col gap-2">
      {invoice.status === "draft" && (
        <>
          <Button
            disabled={busy}
            onClick={() => {
              setLastAction("issue");
              issue.mutate();
            }}
          >
            {issue.isPending ? "Issuing…" : `Issue ${cfg.noun}`}
          </Button>
          <p className="text-neutral-500 text-xs">
            Issuing locks the details
            {invoice.direction === "RECEIVABLE" ? " and creates a shareable payment link." : "."}
          </p>
          <ButtonLink to={`${cfg.base}/${invoice.id}/edit`} variant="secondary">
            Edit draft
          </ButtonLink>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete this draft ${cfg.noun}? This can't be undone.`)) return;
              setLastAction("delete");
              del.mutate(undefined, {
                onSuccess: () => navigate(cfg.listPath, { replace: true }),
              });
            }}
          >
            {del.isPending ? "Deleting…" : "Delete draft"}
          </Button>
        </>
      )}
      {invoice.status === "open" && (
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            if (!window.confirm(`Void this ${cfg.noun}? It can no longer be paid.`)) return;
            setLastAction("void");
            voidIt.mutate();
          }}
        >
          {voidIt.isPending ? "Voiding…" : `Void ${cfg.noun}`}
        </Button>
      )}
      {error && <ActionError error={error} invoice={invoice} />}
    </Card>
  );
}

function ActionError({ error, invoice }: { error: Error; invoice: InvoiceDto }) {
  const code = error instanceof ApiRequestError ? error.error.code : null;
  return (
    <div className="text-red-700 text-sm" role="alert">
      <p>{errorMessage(error)}</p>
      {code === "profile_incomplete" && (
        <Link to="/profile" className="mt-1 inline-flex min-h-11 items-center underline">
          Complete your profile
        </Link>
      )}
      {code === "missing_supplier_wallet" && (
        <Link
          to={`/contacts/${invoice.contactId}`}
          className="mt-1 inline-flex min-h-11 items-center underline"
        >
          Add the supplier's wallet address
        </Link>
      )}
    </div>
  );
}
