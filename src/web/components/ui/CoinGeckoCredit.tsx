import { cn } from "@web/lib/utils";

/**
 * "Powered by CoinGecko" with the gecko logo, next to any figure that comes from CoinGecko (its
 * attribution guide: https://brand.coingecko.com/resources/attribution-guide). Links to
 * coingecko.com in a new tab; the 44 px hit area comes from a pseudo-element, so it sits inline.
 * `tone="light"` is for dark backgrounds: a white wordmark and light text.
 */
export function CoinGeckoCredit({
  className,
  tone = "dark",
}: {
  className?: string;
  tone?: "dark" | "light";
}) {
  return (
    <a
      href="https://www.coingecko.com"
      target="_blank"
      rel="noreferrer"
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs transition-colors before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2",
        tone === "light"
          ? "text-white/65 hover:text-white focus-visible:outline-white"
          : "text-neutral-500 hover:text-neutral-700 focus-visible:outline-ink",
        className,
      )}
    >
      Powered by
      <img
        src={tone === "light" ? "/brand/coingecko-white.svg" : "/brand/coingecko.svg"}
        alt="CoinGecko"
        width={73}
        height={16}
        className="h-4 w-auto"
      />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
