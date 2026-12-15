import { Decimal, parseDecimal } from "@shared/money";
import type { AnalyticsResponse } from "@shared/schemas/analytics";
import { ChartLegend } from "@web/components/ui/ColumnChart";
import { compactCount, tickDate } from "@web/components/ui/chart-ticks";
import { BoxIcon, CheckCircleIcon } from "@web/components/ui/icons";
import { LineChart, LineChartGhost, type LinePoint } from "@web/components/ui/LineChart";
import {
  CardEmpty,
  ChangeChip,
  ChartCard,
  OneDayEmpty,
  ShareBar,
} from "@web/features/commerce/AnalyticsCards";
import { money } from "@web/features/commerce/format";
import { change, previousLabel, type Range, share } from "@web/features/commerce/periods";
import { Link } from "react-router";

/**
 * The Products page's analytics, in the Sales page's two-per-row chart cards: revenue by
 * product, the items-sold trend against the previous period, and low stock (now, not for the
 * period). All from the one `/api/analytics` response.
 */

const PREV_LINE = "var(--color-neutral-400)";
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fmtTime = (t: number) => tickDate(new Date(t).toISOString());

export function ProductCharts({ data, range }: { data: AnalyticsResponse; range: Range }) {
  const c = data.currency;
  const vs = previousLabel(range);
  const prev = data.previousDaily.length === data.daily.length ? data.previousDaily : null;
  const empty = data.daily.every((d) => d.orders === 0);
  const oneDay = data.daily.length < 2;
  const prevUnits = prev ? prev.reduce((n, d) => n + d.units, 0) : null;
  const perOrder =
    data.totals.orders > 0
      ? new Decimal(data.totals.units).div(data.totals.orders).toDecimalPlaces(1).toFixed()
      : null;
  const oversold = data.lowStock.filter((p) => p.stockQty < 0).length;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ChartCard
        title="Product revenue"
        titleId="revenue-card-title"
        value={money(data.totals.gross, c)}
        chip={<ChangeChip value={change(data.totals.gross, data.previous.gross)} vs={vs} />}
        note={data.topProducts.length > 0 ? "Top 5 products by revenue" : undefined}
      >
        {data.topProducts.length === 0 ? (
          <CardEmpty icon={<BoxIcon size={26} />} title="Nothing sold yet" hint="In this period" />
        ) : (
          <ol className="flex flex-col">
            {data.topProducts.map((p) => {
              const s = share(p.gross, data.totals.gross);
              const row = (
                <>
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 font-medium tabular-nums">{money(p.gross, c)}</span>
                  </span>
                  <ShareBar width={s.width} barClass="bg-brand-500" />
                  <span className="flex justify-between gap-3 text-neutral-500 text-xs tabular-nums">
                    <span>{p.units} sold</span>
                    <span>{s.text} of sales</span>
                  </span>
                </>
              );
              return (
                <li
                  key={p.productId ?? `custom-${p.name}`}
                  className="border-neutral-200 border-b-[0.5px] last:border-b-0"
                >
                  {p.productId ? (
                    <Link
                      to={`/products/${p.productId}`}
                      className="-mx-2 flex min-h-tap flex-col gap-1.5 rounded-control px-2 py-2.5 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink"
                    >
                      {row}
                    </Link>
                  ) : (
                    <span className="flex min-h-tap flex-col gap-1.5 py-2.5">{row}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </ChartCard>

      <ChartCard
        title="Sales trend"
        titleId="trend-card-title"
        value={`${data.totals.units} sold`}
        chip={
          prevUnits !== null ? (
            <ChangeChip value={change(String(data.totals.units), String(prevUnits))} vs={vs} />
          ) : undefined
        }
        note={perOrder ? `${perOrder} items per order` : undefined}
        empty={empty && !oneDay}
        legend={
          oneDay || empty ? undefined : (
            <ChartLegend
              items={[
                { label: "Items sold", swatch: "bg-chart-lime" },
                ...(prev ? [{ label: "Previous period", dash: PREV_LINE }] : []),
              ]}
            />
          )
        }
      >
        {oneDay ? (
          <OneDayEmpty />
        ) : empty ? (
          <LineChartGhost height={240} />
        ) : (
          <LineChart
            label="Items sold per day"
            zeroBased
            evenAxis
            xTicks={4}
            // Taller than Sales' 150: it sits beside the five-row revenue list.
            height={240}
            formatValue={compactCount}
            formatTime={fmtTime}
            series={[
              {
                key: "units",
                label: "Items sold",
                color: "var(--color-chart-lime)",
                areaColor: "var(--color-brand-400)",
                points: data.daily.map(
                  (d): LinePoint => ({
                    t: dayMs(d.date),
                    value: String(d.units),
                  }),
                ),
              },
              ...(prev
                ? [
                    {
                      key: "units-prev",
                      label: "Previous period",
                      color: PREV_LINE,
                      dashed: true,
                      points: prev.map(
                        (d, i): LinePoint => ({
                          t: dayMs(data.daily[i]?.date ?? d.date),
                          value: String(d.units),
                        }),
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </ChartCard>

      <ChartCard
        title="Low stock"
        titleId="low-card-title"
        className="md:col-span-2"
        value={String(data.lowStock.length)}
        note={
          data.lowStock.length === 0
            ? undefined
            : oversold > 0
              ? `${oversold} oversold`
              : `${data.lowStock.length === 1 ? "product" : "products"} at or below the low mark`
        }
      >
        {data.lowStock.length === 0 ? (
          <CardEmpty icon={<CheckCircleIcon size={26} />} title="Nothing is running low" />
        ) : (
          <ul className="grid gap-x-8 md:grid-cols-2">
            {data.lowStock.map((p) => (
              <li key={p.id} className="border-neutral-200 border-b-[0.5px]">
                <Link
                  to={`/products/${p.id}`}
                  className="-mx-2 flex min-h-tap flex-col gap-1.5 rounded-control px-2 py-2.5 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate">{p.name}</span>
                    <span
                      className={`shrink-0 font-medium tabular-nums ${p.stockQty < 0 ? "text-danger-700" : "text-warning-800"}`}
                    >
                      {p.stockQty < 0
                        ? `Oversold by ${-p.stockQty}`
                        : p.stockQty === 0
                          ? "Out of stock"
                          : `${p.stockQty} left`}
                    </span>
                  </span>
                  <ShareBar
                    width={stockWidth(p.stockQty, p.lowStockAt)}
                    barClass={p.stockQty <= 0 ? "bg-danger-500" : "bg-warning-500"}
                  />
                  {p.lowStockAt !== null && (
                    <span className="text-neutral-500 text-xs tabular-nums">
                      Low at {p.lowStockAt}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ChartCard>
    </div>
  );
}

/** How full the bar is: stock against twice its low mark (half a bar at the mark), 0 when out. */
function stockWidth(stock: number, lowAt: number | null): string {
  if (stock <= 0) return "0";
  if (!lowAt || lowAt <= 0) return "50";
  return Decimal.min(
    100,
    parseDecimal(String(stock))
      .div(lowAt * 2)
      .mul(100),
  ).toFixed(0);
}
