import type { PayAsset } from "@shared/domain";
import { SWAP_TOKENS, type SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { TokenIcon, type TokenSymbol } from "@web/components/ui/AssetIcon";
import { swapTokenIcon, tokenIcon } from "@web/features/commerce/format";
import { cn } from "@web/lib/utils";
import { useId } from "react";

/** How the customer pays: an asset directly, or a swap token that the payment swaps into USDC. */
export type PayChoiceValue = { asset: PayAsset; payToken: SwapToken | null };

type Option = {
  key: string;
  choice: PayChoiceValue;
  symbol: string;
  name: string;
  icon: TokenSymbol;
};

/**
 * Which token the customer pays with, each its own small card (logo over ticker), one picked:
 * USDC, SOL and MYRC paid straight to the shop, then the curated swap tokens (JUP, PUMP, BONK,
 * WIF, ZEC) that the customer's own wallet swaps into the exact USDC amount (docs/decisions.md,
 * 2026-12-15). Swap tokens show only when the shop takes USDC. The picked card gets an ink ring,
 * not lime: lime is for the primary action.
 */
export function PayChoice({
  payAssets,
  swapTokens,
  value,
  onChange,
  disabled = false,
}: {
  payAssets: readonly PayAsset[];
  /** Swap tokens this shop accepts (MeResponse.swapTokens). */
  swapTokens: readonly SwapToken[];
  value: PayChoiceValue | null;
  onChange: (choice: PayChoiceValue) => void;
  disabled?: boolean;
}) {
  const name = useId();
  const options: Option[] = [
    ...payAssets.map((a) => ({
      key: a,
      choice: { asset: a, payToken: null },
      symbol: PAY_TOKENS[a].symbol,
      name: PAY_TOKENS[a].name,
      icon: tokenIcon(a),
    })),
    ...(payAssets.includes("USDC")
      ? swapTokens.map((t) => ({
          key: t,
          choice: { asset: "USDC" as const, payToken: t },
          symbol: SWAP_TOKENS[t].symbol,
          name: SWAP_TOKENS[t].name,
          icon: swapTokenIcon(t),
        }))
      : []),
  ];
  const picked = value ? (value.payToken ?? value.asset) : null;
  const swapPicked = value?.payToken ? SWAP_TOKENS[value.payToken].symbol : null;

  return (
    <div className="flex flex-col gap-2">
      <fieldset disabled={disabled} className="grid grid-cols-4 gap-2 disabled:opacity-60">
        <legend className="sr-only">Token</legend>
        {options.map((o) => (
          <label
            key={o.key}
            title={o.name}
            className={cn(
              "flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-control bg-white px-1 py-2 font-medium text-xs shadow-segment transition-[color,background-color,box-shadow] duration-(--duration-snappy) has-focus-visible:outline-2 has-focus-visible:outline-ink has-focus-visible:outline-offset-2 has-disabled:cursor-default",
              o.key === picked
                ? "text-ink ring-2 ring-ink"
                : "text-neutral-700 ring-1 ring-neutral-200 hover:bg-neutral-50 hover:text-ink",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={o.key}
              checked={o.key === picked}
              onChange={() => onChange(o.choice)}
            />
            <TokenIcon symbol={o.icon} size={24} />
            {o.symbol}
          </label>
        ))}
      </fieldset>
      {swapPicked && (
        <p className="text-neutral-500 text-xs">
          You receive USDC. Their wallet swaps the {swapPicked} as they pay.
        </p>
      )}
    </div>
  );
}
