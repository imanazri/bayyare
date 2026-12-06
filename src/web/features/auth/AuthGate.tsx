import { usePrivy } from "@privy-io/react-auth";
import { devDataMode } from "@web/dev/mode";
import { LandingPage } from "@web/features/landing/LandingPage";
import type { ReactNode } from "react";

/** Private app sections render only for signed-in users. Public checkout does not use this. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { ready, authenticated } = usePrivy();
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

  // Signed-out visitors get the one-page landing; its CTAs sign in and land on the chosen flow.
  if (!authenticated) return <LandingPage />;

  return <>{children}</>;
}
