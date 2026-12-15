// Where a merchant is in onboarding, kept for this tab so a reload resumes there.

export const ONBOARDING_STEPS = ["store", "wallet", "product"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

const KEY = "onboarding:step";

export function readOnboardingStep(): OnboardingStep | null {
  try {
    const v = sessionStorage.getItem(KEY);
    return (ONBOARDING_STEPS as readonly string[]).includes(v ?? "") ? (v as OnboardingStep) : null;
  } catch {
    return null;
  }
}

export function writeOnboardingStep(step: OnboardingStep) {
  try {
    sessionStorage.setItem(KEY, step);
  } catch {
    // Private mode: a reload starts again from the store step.
  }
}

export function clearOnboardingStep() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

// Whether this browser has seen a set-up store (a named profile). Lets a returning merchant's app
// open without waiting for the profile; the gate still switches to onboarding if the profile
// that arrives says otherwise (say, a different account on the same browser).
const SET_UP_KEY = "onboarding:store-set-up";

export function readStoreSetUp(): boolean {
  try {
    return localStorage.getItem(SET_UP_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeStoreSetUp(setUp: boolean) {
  try {
    if (setUp) localStorage.setItem(SET_UP_KEY, "1");
    else localStorage.removeItem(SET_UP_KEY);
  } catch {
    // Private mode: the next start waits for the profile, as before.
  }
}
