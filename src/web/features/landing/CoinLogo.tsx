import { Coin2Icon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import type { Coin } from "./content";

/**
 * A coin's logo, round. The local-stablecoin group has no single logo, so it gets the coin
 * icon on lime. Decorative: the symbol or name is always shown beside it.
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
        style={{ width: size, height: size }}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-400 text-ink",
          className,
        )}
      >
        {/* Shifted half a unit: the glyph sits low on its 24 grid. */}
        <Coin2Icon size={Math.round(size * 0.55)} viewBox="0 0.5 24 24" />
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
