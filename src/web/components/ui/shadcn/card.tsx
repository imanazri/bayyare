import { cn } from "@web/lib/utils";
import { Slot } from "radix-ui";
import type * as React from "react";

// Restyled to our kit (components/ui/Card.tsx wraps this). The card itself has NO padding: each
// section owns its own, so spacing never depends on what sits next to it.
//   CardHeader  px-card pt-card (pb-card when it's the last section); title row + description
//   CardContent p-card, a vertical stack with gap-stack
//   CardFooter  px-card py-3 under a hairline divider
// The hairline is written `border-[0.5px]` (not our `border-hairline` utility) so cn's
// tailwind-merge keeps it when a caller adds a border colour.

function Card({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<"div"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "div";
  return (
    <Comp
      data-slot="card"
      className={cn(
        "group/card flex min-w-0 flex-col overflow-hidden rounded-card border-[0.5px] border-neutral-200 bg-white shadow-card",
        className,
      )}
      {...props}
    />
  );
}

/** Title row (CardTitle + optional CardAction), then CardDescription full width under it. */
function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-card pt-card last:pb-card has-data-[slot=card-action]:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
      {...props}
    />
  );
}

/** Pass `asChild` to render your own heading element (`<CardTitle asChild><h2>…</h2></CardTitle>`). */
function CardTitle({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<"div"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "div";
  return (
    <Comp
      data-slot="card-title"
      className={cn("col-start-1 row-start-1 min-w-0 font-semibold text-sm", className)}
      {...props}
    />
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("col-span-full text-neutral-500 text-sm", className)}
      {...props}
    />
  );
}

/** Trailing element on the title row (badge, link, small button). Centred on the title, and its
 * negative margin lets a 32 px control sit beside a one-line title without growing the row. */
function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-start-1 -my-0.5 flex shrink-0 items-center gap-2 justify-self-end",
        className,
      )}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("flex min-w-0 flex-col gap-stack p-card", className)}
      {...props}
    />
  );
}

/** Action row; buttons wrap on narrow screens. */
function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex flex-wrap items-center gap-2 border-neutral-200 border-t-[0.5px] px-card py-3",
        className,
      )}
      {...props}
    />
  );
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle };
