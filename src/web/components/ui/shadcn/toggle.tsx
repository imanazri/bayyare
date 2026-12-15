"use client";

import { cn } from "@web/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { Toggle as TogglePrimitive } from "radix-ui";
import type * as React from "react";

/**
 * On is the brand fill (lime with ink text), as on the main menu tabs. Off stays high contrast.
 * `segmented` is one segment of SegmentedControl: it sits on the toggle group's neutral-100 track.
 * Every size keeps a 44 px hit area with a ::before strip. Colour transitions only.
 */
const toggleVariants = cva(
  "group/toggle relative inline-flex items-center justify-center gap-1 font-medium whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:content-[''] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-brand-400 data-[state=on]:text-ink [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent text-neutral-700 hover:bg-neutral-100 hover:text-ink",
        outline:
          "border border-neutral-200 bg-white text-ink hover:bg-neutral-50 data-[state=on]:border-brand-500",
        segmented:
          "text-neutral-700 hover:bg-neutral-200/70 hover:text-ink data-[state=on]:shadow-segment data-[state=on]:ring-1 data-[state=on]:ring-brand-500/30 data-[state=on]:hover:bg-brand-400",
      },
      size: {
        default: "text-sm",
        sm: "text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: "text-sm",
      },
    },
    // Heights and radii per variant × size: `cn` can't merge our custom tokens (rounded-control,
    // h-control…), so no class here is ever overridden by another of the same property.
    compoundVariants: [
      {
        variant: ["default", "outline"],
        size: "default",
        class: "h-control min-w-control rounded-control px-3 before:-inset-y-0.5",
      },
      {
        variant: ["default", "outline"],
        size: "sm",
        class: "h-8 min-w-8 rounded-control-sm px-2.5 before:-inset-y-1.5",
      },
      {
        variant: ["default", "outline"],
        size: "lg",
        class: "h-tap min-w-tap rounded-control px-3.5",
      },
      // Segments sit inset in the toggle group's track (4 px padding, 2 px at sm), so they step
      // down a radius and fill the track's height.
      { variant: "segmented", size: ["default", "lg"], class: "min-h-11 rounded-lg px-3" },
      {
        variant: "segmented",
        size: "sm",
        class: "min-h-7 rounded-[0.25rem] px-2.5 before:-inset-y-2",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
