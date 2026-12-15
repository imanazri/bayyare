// CSV export of the merchant's records for their accountant. Records only: the tax each sale
// charged at the store's own rate, no filing and no compliance claims. Values are the ones frozen at
// the sale and at settlement.
import { baseUnitsToDecimalString } from "@shared/money/asset";
import { parseDecimal } from "@shared/money/decimal";
import { tokenBaseUnitsToDecimalString } from "@shared/money/swap";
import { formatTaxRate } from "@shared/money/tax";
import type { ExportFile, ExportQuery } from "@shared/schemas/export";
import { SWAP_TOKENS } from "@shared/swap-tokens";
import type { NhostClient } from "../adapters/nhost/client";
import { listAllProducts } from "../adapters/nhost/products";
import {
  type ExportPaymentRecord,
  listPaymentsForExport,
  listSalesForExport,
  type SaleRecord,
} from "../adapters/nhost/sales";
import { type CsvColumn, toCsv } from "../lib/csv";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { formatPrice } from "./products";
import { dayRange, saleNumber } from "./sales";
import { explorerUrl } from "./solana-pay";

export const EXPORT_ROW_LIMIT = 10_000;

const t = (header: string): CsvColumn => ({ header, kind: "text" });
const v = (header: string): CsvColumn => ({ header, kind: "value" });

