import type { ProductDto } from "@shared/schemas/product";

export type StockTone = "muted" | "normal" | "warning" | "danger";

/** "12 in stock", "Out of stock", "Oversold", "Not tracked", with the tone to show it in. */
export function stockLabel(p: Pick<ProductDto, "stockQty" | "lowStock">): {
  text: string;
  tone: StockTone;
} {
  if (p.stockQty === null) return { text: "Not tracked", tone: "muted" };
  if (p.stockQty < 0) return { text: "Oversold", tone: "danger" };
  if (p.stockQty === 0) return { text: "Out of stock", tone: "warning" };
  return {
    text: `${p.stockQty.toLocaleString()} in stock`,
    tone: p.lowStock ? "warning" : "normal",
  };
}

export const STOCK_TONE_CLASS: Record<StockTone, string> = {
  muted: "text-neutral-500",
  normal: "text-neutral-600",
  warning: "font-medium text-warning-800",
  danger: "font-medium text-danger-700",
};
