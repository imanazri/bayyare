import { CoinLogo } from "./CoinLogo";
import { COPY, type Coin, SETTLE_COINS, SWAP_COINS } from "./content";

// Supported coins, from the two registries (content.ts): what lands in the merchant's wallet, and
// what customers may pay with (swapped to USDC in their own transaction). No prices or charts.

export function LandingCoins() {
  return (
    <section
      id="coins"
      aria-labelledby="coins-title"
      className="border-white/10 border-t bg-[#021609] px-5 py-24 text-white lg:px-[8.3%] lg:py-32"
    >
      <h2
        id="coins-title"
        className="text-center font-semibold text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] text-brand-400 leading-[1] tracking-[-0.045em]"
      >
        {COPY.coinsTitle}
      </h2>
      <div className="mx-auto mt-16 grid max-w-6xl gap-14 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
        <CoinGroup title={COPY.settleTitle} note={COPY.settleNote} coins={SETTLE_COINS} />
        <CoinGroup title={COPY.swapTitle} note={COPY.swapNote} coins={SWAP_COINS} tag="→ USDC" />
      </div>
    </section>
  );
}

function CoinGroup({
  title,
  note,
  coins,
  tag,
}: {
  title: string;
  note: string;
  coins: readonly Coin[];
  tag?: string;
}) {
  return (
    <div>
      <h3 className="font-semibold text-2xl tracking-[-0.03em]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-white/65">{note}</p>
      <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-8">
        {coins.map((c) => (
          <li key={c.symbol} className="flex w-20 flex-col items-center gap-2 text-center">
            <CoinLogo coin={c} size={56} />
            <span className="font-semibold text-sm">{c.local ? "Local" : c.symbol}</span>
            <span className="-mt-2 text-white/55 text-xs">{c.local ? "Stablecoins" : c.name}</span>
            {tag && (
              <span className="rounded-pill bg-white/[0.08] px-2 py-0.5 text-[11px] text-white/80">
                {tag}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
