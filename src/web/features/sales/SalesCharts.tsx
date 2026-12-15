import type { PayAsset, SaleChannel } from "@shared/domain";
import { Decimal, parseDecimal } from "@shared/money";
import type { AnalyticsResponse } from "@shared/schemas/analytics";
import { PAY_TOKENS } from "@shared/tokens";
import { TokenIcon } from "@web/components/ui/AssetIcon";
import { ChartLegend, ColumnChart } from "@web/components/ui/ColumnChart";
import { compactCount, compactMoney, tickDate, tickIndices } from "@web/components/ui/chart-ticks";
import { DonutChart } from "@web/components/ui/DonutChart";
import { formatDate } from "@web/components/ui/format";
import { ChartPieIcon, QrCodeIcon } from "@web/components/ui/icons";
import { LineChart, LineChartGhost, type LinePoint } from "@web/components/ui/LineChart";
import { SALE_CHANNEL } from "@web/components/ui/StatusBadge";
import {
  CardEmpty,
  ChangeChip,
  ChartCard,
  dailyAverage,
  OneDayEmpty,
} from "@web/features/commerce/AnalyticsCards";
import { assetLabel, money, tokenIcon } from "@web/features/commerce/format";
import { change, previousLabel, type Range, share } from "@web/features/commerce/periods";

/**
 * The Sales page's analytics: six chart cards, two per row from tablet width. Every series is
 * paid sales in the base currency; the previous period (same length, just before) is the
 * comparison, aligned day by day. All from one `/api/analytics` response.
 */

// Brand lime throughout. Bars a step darker than the brand fill; the previous period in the
// palest lime; lines in the accessible dark lime over a lime fill.
const BAR = "bg-brand-500";
const PREV_BAR = "bg-brand-200";
const PREV_LINE = "var(--color-neutral-400)";

// Slices keep one colour per entity (never by rank), as lime steps apart in lightness; the
// legend's text carries identity.
const CHANNEL_COLOR: Record<SaleChannel, string> = {
  solana_qr: "var(--color-brand-500)",
  cash: "var(--color-brand-800)",
  card: "var(--color-brand-300)",
  other: "var(--color-neutral-400)",
};
const ASSET_COLOR: Record<PayAsset, string> = {
  USDC: "var(--color-brand-500)",
  SOL: "var(--color-brand-800)",
  MYRC: "var(--color-brand-300)",
};

const ordersText = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fmtTime = (t: number) => tickDate(new Date(t).toISOString());

