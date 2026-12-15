import type { AnalyticsResponse } from "@shared/schemas/analytics";
import type { ProductDto } from "@shared/schemas/product";
import { ButtonLink } from "@web/components/ui/Button";
import { Card, CardFooter } from "@web/components/ui/Card";
import { errorMessage } from "@web/components/ui/form-errors";
import { NavProductsIcon, PlusIcon } from "@web/components/ui/icons";
import { Pagination } from "@web/components/ui/Pagination";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingState } from "@web/components/ui/States";
import { TableHeader, TableNoMatches, toolButtonClass } from "@web/components/ui/TableCard";
import { AnalyticsNotices, PeriodHeader } from "@web/features/commerce/AnalyticsCards";
import { money } from "@web/features/commerce/format";
import { RANGES, type Range, rangeDates } from "@web/features/commerce/periods";
import { useAnalytics, useProducts } from "@web/features/commerce/queries";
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
                <th scope="col" className="py-2.5 pr-card pl-2 text-right font-medium sm:pl-3">
                  Stock
                </th>
              </tr>
            </thead>
            <tbody className="divide-y-[0.5px] divide-neutral-200">
              {items.map((p) => (
                <ProductRow key={p.id} product={p} sold={sold ? (sold.get(p.id) ?? 0) : null} />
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
    </Card>
  );
}

/**
 * One table row. The name is the row's link and stretches over the whole row (its ::after), so
 * the row is one tap target with one tab stop.
 */
function ProductRow({ product: p, sold }: { product: ProductDto; sold: number | null }) {
  const stock = stockLabel(p);
  return (
    <tr className="relative hover:bg-neutral-50 has-focus-visible:bg-neutral-50">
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
        className={`whitespace-nowrap py-3 pr-card pl-2 text-right tabular-nums sm:pl-3 ${STOCK_TONE_CLASS[stock.tone]}`}
      >
        <StockCell product={p} />
      </td>
    </tr>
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
