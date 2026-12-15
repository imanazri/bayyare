import { cn } from "@web/lib/utils";
import { Label as LabelPrimitive } from "radix-ui";
import type * as React from "react";

/** Form label: 13 px (`text-label`), neutral-700, regular weight. */
function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-label text-neutral-700 select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Label };
