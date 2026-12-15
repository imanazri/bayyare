import { SWAP_TOKENS, type SwapToken } from "@shared/swap-tokens";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { ChevronDownIcon } from "@web/components/ui/icons";
import { SwitchButton } from "@web/components/ui/Switch";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@web/components/ui/shadcn/collapsible";
import { swapTokenIcon } from "@web/features/commerce/format";
import { useId, useState } from "react";

/**
 * "Other Solana coins": an accordion row with its own switch. The row (stacked token marks, title,
 * chevron) opens the list of coins; the switch turns them on or off for customers. Either way the
 * merchant receives USDC. Built to sit as the last row of a hairline list of pay options.
 */
export function OtherCoins({
  tokens,
  checked,
  onChange,
  disabled,
}: {
  tokens: readonly SwapToken[];
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const marks = tokens.slice(0, 2);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex min-h-14 items-center gap-3">
        <CollapsibleTrigger className="flex min-h-tap min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-control text-left focus-visible:outline-2 focus-visible:outline-ink">
          {/* Two overlapping 20 px marks fill the same 32 px column as the coin icons above. */}
          <span aria-hidden="true" className="flex w-8 shrink-0 -space-x-2">
            {marks.map((t) => (
              <span key={t} className="rounded-pill ring-2 ring-white">
                <TokenIcon symbol={swapTokenIcon(t)} size={20} />
              </span>
            ))}
          </span>
          <span className="flex min-w-0 flex-col">
            <span id={titleId} className="flex items-center gap-1 font-semibold text-sm">
              Other Solana coins
              <ChevronDownIcon
                size={16}
                className="shrink-0 text-neutral-500 transition-transform motion-reduce:transition-none [[data-state=open]_&]:rotate-180"
              />
            </span>
            <span className="text-neutral-500 text-xs">
              {tokens.length} coins · you receive USDC
            </span>
          </span>
        </CollapsibleTrigger>
        <SwitchButton
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          aria-labelledby={titleId}
        />
      </div>
      <CollapsibleContent>
        <ul className="flex flex-col divide-y-[0.5px] divide-neutral-200 pb-2">
          {tokens.map((t) => (
            <li key={t} className="flex min-h-11 items-center gap-3">
              <TokenIcon symbol={swapTokenIcon(t)} size={24} />
              <span className="font-medium text-sm">{t}</span>
              <span className="truncate text-neutral-500 text-xs">{SWAP_TOKENS[t].name}</span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
