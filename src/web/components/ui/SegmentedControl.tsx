import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/shadcn/toggle-group";

/**
 * Mutually exclusive choice (shadcn ToggleGroup, single: a radio group with roving focus).
 * `md` fills its row with 44 px segments (view switches); `sm` is a compact inline control (32 px,
 * 6 px radius) for card headers, e.g. a time range, with the hit area kept at 44 px. The active
 * segment is the main menu tabs' lime fill with ink text. `onPage` is for a control sitting on the
 * page's grey wash rather than in a card: a white track, so it doesn't sink into the background.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = "md",
  onPage = false,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  size?: "md" | "sm";
  onPage?: boolean;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="segmented"
      size={size === "sm" ? "sm" : "default"}
      aria-label={label}
      value={value}
      className={onPage ? "bg-white ring-1 ring-neutral-200" : undefined}
      // Pressing the active segment again would clear a single toggle group; a segmented control
      // always has a value, so that's ignored.
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) onChange(option.value);
      }}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className={onPage ? "hover:bg-neutral-100" : undefined}
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
