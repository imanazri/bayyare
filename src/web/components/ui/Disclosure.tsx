import { cn } from "@web/lib/utils";
import type { ReactNode } from "react";
import { ChevronDownIcon } from "./icons";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./shadcn/collapsible";

/**
 * Expandable section on shadcn's Radix `collapsible`: a full-width button row (aria-expanded,
 * aria-controls) with our chevron and spacing. `boxed` adds a border; `plain` is inline.
 */
export function Disclosure({
  summary,
  children,
  variant = "boxed",
  defaultOpen,
  className,
}: {
  summary: ReactNode;
  children: ReactNode;
  variant?: "boxed" | "plain";
  defaultOpen?: boolean;
  className?: string;
}) {
  const boxed = variant === "boxed";
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      className={cn(
        "text-sm",
        boxed && "rounded-control border border-neutral-200 bg-white",
        className,
      )}
    >
      <CollapsibleTrigger
        className={cn(
          "flex min-h-tap w-full cursor-pointer items-center justify-between gap-2 rounded-control text-left font-medium focus-visible:outline-2 focus-visible:outline-ink",
          boxed && "px-3",
        )}
      >
        <span className="min-w-0">{summary}</span>
        <ChevronDownIcon className="shrink-0 text-neutral-500 transition-transform [[data-state=open]>&]:rotate-180 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className={boxed ? "px-3 pb-3" : "pb-2"}>{children}</CollapsibleContent>
    </Collapsible>
  );
}
