import type { ReactNode } from "react";
import { Link } from "react-router";

export function PageHeader({
  title,
  back,
  action,
}: {
  title: string;
  back?: { to: string; label: string };
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      {back && (
        <Link
          to={back.to}
          className="-ml-1 flex min-h-11 w-fit items-center px-1 text-neutral-500 text-sm focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          ← {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 font-semibold text-2xl [overflow-wrap:anywhere]">{title}</h1>
        {action}
      </div>
    </header>
  );
}
