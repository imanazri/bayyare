import { FullPageLoading } from "@web/features/auth/FullPageLoading";
import { useProfile } from "@web/features/profile/useProfile";
import { lazyRoute } from "@web/lib/lazy-route";
import { type ReactNode, Suspense, useEffect, useState } from "react";
import {
  clearOnboardingStep,
  type OnboardingStep,
  readOnboardingStep,
  readStoreSetUp,
  writeOnboardingStep,
  writeStoreSetUp,
} from "./step";

const Onboarding = lazyRoute(() => import("./Onboarding").then((m) => m.Onboarding));

/**
 * First sign-in: a new merchant (no store name yet) sets up their store before the app opens.
 * Privy is step 1; this shows steps 2–4 (store and tax, wallet, first product). Once started it
 * runs to the end even though step 2 saves the name, and a reload resumes at the same step.
 * If the profile can't load, the app opens as usual and its pages show the error.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const profile = useProfile();
  const [step, setStep] = useState<OnboardingStep | null>(() => readOnboardingStep());
  const [knownSetUp] = useState(readStoreSetUp);
  const named = profile.data ? profile.data.businessName !== null : null;
  useEffect(() => {
    if (named !== null) writeStoreSetUp(named);
  }, [named]);

  // A store this browser has seen set up opens at once; only a first start waits for the profile.
  if (profile.isPending) return knownSetUp && step === null ? <>{children}</> : <FullPageLoading />;
  if (!profile.data) return <>{children}</>;

  // Unnamed: the store step. Named: the step it was on (Back from the wallet reopens the store).
  const current: OnboardingStep | null = named ? step : "store";
  if (current === null) return <>{children}</>;

  return (
    <Suspense fallback={<FullPageLoading />}>
      <Onboarding
        profile={profile.data}
        step={current}
        // Set before the store step saves, so the new name doesn't end onboarding early.
        go={(next) => {
          writeOnboardingStep(next);
          setStep(next);
        }}
        done={() => {
          clearOnboardingStep();
          setStep(null);
        }}
      />
    </Suspense>
  );
}
