import { useMemo } from "react";
import { qrMatrix } from "./qr-matrix";

/**
 * A square-module QR as one SVG path (crisp at any size, fills its box). For the site's own
 * address only: the landing never draws a payment request.
 */
export function QrSvg({
  value,
  label,
  color = "currentColor",
  className,
}: {
  value: string;
  label: string;
  color?: string;
  className?: string;
}) {
  const { n, d } = useMemo(() => {
    const m = qrMatrix(value);
    let path = "";
    m.forEach((row, r) => {
      row.forEach((dark, c) => {
        if (dark) path += `M${c} ${r}h1v1h-1z`;
      });
    });
    return { n: m.length, d: path };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <path d={d} fill={color} />
    </svg>
  );
}
