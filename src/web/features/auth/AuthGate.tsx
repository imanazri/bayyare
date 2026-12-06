import { usePrivy } from "@privy-io/react-auth";
import { devDataMode } from "@web/dev/mode";
import type { ReactNode } from "react";

/** Private app sections render only for signed-in users. Public checkout does not use this. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { ready, authenticated, login } = usePrivy();
  // Dev-only: fixture data modes render the app without signing in (no real data is reachable).
  const devBypass = import.meta.env.DEV && devDataMode() !== null;
  if (devBypass) return <>{children}</>;

  if (!ready) {
    return (
      <div
        className="flex min-h-full items-center justify-center text-neutral-500 text-sm"
        role="status"
      >
        Loading…
      </div>
    );
  }

  if (!authenticated) {
    return (
      <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 px-6">
        <div>
          <h1 className="font-semibold text-3xl tracking-tight">Get paid globally.</h1>
          <p className="mt-2 text-neutral-600">
            Invoice in any currency, settle in USDC on Solana, track it all in your home currency.
          </p>
        </div>
        <button
          type="button"
          onClick={() => login()}
          className="min-h-12 rounded-xl bg-neutral-900 px-4 font-medium text-white active:scale-[0.98]"
        >
          Sign in with Google or email
        </button>
        <p className="text-neutral-500 text-xs">
          A Solana wallet is created for you automatically. You approve every transfer.
        </p>
      </main>
    );
  }

  return <>{children}</>;
}
