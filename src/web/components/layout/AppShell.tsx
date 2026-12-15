import { AuthGate, FullPageLoading } from "@web/features/auth/AuthGate";
import { OnboardingGate } from "@web/features/onboarding/OnboardingGate";
import { lazyRoute } from "@web/lib/lazy-route";
import { Suspense } from "react";

/** The signed-in chrome, split out so signed-out visitors (the landing) never download it. */
export const SignedInLayout = lazyRoute(() =>
  import("./SignedInLayout").then((m) => m.SignedInLayout),
);

type Preloadable = { preload: () => void };

/**
 * Signed-in pages, after onboarding for a new merchant. `prefetch`: page and modal chunks to fetch
 * when idle after sign-in.
 */
export function AppShell({ prefetch = [] }: { prefetch?: readonly Preloadable[] }) {
  return (
    <AuthGate>
      {/* A new merchant sets up their store first (steps 2–4; Privy sign-in is step 1). */}
      <OnboardingGate>
        <Suspense fallback={<FullPageLoading />}>
          <SignedInLayout prefetch={prefetch} />
        </Suspense>
      </OnboardingGate>
    </AuthGate>
  );
}
