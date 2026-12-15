import { cn } from "@web/lib/utils";
import type { Coin } from "./content";

/**
 * A coin's logo, round. The local-stablecoin group has no single logo, so it gets the generic
 * currency sign (¤) on lime. Decorative: the symbol or name is always shown beside it.
 */
export function CoinLogo({
  coin,
  size,
  className,
}: {
  coin: Coin;
  size: number;
  className?: string;
}) {
  if (!coin.logo) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize: size * 0.62 }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-400 font-semibold text-ink leading-none",
          className,
        )}
      >
        ¤
      </span>
    );
  }
  return (
    <img
      src={coin.logo}
      alt=""
      width={size}
      height={size}
      decoding="async"
      className={cn("shrink-0 rounded-full", className)}
    />
  );
}
