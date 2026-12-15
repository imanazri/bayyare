"use client";

import { Button } from "@web/components/ui/shadcn/button";
import { cn } from "@web/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

/**
 * A field box holding an input plus addons (icon, text, button). The box draws the edge and the
 * focus outline, so the inner input has neither. `default` looks like Input (44 px, neutral-300
 * edge); `filled` is the search look (40 px neutral-100 well, white while focused). Size and
 * surface are variants rather than className overrides because `cn` can't merge our custom
 * tokens (min-h-tap vs min-h-control).
 */
const inputGroupVariants = cva(
  [
    "group/input-group relative flex w-full min-w-0 items-center rounded-control text-ink transition-colors",
    "has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:flex-col",
    // Focus and invalid live on the box: the ink outline, the danger edge.
    "has-[[data-slot=input-group-control]:focus-visible]:outline-2 has-[[data-slot=input-group-control]:focus-visible]:outline-ink has-[[data-slot=input-group-control]:focus-visible]:outline-offset-2",
    "has-[[data-slot=input-group-control]:disabled]:text-neutral-500",
    "has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5",
  ],
  {
    variants: {
      variant: {
        default:
          "border border-input bg-white has-[[data-slot=input-group-control]:disabled]:bg-neutral-100 has-[[data-slot=input-group-control][aria-invalid=true]]:border-danger-500",
        filled:
          "bg-neutral-100 has-[[data-slot=input-group-control]:focus-visible]:bg-white has-[[data-slot=input-group-control][aria-invalid=true]]:ring-1 has-[[data-slot=input-group-control][aria-invalid=true]]:ring-danger-500",
      },
      size: {
        default: "min-h-tap",
        sm: "min-h-control",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function InputGroup({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupVariants>) {
  return (
    <div
      data-slot="input-group"
      data-variant={variant ?? "default"}
      role="group"
      className={cn(inputGroupVariants({ variant, size }), className)}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-neutral-500 text-sm select-none group-data-[disabled=true]/input-group:opacity-50 [&>svg:not([class*='size-'])]:size-4.5 [&>svg]:shrink-0",
  {
    variants: {
      align: {
        "inline-start": "order-first pl-3 has-[>button]:ml-[-0.3rem]",
        "inline-end": "order-last pr-3 has-[>button]:mr-[-0.3rem]",
        "block-start": "order-first w-full justify-start px-3 pt-2 [.border-b]:pb-2",
        "block-end": "order-last w-full justify-start px-3 pb-2 [.border-t]:pt-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) {
          return;
        }
        e.currentTarget.parentElement?.querySelector("input")?.focus();
      }}
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva("flex items-center gap-2 text-sm shadow-none", {
  variants: {
    size: {
      xs: "h-6 gap-1 rounded-control-sm px-1.5 [&>svg:not([class*='size-'])]:size-3.5",
      sm: "h-8 rounded-control-sm px-2.5",
      "icon-xs": "size-6 rounded-control-sm p-0 has-[>svg]:p-0",
      "icon-sm": "size-8 rounded-control-sm p-0 has-[>svg]:p-0",
    },
  },
  defaultVariants: {
    size: "xs",
  },
});

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size"> &
  VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-neutral-500 text-sm [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input-group-control"
      className={cn(
        "w-full min-w-0 flex-1 self-stretch bg-transparent px-3 text-base text-ink outline-none placeholder:text-neutral-500 disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="input-group-control"
      className={cn(
        "field-sizing-content min-h-16 w-full flex-1 resize-none bg-transparent px-3 py-2 text-base text-ink outline-none placeholder:text-neutral-500 disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
};
