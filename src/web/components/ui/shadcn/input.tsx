import { cn } from "@web/lib/utils";
import type * as React from "react";

/**
 * Our field look (shared with Field.tsx's `controlClass` for button triggers): 44 px tall (an input
 * can't grow its hit area with a pseudo-element, so the box itself is the touch target), 12 px
 * corners, a neutral-300 edge that turns danger-500 when invalid, an ink outline on focus.
 * 16 px text so iOS never zooms (styles.css also forces it).
 */
const inputClass =
  "min-h-tap w-full min-w-0 rounded-control border border-input bg-white px-3 text-base text-ink transition-colors placeholder:text-neutral-500 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500 aria-invalid:border-danger-500 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:font-medium file:text-ink file:text-sm";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return <input type={type} data-slot="input" className={cn(inputClass, className)} {...props} />;
}

export { Input, inputClass };
