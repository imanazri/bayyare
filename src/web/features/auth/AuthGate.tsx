import { usePrivy } from "@privy-io/react-auth";
import { devDataMode } from "@web/dev/mode";
import { lazyRoute } from "@web/lib/lazy-route";
import { type ReactNode, Suspense, useState } from "react";
import { mightBeSignedIn } from "./session-hint";

// The landing (with GSAP and three.js) is its own chunk, so signed-in users never download it.
const LandingPage = lazyRoute(() =>
  import("@web/features/landing/LandingPage").then((m) => m.LandingPage),
);

/** Start fetching the landing chunk early (the router calls this for likely signed-out visits). */
export const preloadLanding = () => LandingPage.preload();

/** Private app sections render only for signed-in users. Public checkout does not use this. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { ready, authenticated } = usePrivy();
  // Read once: a sign-in made on the landing flips `authenticated`, not this.
  const [returning] = useState(mightBeSignedIn);
  // Dev-only: fixture data modes render the app without signing in (no real data is reachable).
  const devBypass = import.meta.env.DEV && devDataMode() !== null;
  if (devBypass) return <>{children}</>;

  // Nobody waits for Privy to start. A visitor it might sign back in gets the app at once (its
  // API calls wait for Privy, lib/useApi.ts; if the session turns out gone, the landing replaces
  // it). Anyone else is signed out for sure and gets the landing (its Sign in waits by itself).
  const signedIn = ready ? authenticated : returning;

  // Signed-out visitors get the one-page landing; its CTAs sign in and land on the chosen flow.
  if (!signedIn) {
    return (
      <Suspense fallback={<FullPageLoading />}>
        <LandingPage />
      </Suspense>
    );
  }

  return <>{children}</>;
}

/**
 * A page-sized chunk or the profile still loading: a plain blank page, not a spinner. These waits
 * are short (cached or prefetched chunks), and a flash of "Loading…" reads worse than nothing.
 */
export function FullPageLoading() {
  return <div className="min-h-full" aria-busy="true" />;
}
