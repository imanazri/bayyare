import { Decimal, parseDecimal } from "@shared/money/decimal";
import { type ReactNode, useState } from "react";
import { CHART_TOOLTIP_CLASS, type TipRow, TipRows } from "./ChartTooltip";
import { CHART_DASH, CHART_DASH_LINE, CHART_GHOST_HATCH } from "./chart-style";
import { niceMax } from "./chart-ticks";

export type ColumnDatum = {
  key: string;
  /** Short axis label, e.g. "Jul". May hide parts at narrow widths (the chart is a container). */
  axis: ReactNode;
  /** Decimal string. Only used for bar geometry (ratios via decimal.js), never displayed. */
  value: string;
  /** Tooltip / accessible text, e.g. "July 2026 · MYR 1,250.00". */
  label: string;
  /** This column's fill instead of the chart's `barClass`, e.g. a status tint for "Overdue". */
  barClass?: string;
  /** A comparison value (e.g. the same day last period), drawn as a lighter bar beside this one. */
  compareValue?: string;
  /** With two or more series: the tooltip as the date, then a row per series (`label` stays the accessible name). */
  tip?: { title: string; rows: readonly TipRow[] };
};

/**
 * Small column chart in plain HTML (no chart lib). Bars are capped at 24 px with a 4 px rounded
 * data end, square at the baseline. `diverging` draws negatives below a zero line in the
 * negative colour. Each column is focusable and labelled, and shows a tooltip on hover/focus.
 * With `emptyLabel` and every value zero, the columns become hatched ghost columns (decorative,
 * aria-hidden) with the label and optional `emptyHint` over their middle, and stop being
 * interactive (there is nothing to read in a tooltip).
 * With `onSelect`, each column is a button (Enter/Space or click selects it, `selectedKey` marks
 * it pressed), e.g. to filter a table to that period.
 */
// Ghost-column heights (% of the plot), cycled: decorative only, so the empty chart still reads as
// a bar chart. Never data, never announced.
const GHOST = [38, 62, 46, 78, 54, 70] as const;

/**
 * The empty-state label over a chart's ghost marks: a small frosted pill. The marks behind it stay
 * visible but blurred, so the chart's shape reads without competing with the text. Shared by every
 * chart's empty state.
 */
export const CHART_EMPTY_OVERLAY =
  "flex max-w-[min(18rem,100%)] flex-col items-center gap-0.5 rounded-control bg-neutral-50/90 px-3 py-1.5 text-center backdrop-blur-xl";

/**
 * The empty-state message over a chart card's ghost marks, centred on the whole card rather than
 * on the plot, so it sits in the card's middle. Render it as a direct child of a `relative` card.
 */
export function ChartEmptyOverlay({ label, hint }: { label: string; hint?: string | undefined }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-card">
      <div className={CHART_EMPTY_OVERLAY}>
        <p className="font-medium text-sm">{label}</p>
        {hint && <p className="text-neutral-500 text-xs">{hint}</p>}
      </div>
    </div>
  );
}

