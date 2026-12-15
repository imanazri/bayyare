import { cn } from "@web/lib/utils";
import type * as React from "react";

/** Same look as Input; grows with its content from three lines. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-22 w-full rounded-control border border-input bg-white px-3 py-2 text-base text-ink transition-colors placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 aria-invalid:border-danger-500",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
