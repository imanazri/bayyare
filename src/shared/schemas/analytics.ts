import { z } from "zod";
import type { PayAsset, SaleChannel } from "../domain";
import { isoDate } from "./common";

/** GET /api/analytics?from&to — inclusive UTC calendar dates, at most a year and a bit. */
export const analyticsQuery = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, {
    message: "The start date can't be after the end date",
    path: ["to"],
  })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 400 * 86_400_000, {
    message: "Choose a range of at most 400 days",
    path: ["from"],
  });
export type AnalyticsQuery = z.infer<typeof analyticsQuery>;

/**
 * Sales performance for a period, in the merchant's base currency. Only paid sales count.
 * Sales in another currency are converted at CoinGecko's current fiat rate (indicative, listed in
 * `converted`); one with no fresh rate is left out and listed in `otherCurrencies`.
 */
export type AnalyticsResponse = {
  currency: string;
  from: string;
  to: string;
  totals: {
    /** Sum of paid sales before tax (fiat decimal string). Every `gross` here excludes tax,
     *  except the payment breakdowns (byChannel, byAsset), which count what customers paid. */
    gross: string;
    /** Tax collected on those sales. */
    tax: string;
    orders: number;
    /** gross / orders, rounded to the currency's minor units; "0" when there are none. */
    averageOrder: string;
    units: number;
  };
  /** The same-length period just before `from`, for the change figures (gross before tax). */
  previous: { gross: string; orders: number };
  /** One point per UTC day from `from` to `to`, zero-filled. `units`: items sold that day. */
  daily: { date: string; gross: string; orders: number; units: number }[];
  /**
   * The previous period day by day, the same length as `daily` and aligned by index (day i of
   * the previous period sits beside day i of this one), for comparison series. Empty when the
   * previous period has more paid sales than the row cap.
   */
  previousDaily: { date: string; gross: string; orders: number; units: number }[];
  /** What customers paid per channel, tax included. */
  byChannel: { channel: SaleChannel; gross: string; orders: number }[];
  /** On-chain receipts per asset: the exact asset amount and its sale value, tax included. */
  byAsset: { asset: PayAsset; amount: string; gross: string; orders: number }[];
  /** Top 5 by revenue. Custom lines are grouped under their name. */
  topProducts: { productId: string | null; name: string; units: number; gross: string }[];
  /**
   * Every catalogue product sold in the period (custom lines left out), for the product table's
   * "Sold" column. Products with no sales are absent (0).
   */
  productSales: { productId: string; units: number; gross: string }[];
  /** Tracked products at or below their low-stock mark (now, not for the period). */
  lowStock: { id: string; name: string; stockQty: number; lowStockAt: number | null }[];
  /**
   * Currencies of this period's sales converted into `currency`: `rate` is 1 unit of it in
   * `currency` (6 significant digits, display only), `orders` how many sales were converted.
   */
  converted: { currency: string; rate: string; orders: number }[];
  /** When CoinGecko last updated the rates in `converted`; null when nothing was converted. */
  ratesAt: string | null;
  /** Codes of this period's paid sales left out: in another currency with no fresh rate. */
  otherCurrencies: string[];
  /** More paid sales than the row cap: totals cover the newest ones only. */
  truncated: boolean;
};
