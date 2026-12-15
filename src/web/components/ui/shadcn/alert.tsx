import { cn } from "@web/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

// Restyled to our kit (components/ui/Callout.tsx wraps this): the tone's flat 50 fill, no border,
// ring or shadow. A direct <svg> child becomes the leading icon column; title, description and
// action stack beside it. Rows have no gap (an icon spanning empty rows would add space), so
// spacing comes from margins on the description and action. No default role: pass role="alert"
// for errors that just appeared.
const alertVariants = cva(
  "group/alert grid w-full grid-cols-[minmax(0,1fr)] text-left text-sm has-[>svg]:grid-cols-[auto_minmax(0,1fr)] has-[>svg]:gap-x-3 *:[svg]:row-span-3 *:[svg]:mt-px",
  {
    variants: {
      variant: {
        info: "bg-info-50 text-info-900 *:data-[slot=alert-title]:text-info-950 *:[svg]:text-info-700",
        success:
          "bg-success-50 text-success-900 *:data-[slot=alert-title]:text-success-950 *:[svg]:text-success-700",
        warning:
          "bg-warning-50 text-warning-900 *:data-[slot=alert-title]:text-warning-950 *:[svg]:text-warning-700",
        danger:
          "bg-danger-50 text-danger-900 *:data-[slot=alert-title]:text-danger-950 *:[svg]:text-danger-700",
      },
      size: {
        default: "rounded-card p-card",
        /** One-line inline note: tighter, and meant to go without an icon or title. */
        compact: "rounded-control px-3 py-2",
      },
    },
    defaultVariants: {
      variant: "info",
      size: "default",
    },
  },
);

function Alert({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      data-variant={variant}
      className={cn(alertVariants({ variant, size }), className)}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "font-semibold group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "group-has-[>svg]/alert:col-start-2 [[data-slot=alert-title]+&]:mt-1 [&_a]:underline [&_a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

/** Button(s) under the body, stacked full width. */
function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn(
        "flex flex-col gap-2 not-first:mt-3 group-has-[>svg]/alert:col-start-2",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertAction, AlertDescription, AlertTitle, alertVariants };
