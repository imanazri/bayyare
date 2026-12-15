/**
 * One dash pattern and one hatch for every chart, so dashed and striped marks look the same in
 * the line charts, the column charts, the supplier bars and the legends.
 */

/** Every dashed chart line: 3 px dash, 3 px gap (SVG `stroke-dasharray`). */
export const CHART_DASH = "3 3";

/** The same dash as a 1 px CSS background, for HTML lines (the column charts' zero line). */
export const CHART_DASH_LINE =
  "bg-[repeating-linear-gradient(to_right,var(--color-chart-grid)_0_3px,transparent_3px_6px)]";

/** Diagonal hatch for decorative ghost marks (empty charts). */
export const CHART_GHOST_HATCH =
  "bg-[repeating-linear-gradient(135deg,var(--color-neutral-300)_0_1.5px,transparent_1.5px_6px)]";
