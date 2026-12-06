import type { PaymentStatus } from "@shared/domain";
import type { PaymentDto } from "@shared/schemas/payment";
import { Card } from "@web/components/ui/Card";
import { formatDateTime, formatFiat } from "@web/components/ui/format";
import { ExplorerLink, UsdcAmount } from "./PaymentBits";
import { reasonLabel } from "./payment-labels";

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; className: string }> = {
  finalized: { label: "Settled", className: "bg-green-100 text-green-900" },
  pending: { label: "Confirming", className: "bg-amber-100 text-amber-900" },
  review: { label: "Needs review", className: "bg-orange-100 text-orange-900" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
};

/** On-chain settlements recorded against an invoice or bill (owner view). */
export function PaymentsList({ payments }: { payments: ReadonlyArray<PaymentDto> }) {
  if (payments.length === 0) return null;
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-semibold">Payments</h2>
      <ul className="divide-y divide-neutral-100">
        {payments.map((p) => (
          <PaymentRow key={p.id} payment={p} />
        ))}
      </ul>
    </Card>
  );
}

function PaymentRow({ payment: p }: { payment: PaymentDto }) {
  const s = PAYMENT_STATUS[p.status];
  return (
    <li className="flex flex-col gap-1 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
          <UsdcAmount amount={p.usdcAmount} network={p.network} />
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 font-medium text-xs ${s.className}`}>
          {s.label}
        </span>
      </div>
      {p.status === "review" && (
        <p className="text-orange-900">Needs review: {reasonLabel(p.reviewReason)}.</p>
      )}
      <p className="text-neutral-500">{formatDateTime(p.settledAt)}</p>
      <p className="text-neutral-600">
        {p.reportingValue && p.reportingCurrency ? (
          <>
            ≈ {formatFiat(p.reportingValue, p.reportingCurrency)} at settlement{" "}
            <span className="text-neutral-500 text-xs">(historical, indicative)</span>
          </>
        ) : (
          <span className="text-neutral-500">Reporting valuation unavailable</span>
        )}
      </p>
      <ExplorerLink signature={p.signature} url={p.explorerUrl} />
    </li>
  );
}
