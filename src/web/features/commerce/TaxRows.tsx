import type { TaxRule } from "@shared/money/tax";
import type { TaxSettings } from "@shared/schemas/profile";
import { cn } from "@web/lib/utils";
import { money } from "./format";

/** The store's tax as a sale would charge it, or null when it's off or incomplete. */
export function activeTax(t: TaxSettings | null | undefined): (TaxRule & { name: string }) | null {
  return t?.enabled && t.name && t.rate
    ? { name: t.name, rate: t.rate, inclusive: t.inclusive }
    : null;
}

/** "SST 6%". */
export const taxLabel = (t: { name: string; rate: string }) => `${t.name} ${t.rate}%`;

/**
 * The receipt rows above a total. Tax added on top: Subtotal, then the tax. Tax included in
 * prices: one "Incl." row, since the prices the customer saw already add up to the total.
 * Renders nothing for a sale with no tax.
 */
export function TaxRows({
  subtotal,
  tax,
  currency,
  className,
  rowClassName,
}: {
  subtotal: string;
  tax: { name: string; rate: string; inclusive: boolean; amount: string } | null;
  currency: string;
  className?: string;
  rowClassName?: string;
}) {
  if (!tax) return null;
  const row = cn("flex items-baseline justify-between gap-3", rowClassName);
  return (
    <dl className={cn("flex flex-col gap-1 text-neutral-600 text-sm", className)}>
      {!tax.inclusive && (
        <div className={row}>
          <dt>Subtotal</dt>
          <dd className="tabular-nums">{money(subtotal, currency)}</dd>
        </div>
      )}
      <div className={row}>
        <dt className="min-w-0 [overflow-wrap:anywhere]">
          {tax.inclusive ? `Incl. ${taxLabel(tax)}` : taxLabel(tax)}
        </dt>
        <dd className="shrink-0 tabular-nums">{money(tax.amount, currency)}</dd>
      </div>
    </dl>
  );
}
