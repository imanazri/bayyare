import { STORE_ICONS, storeIconLabel } from "@shared/store-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@web/components/ui/shadcn/popover";
import { useLoopsArt } from "@web/components/ui/UserAvatar";
import { useMe } from "@web/features/home/useMe";
import { cn } from "@web/lib/utils";
import { useState } from "react";

/** A Loops pattern filling its box (the box sets the size and corners), or grey while it's unknown. */
function LoopsFill({ seed, animate = true }: { seed: string | null; animate?: boolean }) {
  const art = useLoopsArt(seed, { animate });
  return art ? (
    <img src={art.src} alt="" aria-hidden="true" className="size-full" />
  ) : (
    <span aria-hidden="true" className="block size-full bg-neutral-100" />
  );
}

/**
 * The store's square picture: the Loops pattern it picked, or the account's own pattern (the
 * sidebar avatar's) when it hasn't picked one.
 */
export function StoreIconTile({ icon, className }: { icon: string | null; className?: string }) {
  const me = useMe();
  return (
    <span
      aria-hidden="true"
      className={cn("block aspect-square shrink-0 overflow-hidden rounded-card", className)}
    >
      <LoopsFill seed={icon ?? me.data?.privyUserId ?? null} />
    </span>
  );
}

/**
 * A square button showing the store's pattern; it opens a grid of Loops patterns to pick from,
 * and "Use default" goes back to the account's own. Fills its container's width; the container
 * sets the size.
 */
export function StoreIconPicker({
  value,
  onChange,
  className,
}: {
  value: string | null;
  onChange: (icon: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const label = storeIconLabel(value);
  const pick = (icon: string | null) => {
    onChange(icon);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Store icon: ${label ?? "Default"}. Change`}
          className={cn(
            "aspect-square w-full cursor-pointer overflow-hidden rounded-card transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
            className,
          )}
        >
          <StoreIconTile icon={value} className="size-full rounded-none" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <p className="mb-2 font-semibold text-sm">Store icon</p>
        <div className="grid grid-cols-4 gap-2">
          {STORE_ICONS.map((i) => (
            <button
              key={i.value}
              type="button"
              aria-label={i.label}
              aria-pressed={i.value === value}
              onClick={() => pick(i.value)}
              className={cn(
                "size-12 cursor-pointer overflow-hidden rounded-control transition-opacity focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
                i.value === value ? "outline-2 outline-ink outline-offset-2" : "hover:opacity-85",
              )}
            >
              {/* Still in the grid: twelve moving patterns at once is too busy. */}
              <LoopsFill seed={i.value} animate={false} />
            </button>
          ))}
        </div>
        {value && (
          <button
            type="button"
            onClick={() => pick(null)}
            className="mt-2 min-h-tap w-full cursor-pointer rounded-control font-medium text-neutral-600 text-sm hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            Use default
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
