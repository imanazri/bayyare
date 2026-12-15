import type { AnalyticsResponse } from "@shared/schemas/analytics";
import type { ProductDto } from "@shared/schemas/product";
import { ButtonLink } from "@web/components/ui/Button";
import { Callout } from "@web/components/ui/Callout";
import { Card, CardFooter } from "@web/components/ui/Card";
import { useConfirm } from "@web/components/ui/ConfirmDialog";
import { errorMessage } from "@web/components/ui/form-errors";
import {
  BoxIcon,
  EditIcon,
  MoreIcon,
  NavProductsIcon,
  PlusIcon,
  TrashIcon,
} from "@web/components/ui/icons";
import { Pagination } from "@web/components/ui/Pagination";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@web/components/ui/shadcn/dropdown-menu";
import { TableHeader, TableNoMatches, toolButtonClass } from "@web/components/ui/TableCard";
import { AnalyticsNotices, PeriodHeader } from "@web/features/commerce/AnalyticsCards";
import { money } from "@web/features/commerce/format";
import { RANGES, type Range, rangeDates } from "@web/features/commerce/periods";
import {
  useAnalytics,
  useDeleteProduct,
  useProducts,
  useUpdateProductById,
} from "@web/features/commerce/queries";
import { useDebouncedValue } from "@web/lib/useDebouncedValue";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ProductCharts } from "./ProductCharts";
import { ProductPhoto } from "./ProductPhoto";
import { STOCK_TONE_CLASS, stockLabel } from "./stock";

const PAGE_SIZE = 20;
const TITLE_ID = "products-title";

type StatusFilter = "active" | "archived";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
] as const satisfies ReadonlyArray<{ value: StatusFilter; label: string }>;

/** Units sold in the period by product id (catalogue products only). */
function soldByProduct(data: AnalyticsResponse): ReadonlyMap<string, number> {
  return new Map(data.productSales.map((p) => [p.productId, p.units]));
}

/**
 * Products: how the catalogue sold in the period (revenue by product, the items-sold trend, low
 * stock), then the catalogue as a table (price, sold in the period, stock) with search, an
 * Active/Archived filter and server pagination.
 */
export function ProductsPage() {
  const [range, setRange] = useState<Range>("7d");
  const { from, to } = rangeDates(range);
  const analytics = useAnalytics(from, to);
  return (
    <div className="flex flex-col gap-4">
      <PeriodHeader title="Products" icon={NavProductsIcon} range={range} onRange={setRange} />
      {analytics.isPending && <LoadingState rows={3} label="Loading product analytics…" />}
      {analytics.isError && (
        <ErrorState
          message={errorMessage(analytics.error)}
          onRetry={() => void analytics.refetch()}
        />
      )}
      {analytics.data && (
        <>
          <AnalyticsNotices data={analytics.data} />
          <ProductCharts data={analytics.data} range={range} />
        </>
      )}
      <ProductList
        sold={analytics.data ? soldByProduct(analytics.data) : null}
        periodLabel={RANGES.find((r) => r.value === range)?.label ?? ""}
      />
    </div>
  );
}

