import type { ReactNode } from "react";
import { Button } from "./Button";
import { Card } from "./Card";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <Card>
      <p className="text-neutral-500 text-sm" role="status">
        {label}
      </p>
    </Card>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 text-neutral-500 text-sm">{children}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </Card>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card>
      <p className="text-red-700 text-sm" role="alert">
        {message}
      </p>
      {onRetry && (
        <Button variant="secondary" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      )}
    </Card>
  );
}
