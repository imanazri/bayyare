import { parseDecimal } from "@shared/money/decimal";
import { type KeyboardEvent, type PointerEvent, useId, useRef, useState } from "react";
import { CHART_DASH } from "./chart-style";
import { tickIndices } from "./chart-ticks";

const W = 100;
const H = 32;
const PAD = 3; // keeps the 2 px stroke off the top and bottom edges

/**
 * One point. `value` is a decimal string (geometry only); `title` and `text` are what the tooltip
 * reads; `tick` is its short x-axis label (e.g. "Dec 9"), shown for 3–4 evenly spaced points.
 */
export type SparkPoint = { key: string; value: string; title: string; text: string; tick?: string };

/**
 * A tiny trend line under a stat tile's number. No y-axis; when the points carry a `tick`, an
 * x-axis row labels three days: the first, the middle and the last. Hover or focus (then ←/→) shows a dot and a tooltip for the day under the pointer.
 * Fewer than two points draws a dashed baseline so the tiles keep one height.
 */
export function Sparkline({
  points,
  label,
  color = "var(--color-chart-1)",
  areaColor,
}: {
  points: readonly SparkPoint[];
  /** Accessible name, e.g. "Gross sales per day". */
  label: string;
  /** The line (and hover dot). */
  color?: string;
  /** A separate fill under the line, e.g. the brand lime under a darker lime line. */
  areaColor?: string;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const gradientId = useId();

  const nums = points.map((p) => parseDecimal(p.value).toNumber());
  const max = Math.max(0, ...nums);
  const min = Math.min(0, ...nums);
  const span = max - min || 1;
  const last = points.length - 1;
  const x = (i: number) => (last > 0 ? (i / last) * W : 0);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const line = nums.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(v)}`).join(" ");

  if (points.length < 2) {
    return (
      <>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="block h-10 w-full"
        >
          <line
            x1="0"
            x2={W}
            y1={H - PAD}
            y2={H - PAD}
            stroke="var(--color-chart-grid)"
            strokeWidth="1.5"
            strokeDasharray={CHART_DASH}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <SparkAxis points={points} />
      </>
    );
  }

  function nearest(clientX: number): number | null {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const share = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return Math.round(share * last);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.min(last, Math.max(0, (i ?? last) + step)));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : last);
    } else if (e.key === "Escape") setActive(null);
  }

  const ap = active === null ? undefined : points[active];
  const av = active === null ? undefined : nums[active];
  const ax = active === null ? 0 : (x(active) / W) * 100;

  return (
    <>
      <div
        ref={plotRef}
        role="img"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: ←/→ read each day, so the chart takes focus
        tabIndex={0}
        aria-label={label}
        onPointerMove={(e: PointerEvent) => setActive(nearest(e.clientX))}
        onPointerDown={(e: PointerEvent) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? last)}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        className="relative h-10 touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-4"
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={areaColor ?? color}
                stopOpacity={areaColor ? 0.6 : 0.16}
              />
              <stop offset="100%" stopColor={areaColor ?? color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${gradientId})`} />
          {ap && (
            <line
              x1={x(active ?? 0)}
              x2={x(active ?? 0)}
              y1="0"
              y2={H}
              stroke="var(--color-neutral-400)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {ap && av !== undefined && (
          <>
            {/* HTML so the dot stays round at any aspect ratio. */}
            <span
              aria-hidden="true"
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
              style={{ left: `${ax}%`, top: `${(y(av) / H) * 100}%`, background: color }}
            />
            <div
              role="presentation"
              className="pointer-events-none absolute bottom-full z-10 mb-2 w-max max-w-[14rem] rounded-control bg-ink px-2.5 py-1.5 text-white text-xs tabular-nums shadow-lg"
              style={{
                left: `${ax}%`,
                transform: ax > 50 ? "translateX(calc(-100% + 0.5rem))" : "translateX(-0.5rem)",
              }}
            >
              <p className="text-neutral-300">{ap.title}</p>
              <p>{ap.text}</p>
            </div>
          </>
        )}
      </div>
      <SparkAxis points={points} />
      {/* Outside the role="img" box, whose children screen readers skip. */}
      <p className="sr-only" aria-live="polite">
        {ap ? `${ap.title}: ${ap.text}` : ""}
      </p>
    </>
  );
}

/**
 * The x-axis row: three labels (first, middle, last). The first sits flush left and the last flush
 * right so neither spills past the tile; the middle is centred on its point. Decorative: the
 * tooltip and the accessible name carry the dates.
 */
function SparkAxis({ points }: { points: readonly SparkPoint[] }) {
  if (!points.some((p) => p.tick)) return null;
  const last = points.length - 1;
  return (
    <div
      aria-hidden="true"
      className="relative mt-1.5 h-4 text-[11px] text-neutral-500 tabular-nums"
    >
      {tickIndices(points.length, 3).map((i) => {
        const left = last > 0 ? (i / last) * 100 : 0;
        const align =
          i === 0 ? "translate-x-0" : i === last ? "-translate-x-full" : "-translate-x-1/2";
        return (
          <span
            key={points[i]?.key ?? i}
            className={`absolute top-0 whitespace-nowrap ${align}`}
            style={{ left: `${left}%` }}
          >
            {points[i]?.tick}
          </span>
        );
      })}
    </div>
  );
}
