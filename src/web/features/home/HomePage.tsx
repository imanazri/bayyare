import { usePrivy } from "@privy-io/react-auth";
import { useState } from "react";
import { Link } from "react-router";
import { useMe } from "./useMe";

export function HomePage() {
  const { logout } = usePrivy();
  const me = useMe();

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="font-semibold text-2xl">Home</h1>
        <button
          type="button"
          onClick={() => logout()}
          className="min-h-11 px-2 text-neutral-500 text-sm"
        >
          Sign out
        </button>
      </header>

      {me.isPending && (
        <Card>
          <p className="text-neutral-500 text-sm" role="status">
            Loading your wallet…
          </p>
        </Card>
      )}

      {me.isError && (
        <Card>
          <p className="text-red-700 text-sm">{me.error.message}</p>
          <button
            type="button"
            onClick={() => me.refetch()}
            className="mt-2 min-h-11 font-medium text-sm underline"
          >
            Retry
          </button>
        </Card>
      )}

      {me.data && !me.data.wallet && (
        <Card>
          <p className="text-neutral-600 text-sm" role="status">
            Creating your Solana wallet…
          </p>
        </Card>
      )}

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
              className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-neutral-900 font-medium text-sm text-white focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Send test USDC (Devnet)
            </Link>
          </Card>
          <Card>
            <p className="text-neutral-500 text-xs uppercase tracking-wide">Your Solana wallet</p>
            <CopyAddress address={me.data.wallet.address} />
            {me.data.email && (
              <p className="mt-2 text-neutral-500 text-xs">Signed in as {me.data.email}</p>
            )}
          </Card>
        </>
      )}
    </section>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-neutral-200 bg-white p-4">{children}</div>;
}

function DevnetBadge({ network }: { network: string }) {
  if (network === "mainnet") return null;
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 text-xs">
      Solana {network} · test tokens
    </span>
  );
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(address);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="mt-1 flex min-h-11 w-full items-center justify-between gap-3 text-left"
      aria-label="Copy wallet address"
    >
      <span className="break-all font-mono text-sm">{address}</span>
      <span className="shrink-0 text-neutral-500 text-xs">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** Display-only: group the whole part, keep up to 6 dp. Input is a decimal string — no floats. */
function formatUsdc(value: string): string {
  const [whole = "0", frac = ""] = value.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${trimmed.padEnd(2, "0")}`;
}