export function ColumnChart({
  data,
  label,
  diverging = false,
  height = 128,
  emptyLabel,
  emptyHint,
  emptyOverlay = true,
  barClass = "bg-chart-1",
  compareBarClass = "bg-brand-200",
  formatY,
  evenAxis = false,
  onSelect,
  selectedKey = null,
}: {
  data: readonly ColumnDatum[];
  label: string;
  diverging?: boolean;
  height?: number;
  /** Shown centred in the plot when every value is zero, e.g. "No earnings yet". */
  emptyLabel?: string;
  /** One line under `emptyLabel`, e.g. what will fill the chart. */
  emptyHint?: string;
  /**
   * Draw the empty message over the plot. Cards pass `false` and render `ChartEmptyOverlay`
   * themselves, so the message is centred on the card instead.
   */
  emptyOverlay?: boolean;
  /** Bar fill for a single (non-diverging) series, as a static class, e.g. "bg-chart-2". */
  barClass?: string;
  /** Fill of the comparison bars (`compareValue`). */
  compareBarClass?: string;
  /**
   * Adds a y-axis: dashed gridlines at 0, half and a round top value, labelled in a left gutter
   * with this formatter (e.g. compact money). Not for diverging charts.
   */
  formatY?: (value: string) => string;
  /** Counts: top the y-axis at an even value (2, 4, 10, 20…) so the half gridline is whole. */
  evenAxis?: boolean;
  /** Makes each column a button that reports its key. */
  onSelect?: (key: string) => void;
  /** The selected column (pressed), when `onSelect` is set. */
  selectedKey?: string | null;
}) {
  const [active, setActive] = useState<number | null>(null);
  const values = data.map((d) => parseDecimal(d.value));
  const compares = data.map((d) =>
    d.compareValue === undefined ? null : parseDecimal(d.compareValue),
  );
  const hasCompare = compares.some((c) => c !== null);
  const dataMax = Decimal.max(0, ...values, ...compares.filter((c): c is Decimal => c !== null));
  // With a y-axis the scale tops out at a round value, so the gridlines read cleanly.
  const yAxis = Boolean(formatY) && !diverging;
  const yTop =
    yAxis && dataMax.gt(0) ? parseDecimal(niceMax(dataMax.toFixed(), { even: evenAxis })) : null;
  const posMax = yTop ?? dataMax;
  const negMax = Decimal.max(0, ...values.map((v) => v.neg()));
  const span = posMax.add(negMax);
  // Share of the plot above the zero line (all of it unless there are negatives).
  const topShare = span.isZero() ? 1 : posMax.div(span).toNumber();
  const ratio = (v: Decimal) => (span.isZero() ? 0 : v.abs().div(span).toNumber());
  const n = data.length;
  const empty = emptyLabel !== undefined && span.isZero();
  const tip = empty || active === null ? null : data[active];
  const hasSelection = selectedKey !== null && data.some((d) => d.key === selectedKey);

  const chart = (
    <div className="@container relative pt-9">
      {tip && active !== null && (
        <div
          role="presentation"
          className={
            tip.tip
              ? `${CHART_TOOLTIP_CLASS} top-9`
              : "pointer-events-none absolute top-0 z-10 w-max max-w-[14rem] rounded-control bg-ink px-2.5 py-1.5 text-white text-xs tabular-nums shadow-lg"
          }
          style={{
            left: `${((active + 0.5) / n) * 100}%`,
            transform: tip.tip
              ? // Beside the column (rows make it tall): to its right, or its left past the middle.
                (active + 0.5) / n > 0.5
                ? "translateX(calc(-100% - 0.75rem))"
                : "translateX(0.75rem)"
              : `translateX(${active === 0 ? "-20%" : active === n - 1 ? "-80%" : "-50%"})`,
          }}
        >
          {tip.tip ? <TipRows title={tip.tip.title} rows={tip.tip.rows} /> : tip.label}
        </div>
      )}
      {/* Plot: the columns, with the empty label laid over their middle when there's no data. */}
      <div className="relative">
        {/* The zero line: one continuous dashed line across the plot (drawn per column it
            restarted its dash at every column). Under the columns, so bars sit on it. */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 h-px ${CHART_DASH_LINE}`}
          style={{ top: topShare * height - 1 }}
        />
        {yTop &&
          [0, 0.5].map((f) => (
            <div
              key={f}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 h-px ${CHART_DASH_LINE}`}
              style={{ top: f * height }}
            />
          ))}
        {/* Keyed on the months shown, so the columns grow in again when the range changes. */}
        <ul
          key={data.map((d) => d.key).join()}
          aria-label={label}
          className="flex"
          style={{ height }}
        >
          {data.map((d, i) => {
            const v = values[i] ?? new Decimal(0);
            const negative = v.isNegative();
            const h = `${Math.max(v.isZero() ? 0 : 1.5, ratio(v) * 100)}%`;
            const selectable = Boolean(onSelect) && !empty;
            const selected = selectable && selectedKey === d.key;
            // Dim the others while one is hovered/focused, or while one is selected.
            const dimmed = active !== null ? active !== i : hasSelection && selectable && !selected;
            const Col = selectable ? "button" : "div";
            return (
              <li key={d.key} className="flex flex-1">
                <Col
                  {...(selectable
                    ? {
                        type: "button" as const,
                        "aria-pressed": selected,
                        onClick: () => onSelect?.(d.key),
                      }
                    : { tabIndex: empty ? undefined : 0 })}
                  aria-label={d.label}
                  {...(empty
                    ? {}
                    : {
                        onPointerEnter: () => setActive(i),
                        onPointerLeave: () => setActive(null),
                        onFocus: () => setActive(i),
                        onBlur: () => setActive(null),
                      })}
                  className={`group relative flex h-full w-full flex-col rounded-control outline-none focus-visible:outline-2 focus-visible:outline-ink ${
                    selectable ? "cursor-pointer hover:bg-neutral-100/70" : ""
                  } ${selected ? "bg-neutral-100" : ""}`}
                >
                  <div
                    className={`flex items-end justify-center ${hasCompare ? "gap-0.5" : ""}`}
                    style={{ height: `${topShare * 100}%` }}
                  >
                    {empty ? (
                      // Ghost column: decorative (no value, hidden from assistive tech), a hatched
                      // placeholder that keeps the chart's shape until there is data to plot.
                      <div
                        aria-hidden="true"
                        className={`w-3/5 max-w-6 origin-bottom rounded-t-[4px] ${CHART_GHOST_HATCH} motion-safe:animate-bar-grow`}
                        style={{
                          height: `${GHOST[i % GHOST.length]}%`,
                          animationDelay: `${i * 28}ms`,
                        }}
                      />
                    ) : (
                      !negative && (
                        <div
                          className={`${hasCompare ? "w-[38%] max-w-3" : "w-3/5 max-w-6"} origin-bottom rounded-t-[4px] transition-opacity motion-safe:animate-bar-grow ${
                            diverging ? "bg-chart-positive" : (d.barClass ?? barClass)
                          } ${dimmed ? "opacity-40" : ""}`}
                          style={{
                            height: topShare ? `calc(${h} / ${topShare})` : 0,
                            animationDelay: `${i * 28}ms`,
                          }}
                        />
                      )
                    )}
                    {!empty && hasCompare && (
                      // The comparison bar, lighter, to the right of this period's bar.
                      <div
                        aria-hidden="true"
                        className={`w-[38%] max-w-3 origin-bottom rounded-t-[4px] transition-opacity motion-safe:animate-bar-grow ${compareBarClass} ${dimmed ? "opacity-40" : ""}`}
                        style={{
                          height: (() => {
                            const c = compares[i];
                            if (!c || c.lte(0) || !topShare) return 0;
                            return `calc(${Math.max(1.5, ratio(c) * 100)}% / ${topShare})`;
                          })(),
                          animationDelay: `${i * 28}ms`,
                        }}
                      />
                    )}
                  </div>
                  {diverging && topShare < 1 && (
                    <div className="flex flex-1 items-start justify-center">
                      {negative && (
                        <div
                          className={`w-3/5 max-w-6 origin-top rounded-b-[4px] bg-chart-negative transition-opacity motion-safe:animate-bar-grow ${
                            active !== null && active !== i ? "opacity-40" : ""
                          }`}
                          style={{
                            height: `calc(${h} / ${1 - topShare})`,
                            animationDelay: `${i * 28}ms`,
                          }}
                        />
                      )}
                    </div>
                  )}
                </Col>
              </li>
            );
          })}
        </ul>
        {empty && emptyOverlay && emptyLabel && (
          <ChartEmptyOverlay label={emptyLabel} hint={emptyHint} />
        )}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex text-[11px] text-neutral-500 tabular-nums">
        {/* Each label is centred on its column, except the first and last, which sit flush with
            the plot's edges so a label wider than its column never spills past the card. */}
        {data.map((d, i) => (
          <span
            key={d.key}
            className={`flex min-w-0 flex-1 whitespace-nowrap ${
              n > 1 && i === 0
                ? "justify-start"
                : n > 1 && i === n - 1
                  ? "justify-end"
                  : "justify-center"
            } ${selectedKey === d.key ? "font-medium text-ink" : ""}`}
          >
            {d.axis}
          </span>
        ))}
      </div>
    </div>
  );
  if (!yTop || !formatY) return chart;
  // The y-axis gutter: labels at the top, half and zero gridlines (the plot starts 36 px down,
  // below the tooltip space). The invisible widest label gives the gutter its width.
  const ticks = [
    { f: 0, v: yTop.toFixed() },
    { f: 0.5, v: yTop.div(2).toFixed() },
    { f: 1, v: "0" },
  ];
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
      <div aria-hidden="true" className="relative text-[11px] text-neutral-500 tabular-nums">
        <span className="invisible block whitespace-nowrap">{formatY(ticks[0]?.v ?? "0")}</span>
        {ticks.map((t) => (
          <span
            key={t.f}
            className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
            style={{ top: 36 + t.f * height }}
          >
            {formatY(t.v)}
          </span>
        ))}
      </div>
      {chart}
    </div>
  );
}

/** Legend row: swatch + text in text colours (identity never by colour alone). */
export function ChartLegend({
  items,
}: {
  /** `swatch`: a fill class for a square; `dash`: a stroke colour for a dashed-line swatch. */
  items: ReadonlyArray<{ label: string; swatch?: string; dash?: string }>;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-neutral-600 text-xs">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.dash ? (
            // The same dash, colour and weight as the line it stands for.
            <svg aria-hidden="true" width="15" height="4" className="shrink-0">
              <line
                x1="0"
                x2="15"
                y1="2"
                y2="2"
                stroke={it.dash}
                strokeWidth="1.5"
                strokeDasharray={CHART_DASH}
              />
            </svg>
          ) : (
            <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${it.swatch ?? ""}`} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  );
}
