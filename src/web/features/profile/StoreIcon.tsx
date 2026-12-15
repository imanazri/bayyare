import { STORE_ICONS, storeIconLabel } from "@shared/store-icons";
import { ImageIcon } from "@web/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@web/components/ui/shadcn/popover";
import { cn } from "@web/lib/utils";
import { useState } from "react";

/** The store's square picture: its emoji on grey, or its first letter when it has none. */
export function StoreIconTile({
  icon,
  name,
  className,
  emojiClassName = "text-3xl",
}: {
  icon: string | null;
  name: string;
  className?: string;
  emojiClassName?: string;
}) {
  const letter = name.trim().charAt(0).toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid aspect-square shrink-0 select-none place-items-center rounded-card bg-neutral-100 font-semibold text-neutral-500 leading-none",
        className,
      )}
    >
      <span className={emojiClassName}>{icon ?? letter}</span>
    </span>
  );
}

/**
 * A square button that opens a grid of emoji for the store's picture (photo upload comes later).
 * Fills its container's width; the container sets the size.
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
          aria-label={label ? `Store icon: ${label}. Change` : "Choose a store icon"}
          className={cn(
            "grid aspect-square w-full cursor-pointer place-items-center rounded-card transition-colors focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
            value
              ? "bg-neutral-100 hover:bg-neutral-200"
              : "border border-neutral-300 border-dashed text-neutral-500 hover:bg-neutral-50",
            className,
          )}
        >
          {value ? (
            <span aria-hidden="true" className="text-5xl leading-none">
              {value}
            </span>
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs">
              <ImageIcon size={20} />
              Add icon
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <p className="mb-2 font-semibold text-sm">Store icon</p>
        <div className="grid grid-cols-4 gap-1">
          {STORE_ICONS.map((i) => (
            <button
              key={i.emoji}
              type="button"
              aria-label={i.label}
              aria-pressed={i.emoji === value}
              onClick={() => pick(i.emoji)}
              className={cn(
                "grid size-12 cursor-pointer place-items-center rounded-control text-2xl transition-colors focus-visible:outline-2 focus-visible:outline-ink",
                i.emoji === value ? "bg-neutral-200" : "hover:bg-neutral-100",
              )}
            >
              <span aria-hidden="true">{i.emoji}</span>
            </button>
          ))}
        </div>
        {value && (
          <button
            type="button"
            onClick={() => pick(null)}
            className="mt-2 min-h-tap w-full cursor-pointer rounded-control font-medium text-neutral-600 text-sm hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
          >
            Remove icon
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
