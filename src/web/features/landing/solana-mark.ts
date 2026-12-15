// The Solana mark (as in public/tokens/solana.svg), for the landing's painted props.

// The three bars in a 24-unit box; they span x 3–21 and y 4.45–19.32.
const BARS = [
  "M18.413 7.902a.62.62 0 0 1-.411.163H3.58c-.512 0-.77-.585-.416-.928l2.369-2.284a.6.6 0 0 1 .41-.169H20.42c.517 0 .77.59.41.935z",
  "M18.413 19.158a.62.62 0 0 1-.411.158H3.58c-.512 0-.77-.58-.416-.923l2.369-2.29a.6.6 0 0 1 .41-.163H20.42c.517 0 .77.586.41.928z",
  "M18.413 10.473a.62.62 0 0 0-.411-.158H3.58c-.512 0-.77.58-.416.923l2.369 2.29c.111.103.257.16.41.163H20.42c.517 0 .77-.586.41-.928z",
] as const;
const BOX = { x: 3, y: 4.45, w: 18, h: 14.87 } as const;

/**
 * Paint the mark in Solana's purple-to-green with its left edge at `x`, centred on `cy`, `h` tall.
 * `stretch` > 1 paints it that much taller than its true shape. Returns its painted width.
 */
export function drawSolanaMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  cy: number,
  h: number,
  stretch = 1,
): number {
  const sy = h / BOX.h;
  const sx = sy / stretch;
  ctx.save();
  ctx.translate(x - BOX.x * sx, cy - (BOX.y + BOX.h / 2) * sy);
  ctx.scale(sx, sy);
  const g = ctx.createLinearGradient(BOX.x, BOX.y + BOX.h, BOX.x + BOX.w, BOX.y);
  g.addColorStop(0, "#9945ff");
  g.addColorStop(1, "#14f195");
  ctx.fillStyle = g;
  for (const d of BARS) ctx.fill(new Path2D(d));
  ctx.restore();
  return BOX.w * sx;
}
