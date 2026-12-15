import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANALYTICS_ROW_CAP } from "../services/analytics";
import { resetPriceMemo } from "../services/market";
import { createHarness } from "../test/harness";
import { PRODUCT_ID, productRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const get = async (qs: string) =>
  exports.default.fetch(`https://x/api/analytics${qs}`, {
    headers: { authorization: `Bearer ${await h.token()}` },
  });

const sale = (over: Record<string, unknown>) => ({
  id: crypto.randomUUID(),
  channel: "cash",
  currency: "myr",
  total: "9.00",
  occurred_at: "2026-12-02T10:00:00Z",
  items: [{ product_id: PRODUCT_ID, name: "Kopi O", qty: 2, line_total: "9.00" }],
  payments: [],
  ...over,
});

describe("/api/analytics", () => {
  it("validates the range", async () => {
    h.hasura({});
    expect((await get("?from=2026-12-10&to=2026-12-01")).status).toBe(400);
    expect((await get("?from=2024-01-01&to=2026-12-01")).status).toBe(400);
  });

  it("sums paid sales in the base currency, converting the rest at CoinGecko's rate", async () => {
    h.hasura({
      GetAppUser: ({ variables }) => ({
        app_users_by_pk: {
          id: variables.id,
          privy_user_id: "did:privy:alice",
          wallet_address: null,
          email: null,
          business_name: null,
          reporting_currency: "myr",
        },
      }),
      PaidSales: ({ variables }) => ({
        sales: [
          sale({}),
          sale({
            channel: "solana_qr",
            total: "3.30",
            occurred_at: "2026-12-03T01:00:00Z",
            items: [{ product_id: null, name: "Kuih", qty: 3, line_total: "3.30" }],
            payments: [{ asset: "MYRC", amount_base_units: "3300000" }],
          }),
          sale({
            currency: "usd",
            total: "100.00",
            items: [{ product_id: PRODUCT_ID, name: "Kopi O", qty: 2, line_total: "100.00" }],
          }),
          // The previous period: MYR 6.50, and a USD sale converted into its total too.
          ...(variables.from === "2026-11-28T00:00:00.000Z"
            ? [
                sale({ total: "6.50", occurred_at: "2026-11-28T10:00:00Z" }),
                sale({ currency: "usd", total: "10.00", occurred_at: "2026-11-29T10:00:00Z" }),
              ]
            : []),
        ].filter(
          (r) => r.occurred_at >= String(variables.from) && r.occurred_at < String(variables.to),
        ),
      }),
      // The previous period's rows are all here, so its totals come from them: no aggregate.
      PaidSaleTotals: () => {
        throw new Error("PaidSaleTotals should not be needed");
      },
      TrackedProducts: () => ({
        products: [productRow({ stock_qty: 2 }), productRow({ id: "x", stock_qty: 50 })],
      }),
    });
    const res = await get("?from=2026-12-01&to=2026-12-03");
    expect(res.status).toBe(200);
    const body = await res.json();
    // 1 USD = USDC-in-MYR ÷ USDC-in-USD = 4.4 ÷ 1.0001 MYR, so USD 100 ≈ MYR 439.956.
    expect(body).toMatchObject({
      currency: "myr",
      totals: { gross: "452.26", orders: 3, averageOrder: "150.75", units: 7 },
      previous: { gross: "50.50", orders: 2 },
      daily: [
        { date: "2026-12-01", gross: "0.00", orders: 0, units: 0 },
        { date: "2026-12-02", gross: "448.96", orders: 2, units: 4 },
        { date: "2026-12-03", gross: "3.30", orders: 1, units: 3 },
      ],
      byChannel: [
        { channel: "cash", gross: "448.96", orders: 2 },
        { channel: "solana_qr", gross: "3.30", orders: 1 },
      ],
      byAsset: [{ asset: "MYRC", amount: "3.300000", gross: "3.30", orders: 1 }],
      topProducts: [
        { productId: PRODUCT_ID, name: "Kopi O", units: 4, gross: "448.96" },
        { productId: null, name: "Kuih", units: 3, gross: "3.30" },
      ],
      productSales: [{ productId: PRODUCT_ID, units: 4, gross: "448.96" }],
      lowStock: [{ id: PRODUCT_ID, stockQty: 2, lowStockAt: 5 }],
      converted: [{ currency: "usd", rate: "4.39956", orders: 1 }],
      otherCurrencies: [],
      truncated: false,
    });
    expect((body as { ratesAt: string | null }).ratesAt).toMatch(/^\d{4}-/);
  });

  it("leaves out sales in another currency when there's no fresh rate, and still loads", async () => {
    const setup = () =>
      h.hasura({
        PaidSales: () => ({ sales: [sale({}), sale({ currency: "usd", total: "100.00" })] }),
        PaidSaleTotals: () => ({ sales_aggregate: { aggregate: { count: 0, sum: null } } }),
        TrackedProducts: () => ({ products: [] }),
        GetAppUser: ({ variables }) => ({
          app_users_by_pk: {
            id: variables.id,
            privy_user_id: "did:privy:alice",
            wallet_address: null,
            email: null,
            business_name: null,
            reporting_currency: "myr",
          },
        }),
      });
    setup();
    h.market.prices = null; // CoinGecko down
    const down = await get("?from=2026-12-01&to=2026-12-03");
    expect(down.status).toBe(200);
    expect(await down.json()).toMatchObject({
      totals: { gross: "9.00", orders: 1 },
      converted: [],
      ratesAt: null,
      otherCurrencies: ["usd"],
    });

    resetPriceMemo();
    setup();
    h.market.prices = { usd: "1.0001", myr: "4.4" };
    h.market.updatedAt = () => Math.floor(Date.now() / 1000) - 3600; // an hour old
    const stale = await get("?from=2026-12-01&to=2026-12-03");
    expect(await stale.json()).toMatchObject({ converted: [], otherCurrencies: ["usd"] });
  });

  it("returns the previous period day by day, aligned with this one", async () => {
    h.hasura({
      GetAppUser: ({ variables }) => ({
        app_users_by_pk: {
          id: variables.id,
          privy_user_id: "did:privy:alice",
          wallet_address: null,
          email: null,
          business_name: null,
          reporting_currency: "myr",
        },
      }),
      PaidSales: ({ variables }) =>
        variables.from === "2026-11-28T00:00:00.000Z"
          ? {
              sales: [
                sale({ occurred_at: "2026-11-29T09:00:00Z", total: "4.50" }),
                sale({ occurred_at: "2026-11-29T11:00:00Z", currency: "usd", total: "50.00" }),
              ],
            }
          : { sales: [sale({})] },
      TrackedProducts: () => ({ products: [] }),
    });
    const body = (await (await get("?from=2026-12-01&to=2026-12-03")).json()) as {
      previousDaily: unknown;
    };
    expect(body.previousDaily).toEqual([
      { date: "2026-11-28", gross: "0.00", orders: 0, units: 0 },
      // MYR 4.50 + USD 50 at 4.4 ÷ 1.0001 (≈ MYR 219.98).
      { date: "2026-11-29", gross: "224.48", orders: 2, units: 4 },
      { date: "2026-11-30", gross: "0.00", orders: 0, units: 0 },
    ]);
  });

  it("takes the previous period's totals from Postgres when its rows pass the cap", async () => {
    const prevFrom = "2026-11-28T00:00:00.000Z";
    const many = Array.from({ length: ANALYTICS_ROW_CAP + 1 }, () =>
      sale({ total: "1.00", occurred_at: "2026-11-29T10:00:00Z" }),
    );
    h.hasura({
      GetAppUser: ({ variables }) => ({
        app_users_by_pk: {
          id: variables.id,
          privy_user_id: "did:privy:alice",
          wallet_address: null,
          email: null,
          business_name: null,
          reporting_currency: "myr",
        },
      }),
      PaidSales: ({ variables }) => ({ sales: variables.from === prevFrom ? many : [sale({})] }),
      PaidSaleTotals: ({ variables }) => {
        expect(variables).toMatchObject({
          currency: "myr",
          from: prevFrom,
          to: "2026-12-01T00:00:00.000Z",
        });
        return {
          sales_aggregate: { aggregate: { count: 7000, sum: { total: "7000", tax_amount: "0" } } },
        };
      },
      TrackedProducts: () => ({ products: [] }),
    });
    const body = await (await get("?from=2026-12-01&to=2026-12-03")).json();
    expect(body).toMatchObject({
      totals: { gross: "9.00", orders: 1 },
      previous: { gross: "7000.00", orders: 7000 },
      previousDaily: [],
    });
  });
});
