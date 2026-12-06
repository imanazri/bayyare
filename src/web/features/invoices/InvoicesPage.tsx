import { ButtonLink } from "@web/components/ui/Button";
import { PageHeader } from "@web/components/ui/PageHeader";
import { InvoiceList } from "./InvoiceList";

export function InvoicesPage() {
  return (
    <section className="flex flex-col gap-4">
      <PageHeader title="Invoices" action={<ButtonLink to="/invoices/new">+ New</ButtonLink>} />
      <InvoiceList direction="RECEIVABLE" />
    </section>
  );
}
