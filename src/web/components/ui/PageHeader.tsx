import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRightIcon } from "./icons";

export type Crumb = { label: string; to: string };

/**
 * Page title with a breadcrumb trail above it: each ancestor is a link, the current page (the
 * title) closes the trail. `back` is shorthand for a single ancestor. `action` sits at the right of
 * the title row (status, page controls) and wraps under the title on narrow screens.
 */
export function PageHeader({
  title,
  icon: Icon,
  crumbs,
  back,
  action,
  current,
}: {
  title: string;
  /** Drawn at 22 px before the title. */
  icon?: ComponentType<{ size?: number; className?: string }>;
  /** Ancestors, outermost first. */
  crumbs?: Crumb[];
  back?: { to: string; label: string };
  action?: ReactNode;
  /** Label for the current page in the trail, when it should differ from the title. */
  current?: string;
}) {
  const trail = crumbs ?? (back ? [back] : []);
  return (
    <header className="flex flex-col gap-1">
      {trail.length > 0 && <Breadcrumbs trail={trail} current={current ?? title} />}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="flex min-w-0 items-center gap-2 font-semibold text-2xl [overflow-wrap:anywhere]">
          {Icon && <Icon size={22} className="shrink-0 text-neutral-500" />}
          {title}
        </h1>
        {action}
      </div>
    </header>
  );
}

function Breadcrumbs({ trail, current }: { trail: Crumb[]; current: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-1 text-sm">
        {trail.map((c) => (
          <li key={c.to} className="flex shrink-0 items-center gap-1">
            <Link
              to={c.to}
              className="-mx-1 flex min-h-11 items-center rounded-control-sm px-1 font-medium text-neutral-600 underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-ink hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink"
            >
              {c.label}
            </Link>
            <ChevronRightIcon size={16} className="text-neutral-400" aria-hidden="true" />
          </li>
        ))}
        <li className="min-w-0 max-w-full">
          <span aria-current="page" className="block truncate text-ink" title={current}>
            {current}
          </span>
        </li>
      </ol>
    </nav>
  );
}
