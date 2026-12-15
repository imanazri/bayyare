import type { ProductDto } from "@shared/schemas/product";
import { Badge } from "@web/components/ui/Badge";
import { Callout } from "@web/components/ui/Callout";
import { errorMessage } from "@web/components/ui/form-errors";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@web/components/ui/icons";
import { SearchField } from "@web/components/ui/ListControls";
import { ErrorState } from "@web/components/ui/States";
import { money } from "@web/features/commerce/format";
import { ProductPhoto } from "@web/features/products/ProductPhoto";
import { useIsMobile } from "@web/hooks/use-mobile";
import { cn } from "@web/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";

/** Stock badge: nothing when stock isn't tracked. */
export function StockBadge({ product }: { product: Pick<ProductDto, "stockQty" | "lowStock"> }) {
  const n = product.stockQty;
  if (n === null) return null;
  if (n < 0) return <Badge tone="danger">Oversold</Badge>;
  return <Badge tone={product.lowStock ? "warning" : "neutral"}>{n} left</Badge>;
}

/**
 * An action tile (custom item, new product): it stretches to the product tiles' height in its row.
 * The whole card is the tap target; only colour changes on press, the shape stays still.
 */
const tileClass =
  "relative flex min-h-28 min-w-0 flex-col justify-between gap-3 rounded-card p-4 text-left transition-colors duration-(--duration-snappy) motion-reduce:transition-none outline-none focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2";

/**
 * The till's products as big tiles: search on top, then a grid that fits the space it has (two
 * columns on a phone or a portrait tablet, three on a landscape tablet, four on a desktop). The
 * first tile rings up a custom item, the last adds a product.
 */
export function Catalogue({
  query,
  onQuery,
  products,
  isPending,
  error,
  onRetry,
  inCart,
  onAdd,
  onCustom,
  customDisabled,
  notice,
  className,
}: {
  query: string;
  onQuery: (q: string) => void;
  products: ProductDto[] | undefined;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  /** Units of each product already in the cart, by product id. */
  inCart: ReadonlyMap<string, number>;
  onAdd: (product: ProductDto) => void;
  /** Opens the custom item form. */
  onCustom: () => void;
  customDisabled: boolean;
  /** Why the last tap didn't add anything (e.g. another currency). */
  notice: string | null;
  className?: string;
}) {
  const term = query.trim();
  const loading = isPending && !products;
  const failed = Boolean(error) && !products;
  const none = !loading && !failed && (products?.length ?? 0) === 0;
  const isMobile = useIsMobile();

  const customTile = (
    // Shaped like a product tile so the grid stays even: a dotted photo slot, then the name and
    // "Any price" where a price goes.
    <button
      type="button"
      onClick={onCustom}
      disabled={customDisabled}
      className={cn(
        "group relative flex w-full min-w-0 flex-col overflow-hidden rounded-card bg-white text-left shadow-card ring-1 ring-neutral-200 transition-colors duration-(--duration-snappy) motion-reduce:transition-none",
        "outline-none focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
        "hover:bg-neutral-50 active:bg-brand-100 disabled:pointer-events-none disabled:opacity-50",
      )}
    >
      <span
        aria-hidden="true"
        className="relative grid aspect-[3/2] w-full place-items-center bg-neutral-50"
      >
        <span className="dot-sweep absolute inset-0" />
        <span className="relative grid size-10 place-items-center rounded-pill bg-white text-neutral-600 ring-1 ring-neutral-200 transition-colors duration-(--duration-snappy) group-hover:bg-brand-400 group-hover:text-ink group-hover:ring-transparent motion-reduce:transition-none">
          <PlusIcon size={20} />
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-2 p-3">
        <span className="font-medium text-base leading-snug">Custom item</span>
        <span className="font-semibold text-lg text-neutral-400 leading-none">Any price</span>
      </span>
    </button>
  );

  const placeholder = (i: number) => (
    <li key={`ph-${i}`} aria-hidden="true">
      <div className="aspect-[3/4] rounded-card bg-neutral-100 motion-safe:animate-pulse" />
    </li>
  );

  // Tiles in order: custom item first, then products (or placeholders while loading).
  const tiles: ReactNode[] = [
    <li key="custom" className="flex">
      {customTile}
    </li>,
    ...(loading
      ? Array.from({ length: isMobile ? 3 : 5 }, (_, i) => placeholder(i))
      : (products ?? []).map((p) => (
          <li key={p.id} className="flex">
            <ProductTile product={p} qty={inCart.get(p.id) ?? 0} onAdd={onAdd} />
          </li>
        ))),
  ];

  return (
    <section aria-label="Products" className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex shrink-0 items-center gap-2">
        <SearchField
          value={query}
          onChange={onQuery}
          label="Search products"
          placeholder="Search name or SKU"
          className="min-h-12 min-w-0 flex-1 rounded-card bg-white ring-1 ring-neutral-200 md:max-w-sm"
        />
        {/* Phones: the "New product" tile becomes a small button beside the search. */}
        <Link
          to="/products/new"
          aria-label="New product"
          className="grid size-12 shrink-0 place-items-center rounded-card bg-white text-ink ring-1 ring-neutral-200 transition-colors hover:bg-neutral-50 active:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 md:hidden"
        >
          <PlusIcon size={20} />
        </Link>
      </div>
      {notice && (
        <Callout tone="warning" compact role="alert">
          {notice}
        </Callout>
      )}

      {failed ? (
        <ErrorState message={errorMessage(error)} onRetry={onRetry} />
      ) : isMobile ? (
        <>
          {none && (
            <p className="text-neutral-500 text-sm">
              {term ? `No products match “${term}”.` : "No products yet."}
            </p>
          )}
          <TilePager tiles={tiles} resetKey={term} />
          {loading && <span className="sr-only">Loading products…</span>}
        </>
      ) : (
        // Scrolls on its own on tablets, so the search and the cart stay put. The padding keeps
        // the focus outlines inside the scroll box.
        <div className="@container -m-1 min-h-0 flex-1 overflow-y-auto p-1">
          {none && (
            <p className="pb-3 text-neutral-500 text-sm">
              {term ? `No products match “${term}”.` : "No products yet."}
            </p>
          )}
          <ul className="grid grid-cols-2 gap-3 @lg:grid-cols-3 @3xl:grid-cols-4">
            {tiles}
            {!loading && (
              <li className="flex">
                <Link
                  to="/products/new"
                  className={cn(
                    tileClass,
                    "w-full border border-neutral-300 border-dashed text-neutral-600 hover:bg-white hover:text-ink active:bg-neutral-100",
                  )}
                >
                  <PlusIcon size={20} />
                  <span className="font-medium text-base">New product</span>
                </Link>
              </li>
            )}
          </ul>
          {loading && <span className="sr-only">Loading products…</span>}
        </div>
      )}
    </section>
  );
}

