import { ButtonLink } from "@web/components/ui/Button";
import { errorMessage } from "@web/components/ui/form-errors";
import { PageHeader } from "@web/components/ui/PageHeader";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { useMe } from "@web/features/home/useMe";
import { InvoiceList } from "@web/features/invoices/InvoiceList";
import { SendTestUsdc } from "./SendTestUsdc";

export function PayPage() {
  const me = useMe();
  return (
    <section className="flex flex-col gap-4">
      <PageHeader title="Pay" action={<ButtonLink to="/pay/bills/new">+ New bill</ButtonLink>} />

      <h2 className="font-semibold text-lg">Supplier bills</h2>
      <InvoiceList direction="PAYABLE" />

      <h2 className="mt-4 font-semibold text-lg">External transfer (test)</h2>
      <p className="-mt-2 text-neutral-600 text-sm">
        Send USDC from your wallet to any address. Recorded as a wallet transfer, not a business
        expense.
      </p>
      {me.isPending && <LoadingState label="Loading wallet…" />}
      {me.isError && (
        <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      )}
      {me.data && !me.data.wallet && <LoadingState label="Creating your wallet…" />}
      {me.data?.wallet && <SendTestUsdc me={me.data} />}
    </section>
  );
}