export function SalesCharts({ data, range }: { data: AnalyticsResponse; range: Range }) {
  const c = data.currency;
  const vs = previousLabel(range);
  // The comparison only when the server sent the previous period day by day.
  const prev = data.previousDaily.length === data.daily.length ? data.previousDaily : null;
  const empty = data.daily.every((d) => d.orders === 0);
  const ticks = new Set(tickIndices(data.daily.length, 4));
  const axis = (i: number, date: string) => (ticks.has(i) ? tickDate(date) : "");

  const prevAverage =
    data.previous.orders > 0
      ? parseDecimal(data.previous.gross).div(data.previous.orders).toString()
      : "0";
  const prevUnits = prev ? prev.reduce((n, d) => n + d.units, 0) : null;
  const perOrder =
    data.totals.orders > 0
      ? new Decimal(data.totals.units).div(data.totals.orders).toDecimalPlaces(1).toFixed()
      : null;

  const prevLegend = prev
    ? [{ label: "Previous period", swatch: PREV_BAR }]
    : ([] as { label: string; swatch: string }[]);
  const linePrevLegend = prev ? [{ label: "Previous period", dash: PREV_LINE }] : [];

  // Line series: this period, plus the previous one on the same days (dashed).
  const lineSeries = (
    key: string,
    label: string,
    pick: (d: AnalyticsResponse["daily"][number]) => string,
  ) => [
    {
      key,
      label,
      color: "var(--color-chart-lime)",
      areaColor: "var(--color-brand-400)",
      points: data.daily.map((d): LinePoint => ({ t: dayMs(d.date), value: pick(d) })),
    },
    ...(prev
      ? [
          {
            key: `${key}-prev`,
            label: "Previous period",
            color: PREV_LINE,
            dashed: true,
            points: prev.map(
              (d, i): LinePoint => ({ t: dayMs(data.daily[i]?.date ?? d.date), value: pick(d) }),
            ),
          },
        ]
      : []),
  ];
  const oneDay = data.daily.length < 2;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ChartCard
        title="Gross sales"
        titleId="gross-card-title"
        value={money(data.totals.gross, c)}
        chip={<ChangeChip value={change(data.totals.gross, data.previous.gross)} vs={vs} />}
        empty={empty}
        legend={<ChartLegend items={[{ label: "Gross sales", swatch: BAR }, ...prevLegend]} />}
      >
        <ColumnChart
          label={`Gross sales per day, ${c.toUpperCase()}`}
          emptyLabel="No sales yet"
          emptyOverlay={false}
          barClass={BAR}
          compareBarClass={PREV_BAR}
          formatY={(v) => compactMoney(v, c)}
          height={150}
          data={data.daily.map((d, i) => {
            const p = prev?.[i];
            return {
              key: d.date,
              axis: axis(i, d.date),
              value: d.gross,
              ...(p ? { compareValue: p.gross } : {}),
              label: `${formatDate(d.date)} · ${money(d.gross, c)}${p ? ` · previous period ${money(p.gross, c)}` : ""}`,
              tip: {
                title: formatDate(d.date),
                rows: [
                  { key: "now", label: "Gross sales", value: money(d.gross, c), swatch: BAR },
                  ...(p
                    ? [
                        {
                          key: "prev",
                          label: "Previous period",
                          value: money(p.gross, c),
                          swatch: PREV_BAR,
                        },
                      ]
                    : []),
                ],
              },
            };
          })}
        />
      </ChartCard>

      <ChartCard
        title="Orders"
        titleId="orders-card-title"
        value={String(data.totals.orders)}
        chip={
          <ChangeChip
            value={change(String(data.totals.orders), String(data.previous.orders))}
            vs={vs}
          />
        }
        empty={empty && !oneDay}
        legend={
          oneDay || empty ? undefined : (
            <ChartLegend
              items={[{ label: "Orders", swatch: "bg-chart-lime" }, ...linePrevLegend]}
            />
          )
        }
      >
        {oneDay ? (
          <OneDayEmpty />
        ) : empty ? (
          <LineChartGhost height={150} />
        ) : (
          <LineChart
            label="Orders per day"
            zeroBased
            xTicks={4}
            height={150}
            evenAxis
            series={lineSeries("orders", "Orders", (d) => String(d.orders))}
            formatValue={compactCount}
            formatTime={fmtTime}
          />
        )}
      </ChartCard>

      <ChartCard
        title="Average order"
        titleId="average-card-title"
        value={money(data.totals.averageOrder, c)}
        chip={<ChangeChip value={change(data.totals.averageOrder, prevAverage)} vs={vs} />}
        empty={empty && !oneDay}
        legend={
          oneDay || empty ? undefined : (
            <ChartLegend
              items={[{ label: "Average order", swatch: "bg-chart-lime" }, ...linePrevLegend]}
            />
          )
        }
      >
        {oneDay ? (
          <OneDayEmpty />
        ) : empty ? (
          <LineChartGhost height={150} />
        ) : (
          <LineChart
            label={`Average order per day, ${c.toUpperCase()}`}
            zeroBased
            xTicks={4}
            height={150}
            series={lineSeries("avg", "Average order", dailyAverage)}
            formatValue={(v) => money(v, c)}
            formatAxis={(v) => compactMoney(v, c)}
            formatTime={fmtTime}
          />
        )}
      </ChartCard>

      <ChartCard title="How customers paid" titleId="paid-card-title">
        {data.byChannel.length === 0 ? (
          <CardEmpty
            icon={<ChartPieIcon size={26} />}
            title="No paid sales yet"
            hint="Cash, card and Solana QR sales split here"
          />
        ) : (
          <DonutChart
            label="Gross sales by payment method"
            center={<Centre count={data.totals.orders} one="order" many="orders" />}
            items={data.byChannel.map((ch) => ({
              key: ch.channel,
              label: SALE_CHANNEL[ch.channel],
              value: ch.gross,
              color: CHANNEL_COLOR[ch.channel],
              detail: (
                <>
                  <span className="font-medium">{money(ch.gross, c)}</span>
                  <span className="block text-neutral-500 text-xs">
                    {share(ch.gross, data.totals.gross).text} · {ordersText(ch.orders)}
                  </span>
                </>
              ),
            }))}
          />
        )}
      </ChartCard>

      <ChartCard title="Received on Solana" titleId="solana-card-title">
        {data.byAsset.length === 0 ? (
          <CardEmpty
            icon={<QrCodeIcon size={26} />}
            title="No Solana payments yet"
            hint="USDC, SOL and MYRC received by QR show up here"
          />
        ) : (
          <DonutChart
            label="Sales settled on Solana, by asset"
            center={
              <Centre
                count={data.byAsset.reduce((n, a) => n + a.orders, 0)}
                one="payment"
                many="payments"
              />
            }
            items={data.byAsset.map((a) => ({
              key: a.asset,
              label: (
                <span className="flex items-center gap-1.5">
                  <TokenIcon symbol={tokenIcon(a.asset)} size={16} />
                  {PAY_TOKENS[a.asset].symbol}
                </span>
              ),
              value: a.gross,
              color: ASSET_COLOR[a.asset],
              detail: (
                <>
                  <span className="font-medium">{assetLabel(a.amount, a.asset)}</span>
                  <span className="block text-neutral-500 text-xs">≈ {money(a.gross, c)}</span>
                </>
              ),
            }))}
          />
        )}
      </ChartCard>

      <ChartCard
        title="Items sold"
        titleId="items-card-title"
        value={String(data.totals.units)}
        chip={
          prevUnits !== null ? (
            <ChangeChip value={change(String(data.totals.units), String(prevUnits))} vs={vs} />
          ) : undefined
        }
        note={perOrder ? `${perOrder} per order` : undefined}
        empty={empty}
        legend={<ChartLegend items={[{ label: "Items sold", swatch: BAR }, ...prevLegend]} />}
      >
        <ColumnChart
          label="Items sold per day"
          emptyLabel="No sales yet"
          emptyOverlay={false}
          barClass={BAR}
          compareBarClass={PREV_BAR}
          formatY={compactCount}
          evenAxis
          height={150}
          data={data.daily.map((d, i) => {
            const p = prev?.[i];
            return {
              key: d.date,
              axis: axis(i, d.date),
              value: String(d.units),
              ...(p ? { compareValue: String(p.units) } : {}),
              label: `${formatDate(d.date)} · ${d.units} sold${p ? ` · previous period ${p.units}` : ""}`,
              tip: {
                title: formatDate(d.date),
                rows: [
                  { key: "now", label: "Items sold", value: String(d.units), swatch: BAR },
                  ...(p
                    ? [
                        {
                          key: "prev",
                          label: "Previous period",
                          value: String(p.units),
                          swatch: PREV_BAR,
                        },
                      ]
                    : []),
                ],
              },
            };
          })}
        />
      </ChartCard>
    </div>
  );
}

function Centre({ count, one, many }: { count: number; one: string; many: string }) {
  return (
    <span className="flex flex-col items-center">
      <span className="font-semibold text-2xl tabular-nums leading-none">{count}</span>
      <span className="text-neutral-500 text-xs">{count === 1 ? one : many}</span>
    </span>
  );
}
