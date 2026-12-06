import type { InvoiceStatus } from "@shared/domain";

const styles: Record<InvoiceStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-neutral-100 text-neutral-700" },
  open: { label: "Open", className: "bg-blue-100 text-blue-900" },
  pending: { label: "Pending", className: "bg-amber-100 text-amber-900" },
  paid: { label: "Paid", className: "bg-green-100 text-green-900" },
  review: { label: "Needs review", className: "bg-orange-100 text-orange-900" },
  void: { label: "Void", className: "bg-neutral-200 text-neutral-600 line-through" },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const s = styles[status];
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 font-medium text-xs ${s.className}`}>
      {s.label}
    </span>
  );
}
