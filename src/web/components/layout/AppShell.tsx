import { FullPageLoading } from "@web/features/auth/FullPageLoading";
import { OnboardingGate } from "@web/features/onboarding/OnboardingGate";
import { SignedInLayout } from "@web/pages";
import { Suspense } from "react";

type Preloadable = { preload: () => void };

/**
 * Signed-in pages, after onboarding for a new merchant. Only rendered for a signed-in merchant
 * (features/auth/AuthRoot.tsx). `prefetch`: page and modal chunks to fetch when idle after sign-in.
 */
export function AppShell({ prefetch = [] }: { prefetch?: readonly Preloadable[] }) {
  return (
    // A new merchant sets up their store first (steps 2–4; Privy sign-in is step 1).
    <OnboardingGate>
      <Suspense fallback={<FullPageLoading />}>
        <SignedInLayout prefetch={prefetch} />
      </Suspense>
    </OnboardingGate>
  );
}
