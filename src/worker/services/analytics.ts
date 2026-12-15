// Sales analytics for the Overview: paid sales for a period in the merchant's base currency, summed
// with decimal.js. Sales in another currency are converted at CoinGecko's current fiat rate
// (indicative, decisions.md 2026-12-15); one with no rate is left out and listed. Revenue is before
// tax (tax is its own total), except the payment breakdowns, which count what customers paid.
import { type PayAsset, SaleChannel } from "@shared/domain";
import { baseUnitsToDecimalString } from "@shared/money/asset";
import { Decimal, parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";
import type { AnalyticsQuery, AnalyticsResponse } from "@shared/schemas/analytics";
import type { NhostClient } from "../adapters/nhost/client";
import { listTrackedProducts } from "../adapters/nhost/products";
import { listPaidSales, type PaidSaleRecord, paidSaleTotals } from "../adapters/nhost/sales";
import type { AuthedUser } from "../env";
import { allInOrder } from "../lib/parallel";
import { withDb } from "./db";
import { getFiatRates, type MarketDeps } from "./market";
import { isLowStock } from "./products";
import { loadOwnProfile } from "./profile";
import { dayRange } from "./sales";

/** Paid sales summed per request. Past this the response says `truncated`. */
export const ANALYTICS_ROW_CAP = 5000;
const TOP_PRODUCTS = 5;
const LOW_STOCK_ROWS = 10;
const DAY_MS = 86_400_000;

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** A sale's money in another currency, at `rate` (full precision; reports round at the end). */
function convertSale(s: PaidSaleRecord, rate: Decimal): PaidSaleRecord {
  const at = (v: string) => parseDecimal(v).mul(rate).toFixed();
  return {
    ...s,
    total: at(s.total),
    taxAmount: at(s.taxAmount),
    items: s.items.map((i) => ({ ...i, lineTotal: at(i.lineTotal) })),
  };
}

/** A sale's revenue before tax: its total less the tax in it. */
const beforeTax = (s: { total: string; taxAmount: string }) =>
  parseDecimal(s.total).sub(parseDecimal(s.taxAmount));

/** Count, totals and tax of the sales in `currency`: what `paidSaleTotals` sums in Postgres. */
function baseCurrencyTotals(
  list: PaidSaleRecord[],
  currency: string,
): { count: number; sum: string; tax: string } {
  let count = 0;
  let sum = new Decimal(0);
  let tax = new Decimal(0);
  for (const s of list) {
    if (s.currency !== currency) continue;
    count += 1;
    sum = sum.add(parseDecimal(s.total));
    tax = tax.add(parseDecimal(s.taxAmount));
  }
  return { count, sum: sum.toFixed(), tax: tax.toFixed() };
}

export async function getAnalytics(
  db: NhostClient,
  market: MarketDeps,
  user: AuthedUser,
  query: AnalyticsQuery,
): Promise<AnalyticsResponse> {
  const { fromIso, toIso } = dayRange(query.from, query.to);
  const days = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);
  const prevFrom = isoDay(Date.parse(fromIso) - days * DAY_MS);
  const prevTo = isoDay(Date.parse(fromIso) - DAY_MS);
  const prevRange = dayRange(prevFrom, prevTo);

  // One round trip: the profile (for the base currency) alongside the rows, which don't need it.
  const [profile, rows, prevRows, tracked] = await withDb(() =>
    allInOrder([
      loadOwnProfile(db, user.userId),
      listPaidSales(db, user.userId, fromIso, toIso, ANALYTICS_ROW_CAP + 1),
      listPaidSales(db, user.userId, prevRange.fromIso, prevRange.toIso, ANALYTICS_ROW_CAP + 1),
      listTrackedProducts(db, user.userId, 2000),
    ] as const),
  );
  const currency = profile.reportingCurrency;
  const truncated = rows.length > ANALYTICS_ROW_CAP;
  const all = truncated ? rows.slice(0, ANALYTICS_ROW_CAP) : rows;
  const prevComplete = prevRows.length <= ANALYTICS_ROW_CAP;
  // The previous period's base-currency totals: from its rows when they're all here (the usual
  // case), else exact from a Postgres aggregate (a second round trip, past the row cap only).
  const previous = prevComplete
    ? baseCurrencyTotals(prevRows, currency)
    : await withDb(() =>
        paidSaleTotals(db, user.userId, currency, prevRange.fromIso, prevRange.toIso),
      );

  // Sales in other currencies, converted into the base currency. Only fetched when there are some.
  const foreign = (list: PaidSaleRecord[]) =>
    list.filter((s) => s.currency !== currency).map((s) => s.currency);
  const fx = await getFiatRates(market, currency, [
    ...foreign(all),
    ...(prevComplete ? foreign(prevRows) : []),
  ]);
  const converted = new Map<string, { rate: Decimal; orders: number }>();
  const missing = new Set<string>();
  const inBase = (list: PaidSaleRecord[], count: boolean) =>
    list.flatMap((s) => {
      if (s.currency === currency) return [s];
      const rate = fx.rates.get(s.currency);
      if (count) {
        if (!rate) missing.add(s.currency);
        else
          converted.set(s.currency, { rate, orders: (converted.get(s.currency)?.orders ?? 0) + 1 });
      }
      return rate ? [convertSale(s, rate)] : [];
    });
  const sales = inBase(all, true);
  const prevSales = prevComplete ? inBase(prevRows, false) : [];
  // The previous period's base-currency part comes from the aggregate (exact past the row cap);
  // its converted part from the rows, when they're complete. (Converted sales keep their own code.)
  const prevConverted = prevSales.filter((s) => s.currency !== currency);

  let gross = new Decimal(0);
  let taxTotal = new Decimal(0);
  let units = 0;
  type Day = { gross: Decimal; orders: number; units: number };
  const emptyDays = (start: string, end: string) => {
    const m = new Map<string, Day>();
    for (let t = Date.parse(start); t < Date.parse(end); t += DAY_MS) {
      m.set(isoDay(t), { gross: new Decimal(0), orders: 0, units: 0 });
    }
    return m;
  };
  const addToDay = (days: Map<string, Day>, s: (typeof rows)[number]) => {
    const day = days.get(s.occurredAt.slice(0, 10));
    if (!day) return;
    day.gross = day.gross.add(beforeTax(s));
    day.orders += 1;
    day.units += s.items.reduce((n, i) => n + i.qty, 0);
  };
  const daily = emptyDays(fromIso, toIso);
  // The previous period's days, for comparison series; dropped when it's past the row cap.
  const prevDaily = emptyDays(prevRange.fromIso, prevRange.toIso);
  for (const s of prevSales) addToDay(prevDaily, s);
  const byChannel = new Map<SaleChannel, { gross: Decimal; orders: number }>();
  const byAsset = new Map<PayAsset, { units: bigint; gross: Decimal; orders: number }>();
  const products = new Map<
    string,
    { productId: string | null; name: string; units: number; gross: Decimal }
  >();

  for (const s of sales) {
    // What the customer paid (tax included) for the payment breakdowns; before tax elsewhere.
    const total = parseDecimal(s.total);
    gross = gross.add(beforeTax(s));
    taxTotal = taxTotal.add(parseDecimal(s.taxAmount));
    addToDay(daily, s);
    const ch = byChannel.get(s.channel) ?? { gross: new Decimal(0), orders: 0 };
    ch.gross = ch.gross.add(total);
    ch.orders += 1;
    byChannel.set(s.channel, ch);

    const assets = new Set<PayAsset>();
    for (const p of s.payments) {
      const a = byAsset.get(p.asset) ?? { units: 0n, gross: new Decimal(0), orders: 0 };
      a.units += p.amountBaseUnits;
      if (!assets.has(p.asset)) {
        a.gross = a.gross.add(total);
        a.orders += 1;
        assets.add(p.asset);
      }
      byAsset.set(p.asset, a);
    }

    // Lines that include the tax are scaled down to their share of the subtotal, so product
    // revenue is before tax like the totals. (Lines a tax is added to are before tax already.)
    const lineShare = s.taxInclusive && total.gt(0) ? beforeTax(s).div(total) : null;
    for (const i of s.items) {
      units += i.qty;
      const key = i.productId ?? `custom:${i.name.toLowerCase()}`;
      const row = products.get(key) ?? {
        productId: i.productId,
        name: i.name,
        units: 0,
        gross: new Decimal(0),
      };
      row.units += i.qty;
      const line = parseDecimal(i.lineTotal);
      row.gross = row.gross.add(lineShare ? line.mul(lineShare) : line);
      products.set(key, row);
    }
  }

  const fmt = (d: Decimal) => formatFiatAmount(d, currency);
  return {
    currency,
    from: query.from,
    to: query.to,
    totals: {
      gross: fmt(gross),
      tax: fmt(taxTotal),
      orders: sales.length,
      averageOrder: sales.length ? fmt(gross.div(sales.length)) : fmt(new Decimal(0)),
      units,
    },
    previous: {
      gross: fmt(
        prevConverted.reduce(
          (sum, s) => sum.add(beforeTax(s)),
          parseDecimal(previous.sum).sub(parseDecimal(previous.tax)),
        ),
      ),
      orders: previous.count + prevConverted.length,
    },
    daily: [...daily].map(([date, d]) => ({
      date,
      gross: fmt(d.gross),
      orders: d.orders,
      units: d.units,
    })),
    previousDaily: prevComplete
      ? [...prevDaily]
          .slice(0, daily.size)
          .map(([date, d]) => ({ date, gross: fmt(d.gross), orders: d.orders, units: d.units }))
      : [],
    byChannel: SaleChannel.flatMap((channel) => {
      const c = byChannel.get(channel);
      return c ? [{ channel, gross: fmt(c.gross), orders: c.orders }] : [];
    }).sort((a, b) => parseDecimal(b.gross).cmp(parseDecimal(a.gross))),
    byAsset: [...byAsset]
      .map(([asset, a]) => ({
        asset,
        amount: baseUnitsToDecimalString(a.units, asset),
        gross: fmt(a.gross),
        orders: a.orders,
      }))
      .sort((a, b) => parseDecimal(b.gross).cmp(parseDecimal(a.gross))),
    topProducts: [...products.values()]
      .sort((a, b) => b.gross.cmp(a.gross) || b.units - a.units)
      .slice(0, TOP_PRODUCTS)
      .map((p) => ({ productId: p.productId, name: p.name, units: p.units, gross: fmt(p.gross) })),
    productSales: [...products.values()].flatMap((p) =>
      p.productId ? [{ productId: p.productId, units: p.units, gross: fmt(p.gross) }] : [],
    ),
    lowStock: tracked
      .filter(isLowStock)
      .slice(0, LOW_STOCK_ROWS)
      .map((p) => ({
        id: p.id,
        name: p.name,
        stockQty: p.stockQty ?? 0,
        lowStockAt: p.lowStockAt,
      })),
    converted: [...converted]
      .map(([code, c]) => ({
        currency: code,
        rate: c.rate.toSignificantDigits(6).toFixed(),
        orders: c.orders,
      }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    ratesAt: converted.size > 0 ? fx.at : null,
    otherCurrencies: [...missing].sort(),
    truncated,
  };
}
