import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@web/components/ui/shadcn/command";
import { Popover, PopoverContent, PopoverTrigger } from "@web/components/ui/shadcn/popover";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { controlClass, describedBy, type FieldCommon, FieldShell } from "./Field";
import { ChevronDownIcon } from "./icons";
import { Spinner } from "./Spinner";
import { toolButtonClass } from "./TableCard";

export type PickerOption = {
  value: string;
  label: string;
  /** Secondary text (e.g. currency name). Also searched. */
  description?: string;
  /** Extra search terms that aren't shown. */
  keywords?: string;
  /** Leading visual: flag, currency or token icon (20px). */
  icon?: ReactNode;
};

/**
 * Compact "chip" trigger: a 24 px dark chip inside a white pill, so it reads as a control at a
 * glance (white code and chevron on brand-950); 44 px hit area.
 */
const chipTriggerClass =
  "relative inline-flex h-6 items-center gap-0.5 rounded-pill bg-brand-950 pr-1.5 pl-2 font-semibold text-white text-xs transition-colors hover:bg-brand-900 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-[''] aria-expanded:bg-brand-900";

/**
 * Compact "prominent" trigger: 32 px (the height of a small segmented control, so it sits beside
 * one), white fill, darker border, ink text, 16 px icon; 44 px hit area.
 */
const prominentTriggerClass =
  "relative inline-flex h-8 items-center gap-1 rounded-control-sm border border-neutral-300 bg-white pr-1.5 pl-2 font-semibold text-ink text-xs shadow-xs transition-colors hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] aria-expanded:bg-neutral-50";

/** cmdk trims item values and falls back to the text for an empty one, so prefix every value. */
const itemKey = (value: string) => `option:${value}`;

/** Centre the chosen option in the list on open, without scrolling anything else. */
function revealSelected(list: HTMLElement | null) {
  const item = list?.querySelector<HTMLElement>('[data-checked="true"]');
  if (!list || !item) return;
  const offset = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
  list.scrollTop += offset - (list.clientHeight - item.offsetHeight) / 2;
}

/**
 * Replacement for the native <select>: a field-styled trigger opening an anchored popover with an
 * optional search box and a keyboard-navigable list (shadcn's combobox: Popover + Command).
 * Arrows / Home / End move, Enter picks, Esc closes and returns focus to the trigger.
 */
