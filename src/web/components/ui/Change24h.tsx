import { type Decimal, parseDecimal } from "@shared/money/decimal";

/**
 * CoinGecko's 24 h change of a USDC price, signed, two decimals: "+0.31%", "−0.02%". Sign and
 * word carry the meaning (screen readers hear "up 0.31% in 24 hours"); colour only echoes it.
 */
export function Change24h({
  value,
  className = "text-xs",
}: {
  value: string | null;
  /** Size/weight classes; defaults to 12 px. */
  className?: string;
}) {
  const muted = "text-neutral-500";
  let d: Decimal | null = null;
  try {
    d = value === null ? null : parseDecimal(value);
  } catch {
    d = null;
  }
  if (d === null) return <span className={`${className} ${muted}`}>—</span>;
  const shown = d.abs().toFixed(2);
  const flat = shown === "0.00";
  const up = !flat && d.isPositive();
  const tone = flat ? muted : up ? "text-success-700" : "text-danger-700";
  return (
    <span className={`${className} tabular-nums ${tone}`}>
      <span aria-hidden="true">{flat ? "" : up ? "+" : "−"}</span>
      {shown}%
      <span className="sr-only">{flat ? " unchanged" : up ? " up" : " down"} in 24 hours</span>
    </span>
  );
}
