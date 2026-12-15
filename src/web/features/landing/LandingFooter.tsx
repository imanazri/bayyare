import { Logo } from "@web/components/layout/Logo";
import { CoinGeckoCredit } from "@web/components/ui/CoinGeckoCredit";
import tape from "./assets/tape.webp";
import { COPY } from "./content";
import { StartButton } from "./StartButton";
import { useStart } from "./useStart";

export function LandingFooter() {
  const { start, signIn } = useStart();
  return (
    // Continues the features band's green and darkens to near-black, under the same grain.
    <footer className="grain-dark bg-[#000502] px-5 pt-24 pb-8 text-white [--grain-under:linear-gradient(to_bottom,#021609,#000502)] lg:px-[8.3%]">
      <div className="flex flex-col items-center text-center">
        <p className="font-semibold text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] tracking-[-0.045em]">
          Sell Anywhere with{" "}
          <span className="relative inline-block">
            {/* The hero's strip of clear tape, tinted dark lime. Static. */}
            <img
              src={tape}
              alt=""
              decoding="async"
              className="pointer-events-none absolute top-1/2 left-1/2 block h-[118%] w-[108%] max-w-none -translate-x-1/2 -translate-y-1/2 rotate-[-2deg] object-fill [filter:sepia(1)_hue-rotate(35deg)_saturate(3)_brightness(0.55)]"
            />
            <span className="relative">Bayyare POS</span>
          </span>
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <StartButton tone="lime" onClick={() => start("/sell")} />
          <button
            type="button"
            onClick={signIn}
            className="inline-flex min-h-12 items-center rounded-pill border border-white/30 px-6 font-medium transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {COPY.signIn}
          </button>
        </div>
      </div>
      <div className="mx-auto mt-24 flex max-w-6xl flex-col gap-6 border-white/15 border-t pt-6 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <Logo size="sm" className="text-white" />
          <span className="text-white/65 text-xs">
            Made by{" "}
            <a
              href="https://x.com/ImnNazri"
              target="_blank"
              rel="noreferrer"
              className="relative text-brand-400 underline-offset-2 transition-colors before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] hover:text-brand-300 hover:underline focus-visible:outline-2 focus-visible:outline-brand-400 focus-visible:outline-offset-2"
            >
              Iman Nazri<span className="sr-only"> on X (opens in a new tab)</span>
            </a>
          </span>
        </div>
        <div className="flex flex-col gap-2 text-xs sm:items-end">
          <span className="flex items-center gap-1.5 text-white/65">
            <CoinGeckoCredit tone="light" />
            &amp;
            <a
              href="https://solana.com"
              target="_blank"
              rel="noreferrer"
              className="relative inline-flex items-center gap-1 whitespace-nowrap font-medium text-white transition-colors before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] hover:text-white/80 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
            >
              <img src="/tokens/solana.svg" alt="" width={16} height={16} className="size-4" />
              Solana<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </span>
          <span className="text-white/50">© 2026 Bayyare</span>
        </div>
      </div>
    </footer>
  );
}
