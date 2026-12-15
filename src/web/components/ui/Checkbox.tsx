import { cn } from "@web/lib/utils";
import { type ReactNode, useId } from "react";
import { Checkbox as CheckboxPrimitive } from "./shadcn/checkbox";

/**
 * Labelled checkbox on shadcn's Radix `checkbox` (a role="checkbox" button, so keyboard and screen
 * readers work; inside a form Radix adds a hidden native input for submission). The whole row is
 * its <label for>, so tapping the text toggles it too.
 */
export function Checkbox({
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
    <label
      htmlFor={id}
      className={cn(
        "group flex min-h-tap cursor-pointer items-start gap-3 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className,
      )}
    >
      {/* The row already dims when disabled, so the box doesn't dim twice. */}
      <CheckboxPrimitive
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(c) => onChange(c === true)}
        className="mt-0.5 disabled:opacity-100"
      />
      <span className="min-w-0">
        {children}
        {description && (
          <span className="mt-0.5 block text-neutral-500 text-xs">{description}</span>
        )}
      </span>
    </label>
  );
}
