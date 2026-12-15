import { Logo } from "@web/components/layout/Logo";
import { CoinGeckoCredit } from "@web/components/ui/CoinGeckoCredit";
import { COPY } from "./content";
import { StartButton } from "./StartButton";
import { useStart } from "./useStart";

export function LandingFooter() {
  const { start, signIn } = useStart();
  return (
    <footer className="bg-white px-5 pt-24 pb-8 lg:px-[8.3%]">
      <div className="flex flex-col items-center text-center">
        <p className="font-semibold text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] tracking-[-0.045em]">
          Sell Anywhere with Bayyare POS
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <StartButton onClick={() => start("/sell")} />
          <button
            type="button"
            onClick={signIn}
            className="inline-flex min-h-12 items-center rounded-pill border border-neutral-300 px-6 font-medium hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink"
          >
            {COPY.signIn}
          </button>
        </div>
      </div>
      <div className="mx-auto mt-24 flex max-w-6xl flex-col gap-6 border-neutral-200 border-t pt-6 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-sm text-neutral-600 text-xs">
            {COPY.devnet} {COPY.indicative}
          </p>
        </div>
        <nav aria-label="Footer" className="flex gap-6">
          <a href="#features" className="hover:underline">
            Features
          </a>
          <a href="#coins" className="hover:underline">
            Coins
          </a>
        </nav>
        <div className="flex flex-col gap-2 text-xs sm:items-end">
          <CoinGeckoCredit />
          <span>Sign-in by Privy</span>
          <span className="text-neutral-500">© 2026 Bayyare</span>
        </div>
      </div>
    </footer>
  );
}
