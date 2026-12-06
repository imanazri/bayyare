import { useMe } from "@web/features/home/useMe";
import { SendTestUsdc } from "./SendTestUsdc";

export function PayPage() {
  const me = useMe();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-semibold text-2xl">Pay</h1>
      <p className="text-neutral-600 text-sm">
        Supplier bills come in Phase 2. For now: a test transfer to prove in-app signing and
        on-chain verification.
      </p>
      {me.isPending && <p className="text-neutral-500 text-sm">Loading wallet…</p>}
      {me.isError && <p className="text-red-700 text-sm">{me.error.message}</p>}
      {me.data && !me.data.wallet && (
        <p className="text-neutral-500 text-sm">Creating your wallet…</p>
      )}
      {me.data?.wallet && <SendTestUsdc me={me.data} />}
    </section>
  );
}
