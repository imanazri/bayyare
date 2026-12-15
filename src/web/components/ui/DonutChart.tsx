import { Decimal, parseDecimal } from "@shared/money/decimal";
import { type ReactNode, useState } from "react";

/** One slice. `value` is a decimal string (geometry only); `detail` is what the legend row shows. */
export type DonutItem = {
  key: string;
  label: ReactNode;
  value: string;
  /** CSS colour for the slice and its legend swatch, e.g. "var(--color-brand-500)". */
  color: string;
  /** Right side of the legend row: amounts, share. */
  detail: ReactNode;
};

const R = 40;
const STROKE = 13;
const GAP = 1.2; // surface gap between slices, in path-length units (of 100)

/**
 * A donut with its legend beside it (under it in a narrow card). Slices are separated by a thin
 * surface gap; the centre holds a figure. Identity is never colour alone: every slice has a text
 * row in the legend with its values. Hovering a legend row highlights its slice (others fade:
 * colour only, nothing moves). Geometry uses floats; every number the user reads comes from
 * `detail` and `center`, formatted by the caller.
 */
export function DonutChart({
  items,
  center,
  label,
}: {
  items: readonly DonutItem[];
  center: ReactNode;
  /** Accessible name, e.g. "Gross sales by payment method". */
  label: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const total = items.reduce((t, i) => t.add(parseDecimal(i.value)), new Decimal(0));
  const shown = items.filter((i) => parseDecimal(i.value).gt(0));
  const gap = shown.length > 1 ? GAP : 0;

  let offset = 0;
  const slices = shown.map((i) => {
    const len = total.isZero() ? 0 : parseDecimal(i.value).div(total).mul(100).toNumber();
    const slice = { item: i, start: offset, len };
    offset += len;
    return slice;
  });

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @[22rem]:flex-row @[22rem]:items-center">
        <div className="relative size-36 shrink-0">
          <svg viewBox="0 0 100 100" role="img" aria-label={label} className="size-full -rotate-90">
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke="var(--color-neutral-100)"
              strokeWidth={STROKE}
            />
            {slices.map(({ item, start, len }) => (
              <circle
                key={item.key}
                cx="50"
                cy="50"
                r={R}
                fill="none"
                pathLength={100}
                stroke={item.color}
                strokeWidth={STROKE}
                strokeDasharray={`${Math.max(0, len - gap)} ${100 - Math.max(0, len - gap)}`}
                strokeDashoffset={-start}
                className={`transition-opacity ${active !== null && active !== item.key ? "opacity-25" : ""}`}
              />
            ))}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">{center}</div>
        </div>
        <ul className="flex w-full min-w-0 flex-col">
          {items.map((i) => (
            <li
              key={i.key}
              onPointerEnter={() => setActive(i.key)}
              onPointerLeave={() => setActive(null)}
              className="flex min-h-tap items-center justify-between gap-3 border-neutral-200 border-b-[0.5px] py-1.5 text-sm last:border-b-0"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-[3px]"
                  style={{ background: i.color }}
                />
                <span className="truncate">{i.label}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums">{i.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
