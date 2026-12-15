import { cn } from "@web/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

// Restyled to our kit (components/ui/Button.tsx wraps this). Every size keeps a 44 px hit area: the
// ::before strip extends past the visible box wherever the box is smaller than min-h-tap. Press
// feedback is a scale, never a translate; colour changes ride the snappy default transition.
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium text-sm transition-[transform,background-color,border-color,color,box-shadow] select-none before:absolute before:content-[''] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-invalid:border-danger-500 motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Lime CTA. */
        primary:
          "bg-brand-400 text-ink shadow-button-brand ring-1 ring-brand-600/40 hover:bg-brand-500",
        // Fill sits one step above ink so the ink ring reads as the darker edge.
        ink: "bg-neutral-800 text-white shadow-button-ink ring-1 ring-ink/60 hover:bg-neutral-700",
        /** Outline. */
        secondary:
          "border border-neutral-300 bg-white text-ink hover:bg-neutral-50 aria-expanded:bg-neutral-50",
        /** Outline destructive. */
        danger: "border border-danger-200 bg-white text-danger-700 hover:bg-danger-50",
        /** Solid destructive (confirm dialogs). */
        destructive: "bg-danger-600 text-white hover:bg-danger-700",
        /** Quiet: a light grey fill, no border (user request, 2026-12-15). */
        ghost:
          "bg-neutral-100 text-ink hover:bg-neutral-200 active:bg-neutral-200 aria-expanded:bg-neutral-200",
        /** Inline text link. Ink, never lime: brand-400 text is unreadable on white. */
        link: "text-ink underline decoration-neutral-300 underline-offset-4 hover:decoration-ink",
        // shadcn's own names, kept so generated components (dialog, pagination…) keep compiling.
        default:
          "bg-brand-400 text-ink shadow-button-brand ring-1 ring-brand-600/40 hover:bg-brand-500",
        outline:
          "border border-neutral-300 bg-white text-ink hover:bg-neutral-50 aria-expanded:bg-neutral-50",
      },
      size: {
        /** 40 px (min-h-control), the app's standard. */
        default: "min-h-control px-4 before:inset-x-0 before:-inset-y-0.5",
        /** 44 px. */
        lg: "min-h-tap px-5 before:inset-0",
        /** 32 px: compact toolbars, small tabs. */
        sm: "min-h-8 gap-1.5 rounded-control-sm px-3 before:inset-x-0 before:-inset-y-1.5",
        xs: "min-h-6 gap-1 rounded-control-sm px-2 text-xs before:inset-x-0 before:-inset-y-2.5",
        icon: "size-10 before:-inset-0.5",
        "icon-lg": "size-11 before:inset-0",
        "icon-sm": "size-8 rounded-control-sm before:-inset-1.5",
        "icon-xs": "size-6 rounded-control-sm before:-inset-2.5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "primary",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
