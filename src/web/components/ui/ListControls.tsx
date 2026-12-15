import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@web/components/ui/shadcn/input-group";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SearchIcon } from "./icons";

/**
 * Client-side search + pagination for a loaded list. `text` returns the searchable string for an
 * item; the page resets to 1 whenever the query changes.
 */
export function useListControls<T>(items: readonly T[], text: (item: T) => string, pageSize = 10) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  // Callers pass an inline mapper; keep the latest in a ref so it doesn't re-run the filter.
  const textRef = useRef(text);
  textRef.current = text;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => textRef.current(i).toLowerCase().includes(q));
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const start = (current - 1) * pageSize;
  return {
    query,
    setQuery: (q: string) => {
      setQuery(q);
      setPage(1);
    },
    page: current,
    setPage,
    pageCount,
    pageItems: filtered.slice(start, start + pageSize),
    total: items.length,
    matches: filtered.length,
    from: filtered.length === 0 ? 0 : start + 1,
    to: Math.min(start + pageSize, filtered.length),
  };
}

/** Search box (shadcn InputGroup, filled): a 40 px neutral-100 well with the search icon. */
export function SearchField({
  value,
  onChange,
  label,
  placeholder = "Search",
  autoFocus = false,
  onEscape,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  /** Focus on mount, for a field that opens from a "Search" button. */
  autoFocus?: boolean;
  /** Esc in an empty field (e.g. to close it again). */
  onEscape?: () => void;
  /** Extra classes for the well, e.g. "min-h-12" for the till. */
  className?: string;
}) {
  const id = useId();
  return (
    <InputGroup variant="filled" size="sm" className={className}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <InputGroupInput
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value === "" && onEscape) {
            e.preventDefault();
            onEscape();
          }
        }}
        // Only when the user just pressed "Search" to open it.
        autoFocus={autoFocus}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="pr-3 [&::-webkit-search-cancel-button]:cursor-pointer"
      />
      <InputGroupAddon>
        <SearchIcon size={18} />
      </InputGroupAddon>
    </InputGroup>
  );
}
