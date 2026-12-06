import { usePrivy } from "@privy-io/react-auth";
import { ButtonLink } from "@web/components/ui/Button";
import { Card } from "@web/components/ui/Card";
import { CopyValue } from "@web/components/ui/CopyValue";
import { DevnetBadge } from "@web/components/ui/DevnetBadge";
import { errorMessage } from "@web/components/ui/form-errors";
import { formatUsdc } from "@web/components/ui/format";
import { ErrorState, LoadingState } from "@web/components/ui/States";
import { useProfile } from "@web/features/profile/useProfile";
import { Link } from "react-router";
import { useMe } from "./useMe";

export function HomePage() {
  const { logout } = usePrivy();
  const me = useMe();
  const profile = useProfile();

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="font-semibold text-2xl">
          {profile.data?.businessName ? profile.data.businessName : "Home"}
        </h1>
        <button
          type="button"
          onClick={() => logout()}
          className="min-h-11 px-2 text-neutral-500 text-sm focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          Sign out
        </button>
      </header>

      {profile.data && !profile.data.businessName && (
        <Card className="border-amber-200 bg-amber-50">
          <p className="font-semibold">Set up your business</p>
          <p className="mt-1 text-neutral-700 text-sm">
            Add your business name and home currency so your invoices look professional.
          </p>
          <ButtonLink to="/profile" className="mt-3 w-full">
            Set up profile
          </ButtonLink>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <ButtonLink to="/invoices/new">Get paid</ButtonLink>
        <ButtonLink to="/pay/bills/new" variant="secondary">
          Pay supplier
        </ButtonLink>
      </div>

      {me.isPending && <LoadingState label="Loading your wallet…" />}

      {me.isError && (
        <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      )}

      {me.data && !me.data.wallet && <LoadingState label="Creating your Solana wallet…" />}

      {me.data?.wallet && (
        <>
          <Card>
            <div className="flex items-center justify-between">
              <p className="text-neutral-500 text-xs uppercase tracking-wide">USDC balance</p>
              <DevnetBadge network={me.data.wallet.network} />
            </div>
            <p className="mt-1 font-semibold text-3xl tabular-nums">
              {me.data.balances ? formatUsdc(me.data.balances.usdc) : "—"}{" "}
              <span className="font-medium text-base text-neutral-500">USDC</span>
            </p>
            <p className="mt-1 text-neutral-500 text-sm tabular-nums">
              {me.data.balances
                ? `${me.data.balances.sol} SOL for network fees`
                : "Balance unavailable"}
            </p>
            <Link
              to="/pay"
              className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 font-medium text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Send test USDC (Devnet)
            </Link>
          </Card>
          <Card>
            <p className="text-neutral-500 text-xs uppercase tracking-wide">Your Solana wallet</p>
            <CopyValue value={me.data.wallet.address} label="Copy wallet address" />
            {me.data.email && (
              <p className="mt-2 text-neutral-500 text-xs">Signed in as {me.data.email}</p>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