const CHANNEL: Record<SaleRecord["channel"], string> = {
  solana_qr: "Solana QR",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

function tooLarge(): never {
  throw new AppError(
    413,
    "export_too_large",
    `More than ${EXPORT_ROW_LIMIT.toLocaleString("en")} records in this period. Choose a shorter date range.`,
  );
}

function salesCsv(rows: SaleRecord[]): string {
  const columns = [
    t("Sale"),
    v("Date (UTC)"),
    v("Paid at (UTC)"),
    t("Channel"),
    t("Status"),
    t("Review reason"),
    t("Currency"),
    v("Subtotal"),
    t("Tax name"),
    v("Tax rate (%)"),
    t("Tax included in prices"),
    v("Tax"),
    v("Total"),
    t("Tax registration no."),
    v("Units"),
    t("Paid in"),
    v("Amount received"),
    v("Value at settlement (indicative)"),
    t("Note"),
  ];
  return toCsv(
    columns,
    rows.map((s) => {
      const tax = s.tax;
      const subtotal = tax
        ? parseDecimal(s.total).sub(parseDecimal(tax.amount)).toFixed()
        : s.total;
      const paid = s.payments.filter((p) => p.status === "finalized");
      const asset = paid[0]?.asset ?? null;
      const received = asset
        ? baseUnitsToDecimalString(
            paid.filter((p) => p.asset === asset).reduce((n, p) => n + p.amountBaseUnits, 0n),
            asset,
          )
        : null;
      const value =
        paid.length === 1 && paid[0]?.valueAmount !== null ? (paid[0]?.valueAmount ?? null) : null;
      return [
        saleNumber(s.seq),
        s.occurredAt,
        s.paidAt,
        CHANNEL[s.channel],
        s.status,
        s.reviewReason,
        s.currency.toUpperCase(),
        formatPrice(subtotal, s.currency),
        tax?.name ?? null,
        tax ? formatTaxRate(tax.rate) : null,
        tax ? (tax.inclusive ? "Yes" : "No") : null,
        formatPrice(tax?.amount ?? "0", s.currency),
        formatPrice(s.total, s.currency),
        tax?.registrationNo ?? null,
        String(s.items.reduce((n, i) => n + i.qty, 0)),
        asset,
        received,
        value,
        s.note,
      ];
    }),
  );
}

function itemsCsv(rows: SaleRecord[]): string {
  const columns = [
    t("Sale"),
    v("Date (UTC)"),
    t("Status"),
    v("Line"),
    t("SKU"),
    t("Item"),
    v("Quantity"),
    v("Unit price"),
    v("Line total"),
    t("Currency"),
  ];
  return toCsv(
    columns,
    rows.flatMap((s) =>
      s.items.map((i) => [
        saleNumber(s.seq),
        s.occurredAt,
        s.status,
        String(i.position),
        i.sku,
        i.name,
        String(i.qty),
        formatPrice(i.unitPrice, s.currency),
        formatPrice(i.lineTotal, s.currency),
        s.currency.toUpperCase(),
      ]),
    ),
  );
}

function paymentsCsv(rows: ExportPaymentRecord[], network: string): string {
  const columns = [
    v("Recorded at (UTC)"),
    v("Block time (UTC)"),
    t("Sale"),
    t("Status"),
    t("Review reason"),
    t("Asset"),
    v("Amount"),
    t("Token mint"),
    t("Paid with token"),
    v("Paid token amount"),
    t("Paid token mint"),
    t("Network"),
    t("Payer wallet"),
    t("Signature"),
    t("Explorer URL"),
    t("Value currency"),
    v("Asset price (value currency)"),
    v("Value at settlement (indicative)"),
    v("Valued at (UTC)"),
  ];
  return toCsv(
    columns,
    rows.map((p) => [
      p.createdAt,
      p.blockTime,
      saleNumber(p.saleSeq),
      p.status,
      p.reviewReason,
      p.asset,
      baseUnitsToDecimalString(p.amountBaseUnits, p.asset),
      p.mint,
      // A swap payment: the token the customer spent, swapped into the exact USDC above.
      p.paidWith?.token,
      p.paidWith?.baseUnits != null
        ? tokenBaseUnitsToDecimalString(
            p.paidWith.baseUnits,
            SWAP_TOKENS[p.paidWith.token].decimals,
          )
        : null,
      p.paidWith?.mint,
      network,
      p.payerWallet,
      p.signature,
      explorerUrl(p.signature, network),
      p.valueCurrency?.toUpperCase(),
      p.valuePrice,
      p.valueAmount && p.valueCurrency ? formatPrice(p.valueAmount, p.valueCurrency) : null,
      p.valueAt,
    ]),
  );
}

async function productsCsv(db: NhostClient, ownerUserId: string): Promise<string> {
  const rows = await withDb(() => listAllProducts(db, ownerUserId, EXPORT_ROW_LIMIT + 1));
  if (rows.length > EXPORT_ROW_LIMIT) tooLarge();
  const columns = [
    t("Name"),
    t("SKU"),
    v("Price"),
    t("Currency"),
    v("Stock"),
    v("Low stock at"),
    t("Archived"),
    v("Created at (UTC)"),
    v("Updated at (UTC)"),
  ];
  return toCsv(
    columns,
    rows.map((p) => [
      p.name,
      p.sku,
      formatPrice(p.unitPrice, p.currency),
      p.currency.toUpperCase(),
      p.stockQty === null ? null : String(p.stockQty),
      p.lowStockAt === null ? null : String(p.lowStockAt),
      p.archivedAt ? "Yes" : "No",
      p.createdAt,
      p.updatedAt,
    ]),
  );
}

export async function buildExport(
  db: NhostClient,
  ownerUserId: string,
  file: ExportFile,
  range: ExportQuery,
  network: string,
): Promise<string> {
  if (file === "products") return productsCsv(db, ownerUserId);
  const { fromIso, toIso } = dayRange(range.from, range.to);
  if (file === "payments") {
    const rows = await withDb(() =>
      listPaymentsForExport(db, ownerUserId, fromIso, toIso, EXPORT_ROW_LIMIT + 1),
    );
    if (rows.length > EXPORT_ROW_LIMIT) tooLarge();
    return paymentsCsv(rows, network);
  }
  const sales = await withDb(() =>
    listSalesForExport(db, ownerUserId, fromIso, toIso, EXPORT_ROW_LIMIT + 1),
  );
  if (sales.length > EXPORT_ROW_LIMIT) tooLarge();
  if (file === "items") {
    if (sales.reduce((n, s) => n + s.items.length, 0) > EXPORT_ROW_LIMIT) tooLarge();
    return itemsCsv(sales);
  }
  return salesCsv(sales);
}
