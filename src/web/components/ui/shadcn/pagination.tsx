import { ChevronLeftIcon, ChevronRightIcon, MoreIcon } from "@web/components/ui/icons";
import { cn } from "@web/lib/utils";
import { cva } from "class-variance-authority";
import type * as React from "react";

function Pagination({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      role="navigation"
      aria-label="pagination"
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  );
}

function PaginationContent({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

function PaginationItem({ ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

/**
 * Pager controls: 32 px tall (the table header buttons' height) with a 44 px hit area from a
 * ::before strip, 6 px corners. The current page is the brand lime with ink text; Previous / Next
 * are outlined.
 */
const paginationLinkVariants = cva(
  "relative inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-control-sm px-2 font-medium text-sm tabular-nums transition-colors before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        page: "text-neutral-600 hover:bg-neutral-100 hover:text-ink",
        active: "bg-brand-400 text-ink",
        step: "border border-neutral-200 bg-white text-ink hover:bg-neutral-50",
      },
    },
    defaultVariants: { variant: "page" },
  },
);

type PaginationLinkProps = {
  isActive?: boolean;
  /** `step` is the outlined Previous / Next look. */
  variant?: "page" | "step";
} & (
  | React.ComponentProps<"a">
  // Without an href it renders a <button>, for pagers driven by state rather than URLs.
  | (Omit<React.ComponentProps<"button">, "type"> & { href?: undefined })
);

function PaginationLink({ className, isActive, variant = "page", ...props }: PaginationLinkProps) {
  const shared = {
    "data-slot": "pagination-link",
    "data-active": isActive,
    "aria-current": isActive ? ("page" as const) : undefined,
    className: cn(paginationLinkVariants({ variant: isActive ? "active" : variant }), className),
  };
  if (props.href !== undefined) {
    return <a {...shared} {...(props as React.ComponentProps<"a">)} />;
  }
  return <button type="button" {...shared} {...(props as React.ComponentProps<"button">)} />;
}

function PaginationPrevious({
  text = "Previous",
  ...props
}: PaginationLinkProps & { text?: string }) {
  return (
    <PaginationLink aria-label="Go to previous page" variant="step" {...props}>
      <ChevronLeftIcon size={16} />
      <span aria-hidden="true" className="hidden sm:inline">
        {text}
      </span>
    </PaginationLink>
  );
}

function PaginationNext({ text = "Next", ...props }: PaginationLinkProps & { text?: string }) {
  return (
    <PaginationLink aria-label="Go to next page" variant="step" {...props}>
      <span aria-hidden="true" className="hidden sm:inline">
        {text}
      </span>
      <ChevronRightIcon size={16} />
    </PaginationLink>
  );
}

function PaginationEllipsis({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn("flex h-8 w-6 items-center justify-center text-neutral-400", className)}
      {...props}
    >
      <MoreIcon size={16} />
      <span className="sr-only">More pages</span>
    </span>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
