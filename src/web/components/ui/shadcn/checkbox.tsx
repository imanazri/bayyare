import { CheckIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import type * as React from "react";

/**
 * Radix checkbox restyled to our kit (components/ui/Checkbox.tsx wraps it with a label): a 20 px
 * box, white with a neutral-400 edge, ink fill with a white tick when checked. The ::after strip
 * gives it a 44 px hit area on its own. Only colour transitions.
 */
function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative inline-flex size-5 shrink-0 items-center justify-center rounded-control-sm border border-neutral-400 bg-white text-white transition-colors after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger-500 data-checked:border-ink data-checked:bg-ink data-[state=indeterminate]:border-ink data-[state=indeterminate]:bg-ink",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current"
      >
        <CheckIcon size={14} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
