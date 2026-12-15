import { usePrivy } from "@privy-io/react-auth";
import { Logo } from "@web/components/layout/Logo";
import { errorMessage } from "@web/components/ui/form-errors";
import { ErrorState } from "@web/components/ui/States";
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
 *
 * If the profile can't load: a store this browser has seen set up opens the app as usual (its
 * pages show the error); otherwise this shows the error with Retry. It must not fall through to
 * the app there: the app's own profile query would refetch the failed one on mount, putting it
 * back to pending, and the gate would flip between the blank loader and the app forever.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const profile = useProfile();
  const [step, setStep] = useState<OnboardingStep | null>(() => readOnboardingStep());
  const [knownSetUp] = useState(readStoreSetUp);
  const named = profile.data ? profile.data.businessName !== null : null;
  useEffect(() => {
    if (named !== null) writeStoreSetUp(named);
  }, [named]);

  if (!profile.data && !knownSetUp && profile.isError) {
    return (
      <ProfileError message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
    );
  }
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

/** The profile failed on a first start: the error, Retry, and a way out. */
function ProfileError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { logout } = usePrivy();
  return (
    <div className="flex min-h-svh flex-col">
      <header className="px-page pt-4 md:px-8 md:pt-6">
        <div className="mx-auto flex w-full max-w-[36rem] items-center justify-between gap-6">
          <Logo />
          <button
            type="button"
            onClick={() => {
              clearOnboardingStep();
              void logout();
            }}
            className="relative -mr-2 min-h-tap rounded-control px-2 font-medium text-neutral-600 text-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="flex-1 px-page pt-6 pb-12 md:px-8 md:pt-10">
        <div className="mx-auto w-full max-w-[36rem]">
          <ErrorState message={message} onRetry={onRetry} />
        </div>
      </main>
    </div>
  );
}
