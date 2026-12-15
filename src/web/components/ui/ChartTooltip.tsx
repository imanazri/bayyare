import { CHART_DASH } from "./chart-style";

/** One series in a tooltip: its swatch (as in the legend), its name and its value. */
export type TipRow = {
  key: string;
  label: string;
  value: string;
  /** A fill class for a square swatch (bars), e.g. "bg-brand-500". */
  swatch?: string;
  /** A CSS colour for a square swatch (lines). */
  color?: string;
  /** A CSS colour for a dashed-line swatch (comparison lines). */
  dash?: string;
};

/** The chart tooltip's box: dark, roomy, a soft shadow; content from `TipRows`. */
export const CHART_TOOLTIP_CLASS =
  "pointer-events-none absolute z-10 w-max min-w-40 max-w-[16rem] rounded-card bg-ink px-3 py-2.5 text-white text-xs tabular-nums shadow-xl ring-1 ring-white/10";

/**
 * The tooltip body: the date, then one row per series with
 * the legend's swatch, name and value (values right-aligned so they line up).
 */
export function TipRows({ title, rows }: { title: string; rows: readonly TipRow[] }) {
  return (
    <>
      <p className="mb-2 border-white/15 border-b pb-2 font-medium text-neutral-300">{title}</p>
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-1.5">
        {rows.map((r) => (
          <div key={r.key} className="contents">
            {r.dash ? (
              <svg aria-hidden="true" width="10" height="4" className="shrink-0">
                <line
                  x1="0"
                  x2="10"
                  y1="2"
                  y2="2"
                  stroke={r.dash}
                  strokeWidth="1.5"
                  strokeDasharray={CHART_DASH}
                />
              </svg>
            ) : (
              // No swatch (a figure that isn't drawn, e.g. orders beside the sales bars): an
              // empty slot keeps the names aligned.
              <span
                aria-hidden="true"
                className={`size-2.5 rounded-[3px] ${r.swatch ?? ""}`}
                style={r.color ? { background: r.color } : undefined}
              />
            )}
            <span className="text-neutral-300">{r.label}</span>
            <span className="pl-3 text-right font-semibold text-sm text-white">{r.value}</span>
          </div>
        ))}
      </div>
    </>
  );
}
