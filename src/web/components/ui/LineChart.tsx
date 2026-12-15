import { parseDecimal } from "@shared/money/decimal";
import { type KeyboardEvent, type PointerEvent, useId, useRef, useState } from "react";
import { CHART_TOOLTIP_CLASS, TipRows } from "./ChartTooltip";
import { CHART_DASH } from "./chart-style";
import { niceMax, tickIndices } from "./chart-ticks";

/** One point. `value` is a decimal string: used for geometry only, never displayed raw. */
export type LinePoint = { t: number; value: string };
export type LineSeries = {
  key: string;
  label: string;
  /** CSS colour, e.g. "var(--color-chart-1)". */
  color: string;
  /**
   * Fill under the line (soft gradient; single-series charts only), when it should differ from the line: e.g. the
   * bright brand lime as a fill under an accessible darker-lime line. Defaults to `color`.
   */
  areaColor?: string;
  /** A comparison line (e.g. the previous period): dashed, never filled. */
  dashed?: boolean;
  points: readonly LinePoint[];
};
/** A dot on top of the line, e.g. one of your settlements. */
export type LineMarker = { key: string; t: number; value: string; label: string };

const PAD = 0.12; // headroom above and below the data, as a share of the range

/**
 * Small time-series chart in SVG + HTML (no chart lib). Lines are 2 px with non-scaling strokes,
 * markers are 8 px dots ringed with the surface colour, and an optional dashed band marks limits.
 * Hover or focus (then ←/→) moves a crosshair; the tooltip names the date and every series value.
 * One y-scale only. Geometry uses floats; every label the user reads comes from `format`.
 */
