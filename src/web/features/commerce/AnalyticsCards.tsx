import { parseDecimal } from "@shared/money";
import type { AnalyticsResponse } from "@shared/schemas/analytics";
import { Callout } from "@web/components/ui/Callout";
import { Card, CardBody, CardHeader } from "@web/components/ui/Card";
import { ChartEmptyOverlay, ColumnChart } from "@web/components/ui/ColumnChart";
import { tickDate, tickIndices } from "@web/components/ui/chart-ticks";
import { formatDate } from "@web/components/ui/format";
import { BoxIcon, ChartLineIcon, CheckCircleIcon } from "@web/components/ui/icons";
import { SegmentedControl } from "@web/components/ui/SegmentedControl";
import { Sparkline, type SparkPoint } from "@web/components/ui/Sparkline";
import { EmptyState } from "@web/components/ui/States";
import { tableRowLinkClass, tableRowsClass, toolButtonClass } from "@web/components/ui/TableCard";
import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router";
import { money } from "./format";
import { RANGES, type Range, share } from "./periods";

/**
 * The analytics building blocks shared by Overview, Sales and Products. Every figure is paid
 * sales only, in the merchant's base currency, from one `/api/analytics` response per period.
 */

/** Page title with the period control beside it (wraps under it on a phone). */
export function PeriodHeader({
  title,
  icon: Icon,
  range,
  onRange,
}: {
  title: string;
  /** The page's rail icon, drawn at 22 px before the title. */
  icon?: ComponentType<{ size?: number; className?: string }>;
  range: Range;
  onRange: (r: Range) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 font-semibold text-2xl">
        {Icon && <Icon size={22} className="shrink-0 text-neutral-500" />}
        {title}
      </h1>
      <SegmentedControl
        size="sm"
        label="Period"
        onPage
        options={RANGES}
        value={range}
        onChange={onRange}
      />
    </div>
  );
}

/**
 * Sales converted from another currency (indicative), sales left out (no rate) or a capped total:
 * said once, above the figures.
 */
export function AnalyticsNotices({ data }: { data: AnalyticsResponse }) {
  const base = data.currency.toUpperCase();
  return (
    <>
      {data.converted.length > 0 && (
        <Callout tone="info" compact>
          Includes sales in {data.converted.map((x) => x.currency.toUpperCase()).join(", ")} at
          today's rate (
          {data.converted
            .map(
              (x) =>
                `1 ${x.currency.toUpperCase()} ≈ ${parseDecimal(x.rate).toSignificantDigits(4).toFixed()} ${base}`,
            )
            .join(", ")}
          ).
        </Callout>
      )}
      {data.otherCurrencies.length > 0 && (
        <Callout tone="info" compact>
          Sales in {data.otherCurrencies.map((x) => x.toUpperCase()).join(", ")} aren't included.
          There's no {base} rate for them right now.
        </Callout>
      )}
      {data.truncated && (
        <Callout tone="warning" compact>
          Too many sales to total here. Pick a shorter period.
        </Callout>
      )}
    </>
  );
}

/** A stat tile's sparkline in the brand lime: darker line, lime fill. */
export function TrendLine({ label, points }: { label: string; points: SparkPoint[] }) {
  return (
    <Sparkline
      color="var(--color-chart-lime)"
      areaColor="var(--color-brand-400)"
      label={label}
      points={points}
    />
  );
}

export function spark(date: string, value: string, text: string): SparkPoint {
  return { key: date, value, title: formatDate(date), text, tick: tickDate(date) };
}

const ordersText = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;

/** One day's average order (gross ÷ orders), "0" on a day without orders. */
export function dailyAverage(d: AnalyticsResponse["daily"][number]): string {
  return d.orders === 0 ? "0" : parseDecimal(d.gross).div(d.orders).toString();
}

export const grossPoints = (data: AnalyticsResponse) =>
  data.daily.map((d) => spark(d.date, d.gross, money(d.gross, data.currency)));
export const orderPoints = (data: AnalyticsResponse) =>
  data.daily.map((d) => spark(d.date, String(d.orders), ordersText(d.orders)));
