import { cn } from "@web/lib/utils";
import type { ReactNode } from "react";
import { Badge as BadgePrimitive, badgeVariants } from "./shadcn/badge";

/** `review` is the stronger amber used for anything needing the user's attention. */
export type BadgeTone = "neutral" | "brand" | "info" | "success" | "warning" | "review" | "danger";

export function badgeClass(tone: BadgeTone = "neutral", extra = ""): string {
  return cn(badgeVariants({ variant: tone }), extra);
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <BadgePrimitive variant={tone} className={className}>
      {children}
    </BadgePrimitive>
  );
}
