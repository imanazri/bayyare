import {
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
  Pagination as PaginationRoot,
} from "@web/components/ui/shadcn/pagination";
import { pageSlots } from "./page-slots";

/**
 * Table footer pager (shadcn Pagination): a "1–10 of 42 invoices" count and a numbered page list with Previous / Next.
 * Always rendered under a table, so the footer keeps its place; with one page the arrows are
 * disabled. The controls sit in the middle of the footer (a 1fr | auto | 1fr grid, so the count
 * on the left never pushes them off centre); on phones they drop under the count, still centred,
 * and show "2 / 5" between the arrows instead of the numbers.
 */
export function Pagination({
  page,
  pageCount,
  from,
  to,
  matches,
  onPage,
  noun = "items",
  nounOne = "item",
}: {
  page: number;
  pageCount: number;
  /** 1-based index of the first and last row on this page. */
  from: number;
  to: number;
  /** Rows after filtering. */
  matches: number;
  onPage: (page: number) => void;
  /** Plural, e.g. "invoices". */
  noun?: string;
  /** Singular, used when there is exactly one match. */
  nounOne?: string;
}) {
  const unit = matches === 1 ? nounOne : noun;
  return (
    <PaginationRoot
      aria-label="Pagination"
      className="mx-0 grid grid-cols-1 items-center gap-x-4 gap-y-2 sm:grid-cols-[1fr_auto_1fr]"
    >
      {/* Summary: which rows are showing. */}
      <p className="text-neutral-500 text-xs tabular-nums" aria-live="polite">
        {matches === 0
          ? `No ${noun}`
          : pageCount <= 1
            ? `${matches} ${unit}`
            : `${from}–${to} of ${matches} ${unit}`}
      </p>

      {/* Controls: previous, page numbers, next. */}
      <PaginationContent className="justify-self-center">
        <PaginationItem>
          <PaginationPrevious
            onClick={() => onPage(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
          />
        </PaginationItem>

        {pageSlots(page, Math.max(pageCount, 1)).map((slot) =>
          slot.kind === "gap" ? (
            <PaginationItem key={slot.key} aria-hidden="true" className="hidden sm:block">
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={slot.page} className="hidden sm:block">
              <PaginationLink
                onClick={() => onPage(slot.page)}
                aria-label={`Page ${slot.page}`}
                isActive={slot.page === page}
              >
                {slot.page}
              </PaginationLink>
            </PaginationItem>
          ),
        )}
        <li className="min-w-12 text-center text-neutral-600 text-sm tabular-nums sm:hidden">
          <span className="sr-only">Page </span>
          {page}
          <span aria-hidden="true"> / </span>
          <span className="sr-only"> of </span>
          {Math.max(pageCount, 1)}
        </li>

        <PaginationItem>
          <PaginationNext
            onClick={() => onPage(page + 1)}
            disabled={page >= pageCount}
            aria-label="Next page"
          />
        </PaginationItem>
      </PaginationContent>
    </PaginationRoot>
  );
}