function ProductList({
  sold,
  periodLabel,
}: {
  /** Units sold in the period by product id; null while the analytics load or failed. */
  sold: ReadonlyMap<string, number> | null;
  periodLabel: string;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(query.trim());

  const products = useProducts({ q: q || undefined, status, page, pageSize: PAGE_SIZE });
  const total = products.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A product archived or restored from the last page can leave it empty: step back.
  useEffect(() => {
    if (products.data && page > pageCount) setPage(pageCount);
  }, [products.data, page, pageCount]);

  const items = products.data?.items ?? [];
  const from = items.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;

  // Row menu actions: archive/restore and delete, each confirmed first (restore needs no confirm).
  const archive = useUpdateProductById();
  const remove = useDeleteProduct();
  const { confirm, dialog } = useConfirm();
  const [actionError, setActionError] = useState<string | null>(null);

  async function toggleArchive(p: ProductDto) {
    setActionError(null);
    if (!p.archived) {
      const ok = await confirm({
        title: `Archive ${p.name}?`,
        body: "It's hidden from the till. You can restore it any time.",
        confirmLabel: "Archive",
      });
      if (!ok) return;
    }
    archive.mutate(
      { id: p.id, input: { archived: !p.archived } },
      { onError: (err) => setActionError(errorMessage(err)) },
    );
  }

  async function deleteProduct(p: ProductDto) {
    setActionError(null);
    const ok = await confirm({
      title: `Delete ${p.name}?`,
      body: "This can't be undone. Past sales keep their line. To hide it from the till instead, archive it.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    remove.mutate(p.id, { onError: (err) => setActionError(errorMessage(err)) });
  }

  return (
    <Card as="section" aria-labelledby={TITLE_ID}>
      <TableHeader
        titleId={TITLE_ID}
        title="All products"
        tools={{
          after: (
            <Link to="/products/new" className={toolButtonClass}>
              <PlusIcon size={16} />
              New
            </Link>
          ),
        }}
        extra={
          <SegmentedControl
            size="sm"
            label="Show products"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(s) => {
              setStatus(s);
              setPage(1);
            }}
          />
        }
        search={{
          query,
          onQuery: (v) => {
            setQuery(v);
            setPage(1);
          },
          label: "Search products",
          placeholder: "Name or SKU",
        }}
      />

      {actionError && (
        <Callout tone="danger" compact role="alert" className="mx-card mb-3">
          {actionError}
        </Callout>
      )}

      {products.isPending ? (
        <div className="border-neutral-200 border-t-[0.5px]">
          <LoadingState bare label="Loading products…" rows={4} />
        </div>
      ) : products.isError && !products.data ? (
        <div className="border-neutral-200 border-t-[0.5px] p-card">
          <ErrorState
            bare
            message={errorMessage(products.error)}
            onRetry={() => void products.refetch()}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="border-neutral-200 border-t-[0.5px]">
          {q ? (
            <TableNoMatches query={q} onClear={() => setQuery("")} />
          ) : status === "archived" ? (
            <EmptyState bare title="No archived products" />
          ) : (
            <EmptyState
              bare
              title="No products yet"
              description="Add what you sell to ring it up at the till."
              action={<ButtonLink to="/products/new">Add a product</ButtonLink>}
            />
          )}
        </div>
      ) : (
        <div className={`overflow-x-auto ${products.isPlaceholderData ? "opacity-60" : ""}`}>
          <table className="w-full border-neutral-200 border-t-[0.5px] text-sm">
            <thead>
              <tr className="border-neutral-200 border-b-[0.5px] text-left text-neutral-500 text-xs">
                <th scope="col" className="py-2.5 pr-2 pl-card font-medium sm:pr-3">
                  Product
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-medium sm:px-3">
                  Price
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-medium sm:px-3">
                  Sold
                  <span className="hidden font-normal sm:inline"> · {periodLabel}</span>
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-medium sm:px-3">
                  Stock
                </th>
                <th scope="col" className="w-0 py-2.5 pr-card pl-0">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y-[0.5px] divide-neutral-200">
              {items.map((p) => (
                <ProductRow
                  key={p.id}
                  product={p}
                  sold={sold ? (sold.get(p.id) ?? 0) : null}
                  busy={
                    (archive.isPending && archive.variables?.id === p.id) ||
                    (remove.isPending && remove.variables === p.id)
                  }
                  onArchive={() => void toggleArchive(p)}
                  onDelete={() => void deleteProduct(p)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!products.isPending && !(products.isError && !products.data) && (
        <CardFooter>
          <Pagination
            page={Math.min(page, pageCount)}
            pageCount={pageCount}
            from={from}
            to={from === 0 ? 0 : from + items.length - 1}
            matches={total}
            onPage={setPage}
            noun="products"
            nounOne="product"
          />
        </CardFooter>
      )}
      {dialog}
    </Card>
  );
}

/**
 * One table row. The name is the row's link and stretches over the whole row (its ::after), so
 * the row is one tap target; the ⋯ menu sits above that link as the row's second tab stop.
 */
function ProductRow({
  product: p,
  sold,
  busy,
  onArchive,
  onDelete,
}: {
  product: ProductDto;
  sold: number | null;
  /** An archive or delete of this row is in flight. */
  busy: boolean;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const stock = stockLabel(p);
  return (
    <tr
      className={`relative hover:bg-neutral-50 has-focus-visible:bg-neutral-50 ${busy ? "opacity-60" : ""}`}
    >
      <td className="py-3 pr-2 pl-card sm:pr-3">
        <span className="flex min-w-0 items-center gap-3">
          <ProductPhoto
            product={p}
            // No photo on a phone: the four columns need the width, and the name says it all.
            className="hidden size-12 rounded-control sm:grid"
            initialsClassName="text-xs"
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <Link
              to={`/products/${p.id}`}
              className="line-clamp-2 font-medium [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {p.name}
            </Link>
            {p.sku && (
              <span className="truncate text-neutral-500 text-xs tabular-nums">SKU {p.sku}</span>
            )}
          </span>
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums sm:px-3">
        {money(p.unitPrice, p.currency)}
      </td>
      <td className="px-2 py-3 text-right tabular-nums sm:px-3">
        {sold === null ? <span className="text-neutral-400">—</span> : sold.toLocaleString()}
      </td>
      <td
        className={`whitespace-nowrap px-2 py-3 text-right tabular-nums sm:px-3 ${STOCK_TONE_CLASS[stock.tone]}`}
      >
        <StockCell product={p} />
      </td>
      <td className="py-1 pr-card pl-0 text-right">
        <RowMenu product={p} disabled={busy} onArchive={onArchive} onDelete={onDelete} />
      </td>
    </tr>
  );
}

/** The row's ⋯ menu: Edit, Archive (or Restore), Delete. */
function RowMenu({
  product: p,
  disabled,
  onArchive,
  onDelete,
}: {
  product: ProductDto;
  disabled: boolean;
  onArchive: () => void;
  onDelete: () => void;
}) {
  return (
    // Not modal: the confirm dialog opens as the menu closes, and two modal layers would fight
    // over focus and the body's pointer lock.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        disabled={disabled}
        // Above the row link's stretched ::after, so a tap here opens the menu, not the product.
        className="relative z-10 -mr-2 inline-grid size-11 place-items-center rounded-control text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2 disabled:opacity-50 aria-expanded:bg-neutral-100 aria-expanded:text-ink"
        aria-label={`Actions for ${p.name}`}
      >
        <MoreIcon size={20} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={`Actions for ${p.name}`}>
        <DropdownMenuItem asChild>
          <Link to={`/products/${p.id}`}>
            <EditIcon size={18} />
            Edit
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onArchive}>
          <BoxIcon size={18} />
          {p.archived ? "Restore" : "Archive"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <TrashIcon size={18} />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The Stock column: the count, or what it means when there isn't a usable one. */
function StockCell({ product: p }: { product: ProductDto }) {
  if (p.stockQty === null)
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Not tracked</span>
      </>
    );
  if (p.stockQty === 0) return <>Out</>;
  if (p.stockQty < 0)
    return (
      <>
        {/* "−2" on a phone, "Oversold 2" with room; screen readers always hear the words. */}
        <span className="sm:hidden" aria-hidden="true">
          −{-p.stockQty}
        </span>
        <span className="sr-only sm:not-sr-only">Oversold {-p.stockQty}</span>
      </>
    );
  return <>{p.stockQty.toLocaleString()}</>;
}