export function Picker({
  label,
  value,
  onChange,
  options,
  placeholder = "Choose…",
  error,
  hint,
  className,
  disabled,
  loading,
  searchable = options.length > 8,
  searchPlaceholder = "Search",
  emptyMessage = "No matches",
  compact = false,
  panelAlign = "end",
}: FieldCommon & {
  value: string;
  onChange: (value: string) => void;
  options: readonly PickerOption[];
  placeholder?: string;
  disabled?: boolean | undefined;
  /** Shows a spinner in the trigger and disables it. */
  loading?: boolean | undefined;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  /**
   * A small button (label for screen readers only) opening a right-aligned panel: `true` is the
   * table toolbar style; `"prominent"` is a filled, larger trigger for a picker that sits beside
   * a headline value and needs to stand out as a control; `"chip"` is a small dark chip (code and
   * chevron, no icon) that sits inside a white pill, such as the balance card's USDC rate.
   */
  compact?: boolean | "prominent" | "chip";
  /**
   * Compact only: which trigger edge the panel lines up with. `"end"` (default) suits a picker at
   * the right of its row; `"start"` suits one at the left, so the panel doesn't run off-screen.
   */
  panelAlign?: "start" | "end";
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.description ?? ""} ${o.keywords ?? ""} ${o.value}`.toLowerCase().includes(q),
    );
  }, [options, query]);

  // Fresh state on every open: the search clears and the list starts on the chosen option.
  function onOpenChange(next: boolean) {
    if (next) setQuery("");
    setOpen(next);
  }

  function choose(option: PickerOption) {
    onChange(option.value);
    setOpen(false); // the popover hands focus back to the trigger
  }

  return (
    <FieldShell
      id={id}
      label={label}
      error={error}
      hint={hint}
      className={className}
      labelHidden={Boolean(compact)}
    >
      <Popover open={open} onOpenChange={onOpenChange}>
        {/* A block wrapper, so a compact trigger keeps its own width inside the stretched field. */}
        <div>
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              disabled={disabled || loading}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(id, error, hint)}
              onKeyDown={(e) => {
                if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                  e.preventDefault();
                  onOpenChange(true);
                }
              }}
              className={
                compact === "chip"
                  ? `${chipTriggerClass} disabled:opacity-60`
                  : compact === "prominent"
                    ? `${prominentTriggerClass} disabled:opacity-60`
                    : compact
                      ? `${toolButtonClass} disabled:opacity-60`
                      : controlClass(
                          error,
                          "@container flex items-center justify-between gap-2 text-left",
                        )
              }
            >
              {compact ? (
                // Compact: the same width while loading and once loaded (the value's code stands in
                // for its label, a grey disc for its icon), so nothing next to it moves. Options
                // without icons get no icon slot at all.
                <>
                  {compact !== "chip" && (!selected || selected.icon) && (
                    // The prominent trigger is 32 px tall, so its icon steps down to 16 px.
                    <span className={`flex shrink-0 ${compact === "prominent" ? "*:size-4!" : ""}`}>
                      {selected?.icon ?? (
                        <span
                          aria-hidden="true"
                          className="size-5 shrink-0 rounded-full bg-neutral-100"
                        />
                      )}
                    </span>
                  )}
                  <span className="truncate">{selected?.label ?? value.toUpperCase()}</span>
                  <ChevronDownIcon
                    size={compact === "chip" || compact === "prominent" ? 14 : 16}
                    className={`shrink-0 transition-transform ${
                      compact === "chip" ? "text-white" : "text-neutral-500"
                    } ${open ? "rotate-180" : ""}`}
                  />
                </>
              ) : (
                <>
                  <span className="flex min-w-0 items-center gap-2">
                    {!loading && selected?.icon}
                    <span
                      className={`min-w-0 truncate ${selected && !loading ? "" : "text-neutral-500"}`}
                    >
                      {loading ? (
                        "Loading…"
                      ) : selected ? (
                        <>
                          {selected.label}
                          {selected.description && (
                            <span className="hidden text-neutral-500 @[15rem]:inline">
                              {" "}
                              · {selected.description}
                            </span>
                          )}
                        </>
                      ) : (
                        placeholder
                      )}
                    </span>
                  </span>
                  {loading ? (
                    <Spinner size={18} className="text-neutral-500" />
                  ) : (
                    <ChevronDownIcon
                      className={`shrink-0 text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  )}
                </>
              )}
            </button>
          </PopoverTrigger>
        </div>

        <PopoverContent
          // Compact pickers open a 16rem panel from the chosen edge; a full field's panel matches
          // the trigger's width. Radix flips it above and shifts it to stay 16 px inside the screen.
          align={compact ? panelAlign : "start"}
          sideOffset={6}
          collisionPadding={16}
          className={`gap-0 p-1.5 ${compact ? "w-64" : "w-(--radix-popover-trigger-width)"}`}
          onOpenAutoFocus={(e) => {
            // Focus the search box, or the list itself when there's none, so the keys work at once.
            e.preventDefault();
            (searchable ? searchRef : listRef).current?.focus({ preventScroll: true });
            revealSelected(listRef.current);
          }}
        >
          <Command shouldFilter={false} defaultValue={itemKey(value)} label={`Search ${label}`}>
            {searchable && (
              <CommandInput
                ref={searchRef}
                value={query}
                onValueChange={(q) => {
                  setQuery(q);
                  // A new search starts at the top (cmdk highlights the first match).
                  if (listRef.current) listRef.current.scrollTop = 0;
                }}
                placeholder={searchPlaceholder}
              />
            )}
            <CommandList ref={listRef} label={label}>
              <CommandEmpty role="status">{emptyMessage}</CommandEmpty>
              {filtered.map((o) => {
                const isSelected = o.value === value;
                return (
                  <CommandItem
                    key={o.value}
                    value={itemKey(o.value)}
                    data-checked={isSelected}
                    onSelect={() => choose(o)}
                  >
                    {o.icon}
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate ${isSelected ? "font-semibold" : ""}`}>
                        {o.label}
                      </span>
                      {o.description && (
                        <span className="block truncate text-neutral-500 text-xs">
                          {o.description}
                        </span>
                      )}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </FieldShell>
  );
}
