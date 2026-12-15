import { cn } from "@web/lib/utils";
import { type ReactNode, useId } from "react";

/**
 * The bare switch: a native button with role="switch", so Space/Enter toggle it and screen readers
 * announce on/off. A 44 px hit area with the 48 × 28 track on its right edge, so it sits flush
 * with fields above it. Only colour animates; the knob doesn't slide (shapes stay still). Give it
 * a name with `aria-label` or `aria-labelledby`.
 */
export function SwitchButton({
  checked,
  onChange,
  disabled,
  id,
  className,
  ...aria
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      {...aria}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative grid h-tap w-14 shrink-0 cursor-pointer items-center justify-items-end rounded-pill focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-7 w-12 items-center rounded-pill p-0.5 transition-colors duration-(--duration-snappy) motion-reduce:transition-none",
          checked ? "justify-end bg-brand-500" : "justify-start bg-neutral-300",
        )}
      >
        <span className="size-6 rounded-pill bg-white shadow-sm" />
      </span>
    </button>
  );
}

/** An on/off setting: a label (and optional description) with the switch on the right. */
export function Switch({
  checked,
  onChange,
  children,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The label. */
  children: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex min-h-tap items-center gap-4", className)}>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block font-semibold text-sm">{children}</span>
        {description && (
          <span id={`${id}-desc`} className="mt-0.5 block text-neutral-500 text-xs">
            {description}
          </span>
        )}
      </label>
      <SwitchButton
        id={id}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-describedby={description ? `${id}-desc` : undefined}
      />
    </div>
  );
}
