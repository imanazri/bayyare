import { networkLabel } from "@web/components/ui/DevnetBadge";
import { formatFiat } from "@web/components/ui/format";

/** "10.0000" → "10", "7.5000" → "7.5". Display only. */
export function formatPercent(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

/** "2.5000" → "2.5" for quantities. */
export const formatQuantity = formatPercent;

type Line = { description: string; quantity: string; unitPrice: string; lineTotal: string };

export function ItemsTable({ items, currency }: { items: ReadonlyArray<Line>; currency: string }) {
  return (
    <ul className="divide-y divide-neutral-100">
      {items.map((item, i) => (
        // Public DTO items carry no id; order is stable.
        // biome-ignore lint/suspicious/noArrayIndexKey: read-only list in server order
        <li key={i} className="flex flex-wrap items-start justify-between gap-x-3 py-2 text-sm">
          <span className="min-w-0 flex-1 basis-40">
            <span className="block break-words">{item.description}</span>
            <span className="block text-neutral-500 text-xs tabular-nums">
              {formatQuantity(item.quantity)} × {formatFiat(item.unitPrice, currency)}
            </span>
          </span>
          <span className="ml-auto text-right tabular-nums [overflow-wrap:anywhere]">
            {formatFiat(item.lineTotal, currency)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export type TotalsView = {
  currency: string;
  subtotal: string;
  discountPercent: string;
  discountAmount: string;
  taxPercent: string;
  taxAmount: string;
  total: string;
};

export function TotalsTable({ totals, label = "Total" }: { totals: TotalsView; label?: string }) {
  const { currency } = totals;
  const hasDiscount = /[1-9]/.test(totals.discountPercent);
  const hasTax = /[1-9]/.test(totals.taxPercent);
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
      <dt className="text-neutral-600">Subtotal</dt>
      <dd className="text-right tabular-nums [overflow-wrap:anywhere]">
        {formatFiat(totals.subtotal, currency)}
      </dd>
      {hasDiscount && (
        <>
          <dt className="text-neutral-600">Discount ({formatPercent(totals.discountPercent)}%)</dt>
          <dd className="text-right tabular-nums [overflow-wrap:anywhere]">
            −{formatFiat(totals.discountAmount, currency)}
          </dd>
        </>
      )}
      {hasTax && (
        <>
          <dt className="text-neutral-600">Tax ({formatPercent(totals.taxPercent)}%)</dt>
          <dd className="text-right tabular-nums [overflow-wrap:anywhere]">
            {formatFiat(totals.taxAmount, currency)}
          </dd>
        </>
      )}
      <dt className="mt-1 border-neutral-200 border-t pt-2 font-semibold">{label}</dt>
      <dd className="mt-1 border-neutral-200 border-t pt-2 text-right font-semibold tabular-nums [overflow-wrap:anywhere]">
        {formatFiat(totals.total, currency)}
      </dd>
    </dl>
  );
}

/** Invoice amounts are fiat; settlement is USDC at a quote made at payment time. Never invent USDC. */
export function SettlementNote({ currency, network }: { currency: string; network: string }) {
  return (
    <p className="text-neutral-500 text-xs">
      Amounts are in {currency.toUpperCase()}. Payment settles in USDC on {networkLabel(network)} at
      a quote calculated when the payment is made.
    </p>
  );
}