export const averagePoints = (data: AnalyticsResponse) =>
  data.daily.map((d) => {
    const avg = dailyAverage(d);
    return spark(d.date, avg, d.orders === 0 ? "No orders" : money(avg, data.currency));
  });

/** Gross sales or orders per day as lime columns, with 4 dates on the x-axis. */
export function DailyChart({
  data,
  metric,
  title,
  titleId,
  action,
}: {
  data: AnalyticsResponse;
  metric: "gross" | "orders";
  title: string;
  titleId: string;
  /** Trailing control on the title row, e.g. a link to the full list. */
  action?: ReactNode;
}) {
  const c = data.currency;
  const empty = data.daily.every((d) => d.orders === 0);
  const ticks = new Set(tickIndices(data.daily.length, 4));
  return (
    <Card as="section" aria-labelledby={titleId} className="relative">
      <CardHeader titleId={titleId} title={title} action={action} />
      <CardBody className="pt-1.5">
        {/* The period's total for the charted metric, the other one beside it. */}
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold text-2xl tabular-nums">
            {metric === "gross" ? money(data.totals.gross, c) : String(data.totals.orders)}
          </span>
          <span className="text-neutral-500 text-sm tabular-nums">
            {metric === "gross" ? ordersText(data.totals.orders) : money(data.totals.gross, c)}
          </span>
        </p>
        <ColumnChart
          label={metric === "gross" ? `Gross sales per day, ${c.toUpperCase()}` : "Orders per day"}
          emptyLabel="No sales yet"
          emptyOverlay={false}
          barClass="bg-brand-500"
          data={data.daily.map((d, i) => ({
            key: d.date,
            axis: ticks.has(i) ? tickDate(d.date) : "",
            value: metric === "gross" ? d.gross : String(d.orders),
            label: `${formatDate(d.date)} · ${money(d.gross, c)} · ${ordersText(d.orders)}`,
            tip: {
              title: formatDate(d.date),
              rows: [
                {
                  key: "gross",
                  label: "Gross sales",
                  value: money(d.gross, c),
                  ...(metric === "gross" ? { swatch: "bg-brand-500" } : {}),
                },
                {
                  key: "orders",
                  label: "Orders",
                  value: String(d.orders),
                  ...(metric === "orders" ? { swatch: "bg-brand-500" } : {}),
                },
              ],
            },
          }))}
        />
      </CardBody>
      {empty && <ChartEmptyOverlay label="No sales yet" hint="Paid sales show up here" />}
    </Card>
  );
}

/** A thin lime bar for a row's share of the period (decorative: the % is written next to it). */
export function ShareBar({
  width,
  barClass = "bg-brand-400",
}: {
  width: string;
  barClass?: string;
}) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full rounded-full bg-neutral-100">
      <span
        className={`block h-full rounded-full ${barClass}`}
        style={{ width: `${width}%`, minWidth: parseDecimal(width).gt(0) ? 4 : 0 }}
      />
    </span>
  );
}

