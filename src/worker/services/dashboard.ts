// Home dashboard — PLAN §7, Phase 3. Income/expense come ONLY from verified invoice/bill
// settlements, valued at settlement time (never recomputed). Wallet value and outstanding totals
// in the reporting currency are live and indicative. Top-ups and transfers never count.
import { Decimal, parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";
import { usdcBaseUnitsToDecimalString } from "@shared/money/usdc";
import type { DashboardDto, OutstandingSummary, ReportedTotal } from "@shared/schemas/dashboard";
import type { NhostClient } from "../adapters/nhost/client";
import { type DashboardRaw, loadDashboard } from "../adapters/nhost/dashboard";
import { getWalletBalances, type SolanaRpc } from "../adapters/solana/rpc";
import { withDb } from "./db";
import { getUsdcReferencePrices, type MarketDeps } from "./market";
import { loadOwnProfile } from "./profile";
import { explorerUrl } from "./solana-tx";

export type DashboardDeps = {
  db: NhostClient;
  market: MarketDeps;
  rpc: SolanaRpc;
  network: string;
  usdcMint: string;
  now?: () => Date;
};

const LAMPORTS_PER_SOL = new Decimal(1_000_000_000);

function reported(
  sum: string | null,
  count: number,
  unvalued: number,
  currency: string,
): ReportedTotal {
  return { total: formatFiatAmount(parseDecimal(sum ?? "0"), currency), count, unvalued };
}

function outstanding(
  open: DashboardRaw["open"],
  today: string,
  prices: Record<string, string> | null,
  reporting: string,
): OutstandingSummary {
  const by = new Map<string, { total: Decimal; count: number }>();
  let overdue = 0;
  for (const o of open) {
    const cur = by.get(o.currency) ?? { total: new Decimal(0), count: 0 };
    by.set(o.currency, { total: cur.total.add(parseDecimal(o.total)), count: cur.count + 1 });
    if (o.dueDate < today) overdue++;
  }
  const byCurrency = [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, v]) => ({
      currency,
      total: formatFiatAmount(v.total, currency),
      count: v.count,
    }));

  let indicativeTotal: string | null = null;
  const repPrice = prices?.[reporting];
  if (prices && repPrice) {
    let sum = new Decimal(0);
    let complete = true;
    for (const [currency, v] of by) {
      const p = prices[currency];
      if (!p) {
        complete = false;
        break;
      }
      // amount in currency → USDC → reporting currency (reference prices, indicative only)
      sum = sum.add(v.total.div(parseDecimal(p)).mul(parseDecimal(repPrice)));
    }
    if (complete) indicativeTotal = formatFiatAmount(sum, reporting);
  }
  return { count: open.length, overdue, byCurrency, indicativeTotal };
}

export async function getDashboard(deps: DashboardDeps, userId: string): Promise<DashboardDto> {
  const profile = await loadOwnProfile(deps.db, userId);
  const reporting = profile.reportingCurrency;
  const raw = await withDb(() => loadDashboard(deps.db, userId, reporting));

  const currencies = [...new Set([reporting, ...raw.open.map((o) => o.currency)])].slice(0, 19);
  const [prices, balances] = await Promise.all([
    getUsdcReferencePrices(deps.market, currencies).catch((err: unknown) => {
      console.warn("dashboard: prices unavailable:", (err as Error).message);
      return null;
    }),
    profile.walletAddress
      ? getWalletBalances(deps.rpc, profile.walletAddress, deps.usdcMint).catch((err: unknown) => {
          console.warn("dashboard: balance unavailable:", (err as Error).message);
          return null;
        })
      : Promise.resolve(null),
  ]);

  const usdc = balances ? usdcBaseUnitsToDecimalString(balances.tokenBaseUnits) : null;
  const repPrice = prices?.prices[reporting];
  const today = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
  const open = (d: "RECEIVABLE" | "PAYABLE") => raw.open.filter((o) => o.direction === d);

  return {
    reportingCurrency: reporting,
    wallet: profile.walletAddress
      ? {
          address: profile.walletAddress,
          network: deps.network,
          usdc,
          sol: balances
            ? new Decimal(balances.lamports.toString()).div(LAMPORTS_PER_SOL).toFixed()
            : null,
          indicativeValue:
            usdc !== null && repPrice
              ? formatFiatAmount(parseDecimal(usdc).mul(parseDecimal(repPrice)), reporting)
              : null,
          priceAsOf: prices?.sourceUpdatedAt ?? null,
        }
      : null,
    income: reported(raw.income.sum, raw.income.count, raw.incomeUnvalued, reporting),
    expense: reported(raw.expense.sum, raw.expense.count, raw.expenseUnvalued, reporting),
    receivables: outstanding(open("RECEIVABLE"), today, prices?.prices ?? null, reporting),
    payables: outstanding(open("PAYABLE"), today, prices?.prices ?? null, reporting),
    needsReview: raw.needsReview,
    recent: raw.recent.map((p) => ({
      id: p.id,
      type: p.type,
      status: p.status,
      reviewReason: p.reviewReason,
      direction: p.type === "INVOICE_RECEIPT" ? "in" : "out",
      usdcAmount: usdcBaseUnitsToDecimalString(BigInt(p.baseUnits)),
      network: p.network,
      counterparty:
        p.invoice?.contactName ?? (p.type === "INVOICE_RECEIPT" ? p.sender : p.recipient),
      invoiceId: p.invoice?.id ?? null,
      invoiceNumber: p.invoice?.invoiceNumber ?? null,
      settledAt: p.settledAt,
      signature: p.signature,
      explorerUrl: explorerUrl(p.signature, p.network),
      reportingValue: p.reportingValue,
      reportingCurrency: p.reportingCurrency,
    })),
  };
}