const PAGE_SIZE = 4;

/**
 * Phones: the tiles as swipeable pages of 2 × 2 (scroll-snap, so a swipe lands on a page), with
 * the next page peeking in at the edge. Under them, a pager with previous/next and "2 / 5".
 */
function TilePager({ tiles, resetKey }: { tiles: ReactNode[]; resetKey: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const pages: ReactNode[][] = [];
  for (let i = 0; i < tiles.length; i += PAGE_SIZE) pages.push(tiles.slice(i, i + PAGE_SIZE));
  const count = pages.length;

  // A new search starts back on the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on a new search only
  useEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
    setPage(0);
  }, [resetKey]);

  const pageEls = () =>
    Array.from(scroller.current?.querySelectorAll<HTMLElement>("[data-page]") ?? []);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    // The page whose left edge is closest to the scroll position.
    let best = 0;
    let bestGap = Number.POSITIVE_INFINITY;
    pageEls().forEach((p, i) => {
      const gap = Math.abs(p.offsetLeft - el.offsetLeft - el.scrollLeft);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    });
    setPage(best);
  }

  function go(to: number) {
    const el = scroller.current;
    const target = pageEls()[to];
    if (!el || !target) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: target.offsetLeft - el.offsetLeft, behavior: smooth ? "smooth" : "auto" });
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={scroller}
        onScroll={onScroll}
        className="-mx-page flex snap-x snap-mandatory scroll-px-page gap-3 overflow-x-auto px-page py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {pages.map((tilesOnPage, i) => (
          <ul
            // biome-ignore lint/suspicious/noArrayIndexKey: pages are positional
            key={i}
            data-page
            aria-label={`Page ${i + 1} of ${count}`}
            className={cn(
              "grid shrink-0 snap-start auto-rows-fr grid-cols-2 gap-3",
              count > 1 ? "w-[calc(100%-1.5rem)]" : "w-full",
            )}
          >
            {tilesOnPage}
          </ul>
        ))}
      </div>
      {count > 1 && (
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => go(page - 1)}
            disabled={page === 0}
            aria-label="Previous page"
            className="grid size-11 place-items-center rounded-control text-ink transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink disabled:text-neutral-300"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <span
            className="min-w-14 text-center text-neutral-600 text-sm tabular-nums"
            aria-live="polite"
          >
            {page + 1} / {count}
          </span>
          <button
            type="button"
            onClick={() => go(page + 1)}
            disabled={page === count - 1}
            aria-label="Next page"
            className="grid size-11 place-items-center rounded-control text-ink transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink disabled:text-neutral-300"
          >
            <ChevronRightIcon size={20} />
          </button>
        </div>
      )}
    </div>
  );
}

/** A product tile: the photo (or initials) on top, then name, price, SKU and stock. */
function ProductTile({
  product: p,
  qty,
  onAdd,
}: {
  product: ProductDto;
  qty: number;
  onAdd: (product: ProductDto) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onAdd(p)}
      aria-label={`Add ${p.name}, ${money(p.unitPrice, p.currency)}${qty > 0 ? `, ${qty} in cart` : ""}`}
      className={cn(
        "group relative flex w-full min-w-0 flex-col overflow-hidden rounded-card text-left ring-1 transition-colors duration-(--duration-snappy) motion-reduce:transition-none",
        "outline-none focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2",
        qty > 0
          ? "bg-brand-50 ring-brand-500 hover:bg-brand-100 active:bg-brand-200"
          : "bg-white ring-neutral-200 hover:bg-neutral-50 active:bg-brand-100",
        "shadow-card",
      )}
    >
      <ProductPhoto
        product={p}
        className="aspect-[3/2] w-full transition-opacity group-active:opacity-85"
        initialsClassName="text-3xl text-neutral-400"
      />
      {qty > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 grid h-8 min-w-8 place-items-center rounded-pill bg-brand-400 px-2 font-semibold text-ink text-sm tabular-nums shadow-button-brand"
        >
          {qty}
        </span>
      )}
      {/* What it is, what it costs, then SKU and stock. */}
      <span className="flex flex-1 flex-col justify-between gap-2 p-3">
        <span
          className="line-clamp-2 font-medium text-base leading-snug [overflow-wrap:anywhere]"
          title={p.name}
        >
          {p.name}
        </span>
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="truncate font-semibold text-lg tabular-nums leading-none">
            {money(p.unitPrice, p.currency)}
          </span>
          {(p.sku || p.stockQty !== null) && (
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-neutral-500 text-xs">
              {p.sku && <span className="max-w-full truncate tabular-nums">{p.sku}</span>}
              <StockBadge product={p} />
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