export function LineChart({
  series,
  markers = [],
  markerColor = "var(--color-chart-2)",
  band,
  label,
  formatValue,
  formatTime,
  height = 140,
  zeroBased = false,
  evenAxis = false,
  formatAxis,
  xTicks = 3,
}: {
  series: readonly LineSeries[];
  markers?: readonly LineMarker[];
  markerColor?: string;
  band?: { min: string; max: string; label: string };
  /** Accessible name, e.g. "USDC in MYR, last 30 days". */
  label: string;
  formatValue: (value: string) => string;
  formatTime: (t: number) => string;
  height?: number;
  /**
   * Start the y-axis at 0 and top it at a round value (1, 2 or 5 × 10ᵏ), with gridlines and labels
   * at 0, half and the top: for counts and totals. Otherwise the axis fits the data's range.
   */
  zeroBased?: boolean;
  /** With `zeroBased`, for counts: an even top (2, 4, 10, 20…) so the half gridline is whole. */
  evenAxis?: boolean;
  /** Shorter y-axis labels than the tooltip's `formatValue` (e.g. compact money). */
  formatAxis?: (value: string) => string;
  /** How many dates the x-axis labels (first, last and evenly between). */
  xTicks?: number;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const descId = useId();
  const gradientId = useId();

  const base = series[0]?.points ?? [];
  const all = [
    ...series.flatMap((s) => s.points.map((p) => p.value)),
    ...markers.map((m) => m.value),
    ...(band ? [band.min, band.max] : []),
  ].map((v) => parseDecimal(v).toNumber());
  const times = [...series.flatMap((s) => s.points.map((p) => p.t)), ...markers.map((m) => m.t)];
  if (base.length < 2 || all.length === 0) return null;

  const dataHi = Math.max(...all);
  const top = zeroBased ? niceMax(String(Math.max(0, dataHi)), { even: evenAxis }) : null;
  const axisFmt = formatAxis ?? formatValue;
  const lo = zeroBased ? 0 : Math.min(...all);
  const hi = top !== null ? parseDecimal(top).toNumber() : dataHi;
  const span = hi - lo || Math.abs(hi) || 1;
  const yMin = zeroBased ? 0 : lo - span * PAD;
  const yMax = zeroBased ? hi : hi + span * PAD;
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const x = (t: number) => (tMax === tMin ? 50 : ((t - tMin) / (tMax - tMin)) * 100);
  const y = (v: string) => ((yMax - parseDecimal(v).toNumber()) / (yMax - yMin)) * 100;

  const path = (pts: readonly LinePoint[]) =>
    pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(3)} ${y(p.value).toFixed(3)}`)
      .join("");
  // The first series' line closed down to the plot floor: filled with a soft gradient.
  const area = (pts: readonly LinePoint[]) => {
    const a = pts[0];
    const b = pts.at(-1);
    return a && b ? `${path(pts)}L${x(b.t).toFixed(3)} 100L${x(a.t).toFixed(3)} 100Z` : "";
  };
  // Replays the entrance when the data changes (another currency, another coin), not on hover.
  const dataKey = series
    .map((s) => `${s.key}:${s.points.length}:${s.points[0]?.value}:${s.points.at(-1)?.value}`)
    .join("|");
  // Only a single series gets the gradient fill: with several lines, a fill under one of them
  // reads as a band or a stacked area and muddies the comparison.
  const solids = series.filter((s) => !s.dashed);
  const lead = solids.length === 1 ? solids[0] : undefined;

  function nearest(clientX: number): number | null {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const t = tMin + ((clientX - box.left) / box.width) * (tMax - tMin);
    let best = 0;
    for (let i = 1; i < base.length; i++) {
      const cur = base[i];
      const prev = base[best];
      if (cur && prev && Math.abs(cur.t - t) < Math.abs(prev.t - t)) best = i;
    }
    return best;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.min(base.length - 1, Math.max(0, (i ?? base.length - 1) + step)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : base.length - 1);
    } else if (e.key === "Escape") setActive(null);
  }

  const ap = active === null ? null : base[active];
  const sameDay = (a: number, b: number) => Math.abs(a - b) < 12 * 60 * 60 * 1000;
  const tipMarkers = ap ? markers.filter((m) => sameDay(m.t, ap.t)) : [];
  const ticks = tickIndices(base.length, xTicks).map((i) => base[i]);
  // y labels: the data's top and bottom, or 0, half and the round top on a zero-based axis.
  const yLabels =
    top !== null ? [top, parseDecimal(top).div(2).toFixed(), "0"] : [String(hi), String(lo)];
  const first = base[0];
  const last = base.at(-1);

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1.5">
      {/* y labels: top and bottom of the data range (not the padded edges). */}
      <div
        aria-hidden="true"
        className="relative whitespace-nowrap text-[0.6875rem] text-neutral-500 tabular-nums"
        style={{ height }}
      >
        {/* Invisible widest label: gives the gutter its width. */}
        <span className="invisible block">{axisFmt(yLabels[0] ?? "0")}</span>
        {yLabels.map((v) => (
          <span
            key={v}
            className="absolute right-0 -translate-y-1/2"
            style={{ top: `${(y(v) / 100) * height}px` }}
          >
            {axisFmt(v)}
          </span>
        ))}
      </div>

      <div
        ref={plotRef}
        role="img"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: ←/→ read each day, so the chart takes focus
        tabIndex={0}
        aria-label={label}
        aria-describedby={descId}
        onPointerMove={(e: PointerEvent) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? base.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        className="relative touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-4"
        style={{ height }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          {[y(String(hi)), y(String(lo)), (y(String(hi)) + y(String(lo))) / 2].map((gy) => (
            <line
              key={gy}
              x1="0"
              x2="100"
              y1={gy}
              y2={gy}
              stroke="var(--color-chart-grid)"
              strokeWidth="1"
              // Dashed grid: recessive next to the solid data lines. Same dash as every chart line
              // (the quote band uses it too, darker and heavier).
              strokeDasharray={CHART_DASH}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {band &&
            [band.min, band.max].map((b) => (
              <line
                key={b}
                x1="0"
                x2="100"
                y1={y(b)}
                y2={y(b)}
                stroke="var(--color-neutral-500)"
                strokeWidth="1.5"
                strokeDasharray={CHART_DASH}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          {ap && (
            <line
              x1={x(ap.t)}
              x2={x(ap.t)}
              y1="0"
              y2="100"
              stroke="var(--color-neutral-400)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {/* Area and lines on their own layer, so only they wipe in (keyed: replays on new data). */}
        <svg
          key={dataKey}
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full overflow-visible motion-safe:animate-chart-wipe"
        >
          {lead && (
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={lead.areaColor ?? lead.color}
                  stopOpacity={lead.areaColor ? "0.7" : "0.22"}
                />
                <stop offset="100%" stopColor={lead.areaColor ?? lead.color} stopOpacity="0" />
              </linearGradient>
            </defs>
          )}
          {lead && <path d={area(lead.points)} fill={`url(#${gradientId})`} />}
          {/* Comparison (dashed) lines first, so where they meet a solid line, e.g. both flat at
              zero, the solid line reads cleanly on top instead of a mottled mix of the two. */}
          {[...series.filter((s) => s.dashed), ...series.filter((s) => !s.dashed)].map((s) => (
            <path
              key={s.key}
              d={path(s.points)}
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeDasharray={s.dashed ? CHART_DASH : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>

        {/* Markers and the active point are HTML so they stay round at any aspect ratio. */}
        {markers.map((m) => (
          <span
            key={`${dataKey}-${m.key}`}
            aria-hidden="true"
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white motion-safe:animate-dot-pop"
            style={{
              left: `${x(m.t)}%`,
              top: `${y(m.value)}%`,
              background: markerColor,
              // Roughly when the wipe reaches it (the wipe is front-loaded, so this leads it).
              animationDelay: `${Math.round(x(m.t) * 2.6)}ms`,
            }}
          />
        ))}
        {ap &&
          series.map((s) => {
            const p = s.points[active ?? 0];
            return p ? (
              <span
                key={s.key}
                aria-hidden="true"
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                style={{ left: `${x(p.t)}%`, top: `${y(p.value)}%`, background: s.color }}
              />
            ) : null;
          })}

        {ap && (
          // Pinned to the top of the plot, beside the crosshair (never over the controls above).
          <div
            role="presentation"
            className={`${CHART_TOOLTIP_CLASS} top-0`}
            style={{
              left: `${x(ap.t)}%`,
              transform: x(ap.t) > 50 ? "translateX(calc(-100% - 0.5rem))" : "translateX(0.5rem)",
            }}
          >
            {/* The date, then a row per series with the legend's swatch (dashed for a comparison). */}
            <TipRows
              title={formatTime(ap.t)}
              rows={series.flatMap((s) => {
                const p = s.points[active ?? 0];
                return p
                  ? [
                      {
                        key: s.key,
                        label: s.label,
                        value: formatValue(p.value),
                        ...(s.dashed ? { dash: s.color } : { color: s.color }),
                      },
                    ]
                  : [];
              })}
            />
            {tipMarkers.map((m) => (
              <p key={m.key} className="mt-1.5 text-neutral-300">
                {m.label}
              </p>
            ))}
          </div>
        )}
      </div>

      <div
        aria-hidden="true"
        className="col-start-2 flex justify-between text-[0.6875rem] text-neutral-500"
      >
        {ticks.map((p) => (p ? <span key={p.t}>{formatTime(p.t)}</span> : null))}
      </div>

      <p id={descId} className="sr-only col-span-2">
        {first && last
          ? `From ${formatTime(first.t)} to ${formatTime(last.t)}: low ${formatValue(String(lo))}, high ${formatValue(String(hi))}, latest ${formatValue(last.value)}.${markers.length > 0 ? ` ${markers.length} marked points.` : ""} Use left and right arrow keys to read each day.`
          : ""}
      </p>
    </div>
  );
}

/**
 * An empty line chart's placeholder: the dashed grid and a ghost line in neutral, drawn at the
 * same height as the real chart so the card keeps its size. Decorative (aria-hidden); the card
 * lays its "No sales yet" message over it.
 */
export function LineChartGhost({ height = 140 }: { height?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5">
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="w-full overflow-visible"
        style={{ height }}
      >
        {[0, 50, 100].map((gy) => (
          <line
            key={gy}
            x1="0"
            x2="100"
            y1={gy}
            y2={gy}
            stroke="var(--color-chart-grid)"
            strokeWidth="1"
            strokeDasharray={CHART_DASH}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          d="M0 72 C 12 60, 20 44, 32 52 S 52 78, 64 50 S 86 22, 100 34"
          fill="none"
          stroke="var(--color-neutral-300)"
          strokeWidth="2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="flex justify-between">
        <span className="h-2 w-8 rounded-full bg-neutral-100" />
        <span className="h-2 w-8 rounded-full bg-neutral-100" />
        <span className="h-2 w-8 rounded-full bg-neutral-100" />
      </div>
    </div>
  );
}
