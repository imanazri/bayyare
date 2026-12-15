import { cn } from "@web/lib/utils";
import { CoinLogo } from "./CoinLogo";
import { COPY, type Coin, SETTLE_COINS, SWAP_COINS } from "./content";

// Supported coins, the first, full-width card of the features grid (user request): what lands in the
// merchant's wallet, and what customers may pay with (swapped to USDC in their own transaction),
// from the two registries (content.ts). No prices or charts. Same light card as the features.

export function LandingCoins() {
  return (
    <article
      id="coins"
      aria-labelledby="coins-title"
      className="feature scroll-mt-6 rounded-3xl bg-[linear-gradient(to_bottom,#ececea,#fff_3.5rem)] p-6 text-ink md:col-span-2 sm:bg-[linear-gradient(to_bottom,#ececea,#fff_4rem)] sm:p-8"
    >
      <h3 id="coins-title" className="font-semibold text-2xl tracking-[-0.03em]">
        {COPY.coinsTitle}
      </h3>
      <p className="mt-1 max-w-xl text-neutral-600 text-sm">{COPY.coinsBody}</p>
      {/* A faint hairline between the groups: vertical side by side, horizontal when stacked. */}
      <div className="mt-10 grid divide-y divide-neutral-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <CoinGroup
          title={COPY.settleTitle}
          note={COPY.settleNote}
          coins={SETTLE_COINS}
          className="pb-10 lg:pr-8 lg:pb-0"
        />
        <CoinGroup
          title={COPY.swapTitle}
          note={COPY.swapNote}
          coins={SWAP_COINS}
          className="pt-10 lg:pt-0 lg:pl-8"
        />
      </div>
    </article>
  );
}

function CoinGroup({
  title,
  note,
  coins,
  className,
}: {
  title: string;
  note: string;
  coins: readonly Coin[];
  className?: string;
}) {
  return (
    // Side by side, the groups share the parent's rows (subgrid) so both coin rows start level
    // even when one note wraps to two lines.
    <div className={cn("lg:row-span-3 lg:grid lg:grid-rows-subgrid", className)}>
      <h4 className="font-semibold text-xl tracking-[-0.03em]">{title}</h4>
      <p className="mt-1 max-w-md text-neutral-600 text-sm">{note}</p>
      <ul className="mt-8 flex flex-wrap gap-x-3 gap-y-8 sm:gap-x-6 lg:gap-x-2 xl:gap-x-3">
        {coins.map((c) => (
          <li
            key={c.symbol}
            className="flex w-20 flex-col items-center gap-2 text-center lg:w-16 xl:w-20"
          >
            <CoinLogo coin={c} size={56} />
            <span className="font-semibold text-sm leading-tight">
              {c.local ? "Local Stablecoins" : c.symbol}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
