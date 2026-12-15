import { cn } from "@web/lib/utils";

/**
 * "Powered by CoinGecko" with the gecko logo, next to any figure that comes from CoinGecko (its
 * attribution guide: https://brand.coingecko.com/resources/attribution-guide). Links to
 * coingecko.com in a new tab; the 44 px hit area comes from a pseudo-element, so it sits inline.
 */
export function CoinGeckoCredit({ className }: { className?: string }) {
  return (
    <a
      href="https://www.coingecko.com"
      target="_blank"
      rel="noreferrer"
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-neutral-500 text-xs transition-colors before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
        className,
      )}
    >
      Powered by
      <img
        src="/brand/coingecko.svg"
        alt="CoinGecko"
        width={73}
        height={16}
        className="h-4 w-auto"
      />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