/** Top 5 products by revenue. `detailed` adds each one's share of gross sales as a bar. */
export function TopProductsCard({
  data,
  detailed = false,
}: {
  data: AnalyticsResponse;
  detailed?: boolean;
}) {
  return (
    <Card as="section" aria-labelledby="top-title">
      <CardHeader titleId="top-title" title="Top products" />
      {data.topProducts.length === 0 ? (
        <CardEmpty icon={<BoxIcon size={26} />} title="Nothing sold yet" hint="In this period" />
      ) : (
        <ol className={`mt-3 ${tableRowsClass}`}>
          {data.topProducts.map((p, i) => {
            const s = share(p.gross, data.totals.gross);
            return (
              <li
                key={p.productId ?? `custom-${p.name}`}
                className="flex min-h-tap items-center gap-3 px-card py-2.5"
              >
                <span className="w-4 shrink-0 text-neutral-500 text-sm tabular-nums">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {money(p.gross, data.currency)}
                    </span>
                  </span>
                  {detailed && <ShareBar width={s.width} />}
                  <span className="flex justify-between gap-3 text-neutral-500 text-xs tabular-nums">
                    <span>{p.units} sold</span>
                    {detailed && <span>{s.text} of sales</span>}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/** Tracked products at or below their low-stock mark, now (not for the period). */
export function LowStockCard({
  data,
  showEmpty = false,
}: {
  data: AnalyticsResponse;
  /** Show the card with a short line when nothing is low (otherwise render nothing). */
  showEmpty?: boolean;
}) {
  if (data.lowStock.length === 0 && !showEmpty) return null;
  return (
    <Card as="section" aria-labelledby="low-title">
      <CardHeader
        titleId="low-title"
        title="Low stock"
        action={
          showEmpty ? undefined : (
            <Link to="/products" className={toolButtonClass}>
              Products
            </Link>
          )
        }
      />
      {data.lowStock.length === 0 ? (
        <CardEmpty icon={<CheckCircleIcon size={26} />} title="Nothing is running low" />
      ) : (
        <ul className={`mt-3 ${tableRowsClass}`}>
          {data.lowStock.map((p) => (
            <li key={p.id}>
              <Link to={`/products/${p.id}`} className={tableRowLinkClass}>
                <span className="min-w-0 truncate text-sm">{p.name}</span>
                <span
                  className={`shrink-0 text-sm tabular-nums ${p.stockQty < 0 ? "text-danger-700" : "text-warning-800"}`}
                >
                  {p.stockQty < 0 ? `Oversold by ${-p.stockQty}` : `${p.stockQty} left`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * "↗ 12%" in success-700 or "↘ 5%" in danger-700, from a `change()` string; nothing when there's
 * nothing to compare with. The direction is written out for screen readers.
 */
export function ChangeChip({ value, vs }: { value: string | null; vs: string }) {
  if (!value) return null;
  const down = value.startsWith("−");
  const flat = value === "+0%" || value === "−0%";
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-medium text-xs tabular-nums ${
        flat ? "text-neutral-500" : down ? "text-danger-700" : "text-success-700"
      }`}
    >
      <span aria-hidden="true">{flat ? "→" : down ? "↘" : "↗"}</span>
      {value.slice(1)}
      <span className="sr-only">
        {flat ? " unchanged" : down ? " down" : " up"} vs {vs}
      </span>
    </span>
  );
}

/**
 * An analytics card in the Shopify mould: title, the headline figure with its change chip, a
 * chart, then its legend. `empty` lays the "No sales yet" message over the card's middle.
 */
export function ChartCard({
  title,
  titleId,
  value,
  chip,
  note,
  legend,
  empty,
  className,
  children,
}: {
  title: string;
  titleId: string;
  className?: string;
  value?: ReactNode;
  chip?: ReactNode;
  note?: ReactNode;
  legend?: ReactNode;
  empty?: boolean;
  children: ReactNode;
}) {
  return (
    <Card as="section" aria-labelledby={titleId} className={`relative ${className ?? ""}`}>
      <CardHeader titleId={titleId} title={title} />
      {/* The figure sits right under the title (the body's top padding would float it away). */}
      {/* flex-1: a card stretched to its row's height grows its body, so an empty state
          centres in the space left. */}
      <CardBody className={value !== undefined ? "flex-1 gap-3 pt-1.5" : "flex-1 gap-3"}>
        {value !== undefined && (
          <div className="flex flex-col gap-0.5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold text-2xl tabular-nums leading-tight [overflow-wrap:anywhere]">
                {value}
              </span>
              {chip}
            </p>
            {note && <p className="text-neutral-500 text-xs tabular-nums">{note}</p>}
          </div>
        )}
        {children}
        {legend}
      </CardBody>
      {empty && <ChartEmptyOverlay label="No sales yet" hint="Paid sales show up here" />}
    </Card>
  );
}

/**
 * A card's empty state where a ghost chart wouldn't mean anything (lists, donuts): icon, title
 * and an optional hint, without a second surface (it's already inside a card).
 */
export function CardEmpty({
  icon,
  title,
  hint,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
}) {
  return <EmptyState bare className="flex-1 py-6" icon={icon} title={title} description={hint} />;
}

/** A line needs two days: on "Today" a trend card says so instead of drawing a dot. */
export function OneDayEmpty() {
  return (
    <CardEmpty
      icon={<ChartLineIcon size={26} />}
      title="Pick a longer period"
      hint="A trend needs two days or more"
    />
  );
}
