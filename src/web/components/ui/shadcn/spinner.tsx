import { SpinnerIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import type * as React from "react";

/**
 * Spinning MingCute loading_3 icon (components/ui/Spinner.tsx wraps this). 20 px by default; set
 * `size`. Announced as `aria-label` (default "Loading") with role="status", unless `aria-hidden`
 * marks it decorative next to visible text. Keeps spinning under reduced motion, just slower.
 */
function Spinner({
  className,
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel = "Loading",
  ...props
}: React.ComponentProps<typeof SpinnerIcon>) {
  const decorative = ariaHidden === true || ariaHidden === "true";
  return (
    <SpinnerIcon
      data-slot="spinner"
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "status", "aria-label": ariaLabel, "aria-hidden": false })}
      className={cn("animate-spin motion-reduce:animate-[spin_2s_linear_infinite]", className)}
      {...props}
    />
  );
}

export { Spinner };
