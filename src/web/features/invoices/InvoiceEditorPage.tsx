import type { InvoiceDirection } from "@shared/domain";
import { ButtonLink } from "@web/components/ui/Button";
import { errorMessage } from "@web/components/ui/form-errors";
import { PageHeader } from "@web/components/ui/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { useParams, useSearchParams } from "react-router";
import { DIRECTION } from "./direction";
import { InvoiceForm } from "./InvoiceForm";
import { useInvoice } from "./useInvoices";

export function InvoiceNewPage({ direction }: { direction: InvoiceDirection }) {
  const cfg = DIRECTION[direction];
  const [params] = useSearchParams();
  const contactId = params.get("contactId");
  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={`New ${cfg.noun}`} back={{ to: cfg.listPath, label: cfg.listLabel }} />
      {/* Remount when returning from "+ New contact" so the new contact is preselected. */}
      <InvoiceForm key={contactId ?? ""} direction={direction} initialContactId={contactId} />
    </section>
  );
}

export function InvoiceEditPage({ direction }: { direction: InvoiceDirection }) {
  const cfg = DIRECTION[direction];
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const invoice = useInvoice(id);
  const detailPath = `${cfg.base}/${id}`;

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={`Edit ${cfg.noun}`} back={{ to: detailPath, label: "Back" }} />
      {invoice.isPending && <LoadingState />}
      {invoice.isError && (
        <ErrorState message={errorMessage(invoice.error)} onRetry={() => void invoice.refetch()} />
      )}
      {invoice.data && invoice.data.status !== "draft" && (
        <EmptyState
          title="Only drafts can be edited"
          action={<ButtonLink to={detailPath}>View {cfg.noun}</ButtonLink>}
        >
          This {cfg.noun} has been issued, so its details are locked.
        </EmptyState>
      )}
      {invoice.data?.status === "draft" && (
        <InvoiceForm
          key={params.get("contactId") ?? ""}
          direction={invoice.data.direction}
          invoice={
            params.get("contactId")
              ? { ...invoice.data, contactId: params.get("contactId") ?? invoice.data.contactId }
              : invoice.data
          }
        />
      )}
    </section>
  );
}
