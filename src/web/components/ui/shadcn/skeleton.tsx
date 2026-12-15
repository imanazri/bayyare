import { cn } from "@web/lib/utils";
import type * as React from "react";

/**
 * Placeholder block: a neutral pill that pulses its opacity (no movement), static under reduced
 * motion. Set width and height with classes. LoadingState (States.tsx) uses skullet's shimmering
 * SkeletonBox instead; use this for one-off placeholders inside a component.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("rounded-pill bg-neutral-100 motion-safe:animate-pulse", className)}
      {...props}
    />
  );
}

export { Skeleton };
