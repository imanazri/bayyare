import { cn } from "@web/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

// Restyled to our kit (components/ui/Badge.tsx wraps this): pill, 12px medium text, one tinted fill
// per tone. Labels may wrap rather than overflow a narrow row.
const badgeVariants = cva(
  "group/badge inline-flex max-w-full shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 font-medium text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 [&>svg]:pointer-events-none [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-neutral-100 text-neutral-700 [a]:hover:bg-neutral-200",
        brand: "bg-brand-400 text-ink [a]:hover:bg-brand-500",
        info: "bg-info-100 text-info-900 [a]:hover:bg-info-200",
        /** Lime, a step lighter than the primary button. brand-900 on brand-300: 7.65:1 (AAA); on the brand-400 hover: 7.30:1. */
        success: "bg-brand-300 text-brand-900 [a]:hover:bg-brand-400",
        warning: "bg-warning-100 text-warning-900 [a]:hover:bg-warning-200",
        /** The stronger amber for anything needing the user's attention. */
        review: "bg-warning-200 text-warning-950 [a]:hover:bg-warning-300",
        danger: "bg-danger-100 text-danger-800 [a]:hover:bg-danger-200",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

function Badge({
  className,
  variant = "neutral",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
