import { cn } from "@web/lib/utils";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { TextMorph } from "torph/react";
import { Card, CardBody } from "./Card";
import { ChevronRightIcon } from "./icons";
import { Card as CardPrimitive } from "./shadcn/card";

/**
 * Summary tile for notifying rows: eyebrow label, a headline value, and a short note. `tone`
 * tints the value only (danger for overdue). Optional `to` makes the whole tile a link.
 */
export function StatCard({
  label,
  value,
  note,
  tone = "default",
  to,
  chart,
  text = false,
  className,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "default" | "danger" | "success";
  to?: string;
  /** Below the value and note, e.g. a `Sparkline`. */
  chart?: ReactNode;
  /**
   * The value is a name, not a figure (e.g. a product): plain text that wraps to two lines and
   * then ellipsises, instead of the morphing figure (whose letters don't wrap).
   */
  text?: boolean;
  className?: string;
}) {
  const len = typeof value === "string" ? value.length : 0;
  const size = len > 18 ? "text-base" : len > 13 ? "text-lg" : "text-xl";
  const valueTone =
    tone === "danger" ? "text-danger-700" : tone === "success" ? "text-success-800" : "text-ink";
  const body = (
    <CardBody className="gap-1">
      <p className="flex items-center justify-between gap-2 text-neutral-500 text-xs uppercase tracking-wide">
        {label}
        {to && <ChevronRightIcon size={16} className="shrink-0" />}
      </p>
      <p
        className={`font-semibold tabular-nums leading-tight [overflow-wrap:break-word] ${size} ${valueTone}`}
      >
        {text ? (
          <span
            className="line-clamp-2 [overflow-wrap:anywhere]"
            title={typeof value === "string" ? value : undefined}
          >
            {value}
          </span>
        ) : (
          <TextMorph>{value}</TextMorph>
        )}
      </p>
      {note && <div className="text-neutral-500 text-xs">{note}</div>}
      {chart && <div className="mt-auto pt-2">{chart}</div>}
    </CardBody>
  );
  if (!to) return <Card className={className}>{body}</Card>;
  // The whole tile is the link: the same card surface, with a full 1 px edge that darkens on hover.
  return (
    <CardPrimitive
      asChild
      className={cn(
        "border border-neutral-200 transition-[border-color] hover:border-neutral-300 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
        className,
      )}
    >
      <Link to={to}>{body}</Link>
    </CardPrimitive>
  );
}
