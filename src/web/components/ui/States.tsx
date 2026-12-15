import type { ReactNode } from "react";
import { SkeletonBox } from "skullet/react";
import { Button } from "./Button";
import { Card, CardBody, CardFooter } from "./Card";
import { InfoIcon } from "./icons";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./shadcn/empty";

/**
 * Loading placeholder: skullet skeleton bars shaped like a list (title, then rows of label +
 * amount), shimmering unless reduced motion is on. Screen readers hear `label` instead.
 */
export function LoadingState({
  label = "Loading…",
  bare = false,
  rows = 3,
}: {
  label?: string;
  bare?: boolean;
  /** How many placeholder rows to draw. */
  rows?: number;
}) {
  const body = (
    <div role="status" className="flex flex-col gap-4 p-card">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <SkeletonBox width="40%" height={14} />
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
          <div key={i} className="flex items-center justify-between gap-6">
            <div className="flex flex-1 flex-col gap-2">
              <SkeletonBox width={`${72 - i * 14}%`} height={12} />
              <SkeletonBox width="32%" height={10} />
            </div>
            <SkeletonBox width={72} height={12} />
          </div>
        ))}
      </div>
    </div>
  );
  return bare ? body : <Card>{body}</Card>;
}

/**
 * Empty state (shadcn `empty`, restyled): icon tile, title, description, action. Pass a MingCute
 * icon element; the tile and spacing are fixed so every empty view looks the same. The tile stays
 * still (motion is colour only).
 */
export function EmptyState({
  icon,
  title,
  description,
  children,
  action,
  bare = false,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  /** Same as `description` (older call sites). */
  children?: ReactNode;
  action?: ReactNode;
  /** Render without the card surface, for use inside an existing card section. */
  bare?: boolean;
  /** Extra classes on the empty block, e.g. tighter padding inside a chart card. */
  className?: string;
}) {
  const text = description ?? children;
  const body = (
    <Empty className={className}>
      <EmptyMedia variant="icon" aria-hidden="true">
        {icon ?? <InfoIcon size={26} />}
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {text && <EmptyDescription>{text}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
  return bare ? body : <Card>{body}</Card>;
}

export function ErrorState({
  message,
  onRetry,
  bare = false,
}: {
  message: string;
  onRetry?: () => void;
  /** Render without the card surface, for use inside an existing card section. */
  bare?: boolean;
}) {
  const text = (
    <p className="text-danger-700 text-sm" role="alert">
      {message}
    </p>
  );
  const retry = onRetry && (
    <Button variant="secondary" onClick={onRetry}>
      Retry
    </Button>
  );
  if (bare) {
    return (
      <div className="flex flex-col items-start gap-3">
        {text}
        {retry}
      </div>
    );
  }
  return (
    <Card>
      <CardBody>{text}</CardBody>
      {retry && <CardFooter>{retry}</CardFooter>}
    </Card>
  );
}
