import type { SaleChannel, SaleStatus } from "@shared/domain";
import { Badge, type BadgeTone } from "./Badge";

type Style = { label: string; tone: BadgeTone };

export const SALE_STATUS: Record<SaleStatus, Style> = {
  awaiting_payment: { label: "Awaiting payment", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  expired: { label: "Expired", tone: "neutral" },
  void: { label: "Void", tone: "neutral" },
  review: { label: "Needs review", tone: "review" },
};

export const SALE_CHANNEL: Record<SaleChannel, string> = {
  solana_qr: "Solana QR",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  const s = SALE_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
