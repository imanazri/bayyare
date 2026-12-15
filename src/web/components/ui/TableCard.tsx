import { type ReactNode, useState } from "react";
import { ChevronDownIcon, SearchIcon } from "./icons";
import { SearchField } from "./ListControls";
import { EmptyState } from "./States";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./shadcn/dropdown-menu";

/**
 * Shared pieces of the list tables (Figma "All Invoices"): a card header with the title and small
 * tool buttons (Sort, Search, New), the search field those open, and the row/divider styles.
 * Invoices, bills and contacts all use these, so the three tables look and behave the same.
 */

/** Small header button (Figma "btn": 30px, 1px border, 6px radius; 12px text on phones, 14px from `sm`); hit area kept at 44px. */
export const toolButtonClass =
  "relative inline-flex h-8 items-center gap-1 rounded-control-sm border border-neutral-200 bg-white px-2 font-medium text-brand-900 text-xs transition-colors sm:text-sm hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] aria-expanded:bg-neutral-50";

/** Row list with 0.5px dividers; a hairline above the first row separates it from the header. */
export const tableRowsClass =
  "divide-y-[0.5px] divide-neutral-200 border-neutral-200 border-t-[0.5px]";

/** A whole-row link: padding, hover and an inset focus ring. */
export const tableRowLinkClass =
  "flex min-h-16 items-center justify-between gap-4 px-card py-3 hover:bg-neutral-50 focus-visible:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink focus-visible:-outline-offset-2";

/**
 * Card header: title and tools on one row, then optional extras (e.g. a filter) and the search
 * field when it's open. `search` wires the Search button to the field.
 */
export function TableHeader({
  titleId,
  title,
  tools,
  extra,
  search,
}: {
  titleId: string;
  title: string;
  /** Buttons around Search: `before` (e.g. Sort) and `after` (e.g. a New link). */
  tools?: { before?: ReactNode; after?: ReactNode };
  /** A second row under the title, e.g. a small segmented filter. */
  extra?: ReactNode;
  search: { query: string; onQuery: (q: string) => void; label: string; placeholder: string };
}) {
  const [open, setOpen] = useState(false);
  const show = open || search.query !== "";
  const fieldId = `${titleId}-search`;
  return (
    <header className="flex flex-col gap-3 px-card py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={titleId} className="font-medium text-sm">
          {title}
        </h2>
        <div className="flex items-center gap-1">
          {tools?.before}
          <button
            type="button"
            aria-expanded={show}
            aria-controls={fieldId}
            onClick={() => setOpen(!(show && search.query === ""))}
            className={toolButtonClass}
          >
            <SearchIcon size={16} />
            Search
          </button>
          {tools?.after}
        </div>
      </div>
      {extra}
      {show && (
        <div id={fieldId}>
          <SearchField
            value={search.query}
            onChange={search.onQuery}
            label={search.label}
            placeholder={search.placeholder}
            autoFocus={open}
            onEscape={() => setOpen(false)}
          />
        </div>
      )}
    </header>
  );
}

/** Sort menu for a table header: a small button opening a radio menu of `options` (shadcn DropdownMenu). */
export function SortMenu<K extends string>({
  options,
  value,
  onChange,
}: {
  options: Readonly<Record<K, { label: string }>>;
  value: K;
  onChange: (key: K) => void;
}) {
  const keys = Object.keys(options) as K[];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={`group ${toolButtonClass}`}>
        Sort<span className="sr-only">: {options[value].label}</span>
        <ChevronDownIcon
          size={16}
          className="text-neutral-500 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" aria-label="Sort by">
        <DropdownMenuRadioGroup value={value} onValueChange={(key) => onChange(key as K)}>
          {keys.map((key) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {options[key].label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Shown instead of the rows when a search matches nothing. */
export function TableNoMatches({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <EmptyState
      bare
      icon={<SearchIcon size={26} />}
      title="No matches"
      description={`Nothing matches “${query.trim()}”.`}
      action={
        <button
          type="button"
          onClick={onClear}
          className="min-h-11 px-2 text-sm underline underline-offset-2"
        >
          Clear search
        </button>
      }
    />
  );
}
