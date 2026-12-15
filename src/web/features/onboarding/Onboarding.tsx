import { usePrivy } from "@privy-io/react-auth";
import type { ProfileDto } from "@shared/schemas/profile";
import { Logo } from "@web/components/layout/Logo";
import { Button } from "@web/components/ui/Button";
import { ArrowLeftIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { ProductStep } from "./ProductStep";
import { PreviewEmbedded } from "./StorePreview";
import { StoreStep } from "./StoreStep";
import { clearOnboardingStep, type OnboardingStep } from "./step";
import { WalletStep } from "./WalletStep";

const STEPS = ["Sign in", "Store", "Product", "Wallet"] as const;

/**
 * The layout grid. Header and steps share one frame, so the logo and "Sign out" line up with the
 * content's outer edges: the 36rem form panel, a 3rem gap and the preview column.
 */
const FRAME = "mx-auto w-full max-w-[61rem]";

/**
 * The first-run flow, full screen without the app's rail: a header (logo, "Sign out"), then the
 * current step. Each step's panel starts with the four steps (Privy sign-in is done), and the
 * preview beside it builds up the store: its name and icon, then its products, then how
 * customers pay. Ends on the till.
 */
export function Onboarding({
  profile,
  step,
  go,
  done,
}: {
  profile: ProfileDto;
  step: OnboardingStep;
  go: (step: OnboardingStep) => void;
  done: () => void;
}) {
  const navigate = useNavigate();
  const { logout } = usePrivy();
  const finish = () => {
    done();
    navigate("/sell");
  };

  return (
    <div className="flex min-h-svh flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-78 bg-linear-to-b from-page-wash to-white mix-blend-multiply"
      />
      <header className="px-page pt-4 md:px-8 md:pt-6">
        <div className={cn(FRAME, "flex items-center justify-between gap-6")}>
          <Logo />
          <button
            type="button"
            onClick={() => {
              clearOnboardingStep();
              void logout();
            }}
            // -mr-2 puts the text, not the padding, on the frame's right edge.
            className="relative -mr-2 min-h-tap rounded-control px-2 font-medium text-neutral-600 text-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="flex-1 px-page pt-6 pb-12 md:px-8 md:pt-10 md:pb-16">
        <div className={FRAME}>
          {step === "store" && <StoreStep profile={profile} go={go} />}
          {step === "product" && <ProductStep profile={profile} go={go} />}
          {step === "wallet" && <WalletStep profile={profile} go={go} finish={finish} />}
        </div>
      </main>
    </div>
  );
}

/**
 * Four bars with labels. Done steps and the current one are ink; a light band sweeps left to right
 * over the current one on a loop (colour only: the bar doesn't move); the rest stay grey.
 */
function Stepper({ current }: { current: number }) {
  return (
    <ol className="flex w-full gap-2" aria-label="Setup steps">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={i === current ? "step" : undefined}
          className="flex min-w-0 flex-1 flex-col gap-1.5"
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1 overflow-hidden rounded-pill",
              i <= current ? "bg-ink" : "bg-neutral-300",
            )}
          >
            {i === current && (
              // Solid black, with a light band sweeping over it (background-image over the colour).
              <span className="block h-full bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.55),transparent)] bg-[length:40%_100%] bg-ink bg-no-repeat motion-safe:animate-step-shimmer motion-reduce:bg-none" />
            )}
          </span>
          <span
            className={cn(
              "truncate text-xs",
              i === current ? "font-semibold text-ink" : "text-neutral-500",
            )}
          >
            <span className="sr-only">{i < current ? "Done: " : ""}</span>
            {label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * "Back" with a left arrow, on the left of a step's actions. On phones only the arrow shows (the
 * word stays for screen readers), so three actions fit on one row.
 */
export function BackButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      disabled={disabled}
      className="mr-auto min-h-12 max-sm:min-w-12 max-sm:px-0"
    >
      <ArrowLeftIcon size={18} />
      <span className="max-sm:sr-only">Back</span>
    </Button>
  );
}

/**
 * One step: the form panel (stepper, title, intro, fields, actions) and the preview column beside
 * it. On wide screens the preview's first line sits on the panel's first content
 * line (the stepper); narrower, the column is hidden and the panel shows the store's header
 * under the stepper instead.
 * Vertical rhythm: 8 inside the heading, 32 between stepper, heading, fields and actions. The
 * panel has no outline, only its lift.
 */
export function StepLayout({
  number,
  title,
  intro,
  children,
  actions,
  preview,
  previewLabel,
}: {
  number: number;
  title: string;
  intro: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  preview: ReactNode;
  /** Names the preview for screen readers. */
  previewLabel: string;
}) {
  return (
    <div className="mx-auto grid w-full max-w-[36rem] items-start gap-8 lg:max-w-none lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:gap-12">
      <section
        aria-labelledby="onboarding-title"
        className="flex min-w-0 flex-col gap-8 rounded-card bg-white p-6 shadow-card md:p-8"
      >
        <Stepper current={number - 1} />
        {/* Phones and portrait tablets: the store's header stands in for the preview column. */}
        <section
          aria-label={previewLabel}
          className="border-neutral-200 border-b-[0.5px] pb-6 lg:hidden"
        >
          <PreviewEmbedded.Provider value={true}>{preview}</PreviewEmbedded.Provider>
        </section>
        <div className="flex flex-col gap-2">
          <h1 id="onboarding-title" className="font-semibold text-3xl tracking-tight">
            {title}
          </h1>
          <p className="text-neutral-600">{intro}</p>
        </div>
        {children}
        <div className="flex flex-wrap items-center justify-end gap-3">{actions}</div>
      </section>
      <aside
        aria-label={previewLabel}
        className="hidden min-w-0 lg:sticky lg:top-6 lg:block lg:pt-8"
      >
        {preview}
      </aside>
    </div>
  );
}
