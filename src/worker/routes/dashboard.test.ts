import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetPriceMemo } from "../services/market";
import { createHarness } from "../test/harness";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
  resetPriceMemo();
});
afterEach(() => h.restore());

const WALLET = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";
const SIG = "5".repeat(88);

const get = async (sub?: string) =>
  exports.default.fetch("https://x/api/dashboard", {
    headers: { authorization: `Bearer ${await h.token(sub)}` },
  });

const agg = (count: number, sum: string | null) => ({
  aggregate: { count, sum: { reporting_value: sum } },
});
const count = (n: number) => ({ aggregate: { count: n } });

function stubDb(over: Record<string, unknown> = {}, wallet: string | null = WALLET) {
  h.hasura({
    GetAppUser: ({ variables }) => ({
      app_users_by_pk: {
        id: variables.id,
        privy_user_id: "did:privy:alice",
        wallet_address: wallet,
        email: null,
        business_name: "Alice Studio",
        billing_details: {},
        reporting_currency: "myr",
      },
    }),
    Dashboard: () => ({
      income: agg(2, "44.00"),
      incomeUnvalued: count(1),
      expense: agg(0, null),
      expenseUnvalued: count(0),
      open: [
        { direction: "RECEIVABLE", currency: "jpy", total: "1500", due_date: "2000-01-01" },
        { direction: "RECEIVABLE", currency: "usd", total: "5.00", due_date: "2999-01-01" },
        { direction: "PAYABLE", currency: "myr", total: "10.00", due_date: "2999-01-01" },
      ],
      review: count(1),
      recent: [
        {
          id: "p1",
          type: "INVOICE_RECEIPT",
          status: "finalized",
          review_reason: null,
          signature: SIG,
          sender: "Payer1111111111111111111111111111111111111",
          recipient: WALLET,
          token_amount_base_units: "9336987",
          network: "devnet",
          settlement_time: "2026-12-06T10:00:00Z",
          reporting_value: "41.08",
          reporting_currency: "myr",
          invoice: {
            id: "inv1",
            invoice_number: "INV-0001",
            contact_snapshot: { name: "Snapshot Co" },
            contact: { name: "Renamed Co" },
          },
        },
        {
          id: "p2",
          type: "EXTERNAL_TRANSFER",
          status: "finalized",
          review_reason: null,
          signature: "4".repeat(88),
          sender: WALLET,
          recipient: "Other111111111111111111111111111111111111111",
          token_amount_base_units: "1000000",
          network: "devnet",
          settlement_time: "2026-12-05T10:00:00Z",
          reporting_value: null,
          reporting_currency: null,
          invoice: null,
        },
      ],
      ...over,
    }),
  });
}

describe("GET /api/dashboard", () => {
  it("401 without a token", async () => {
    expect((await exports.default.fetch("https://x/api/dashboard")).status).toBe(401);
  });

  it("aggregates for the session user only, with live indicative values", async () => {
    stubDb();
    h.rpc((method) => {
      if (method === "getBalance") return { context: { slot: 1 }, value: 2_500_000_000 };
      if (method === "getTokenAccountsByOwner") {
        return {
          context: { slot: 1 },
          value: [
            {
              pubkey: "Ata1111111111111111111111111111111111111111",
              account: { data: { parsed: { info: { tokenAmount: { amount: "19000000" } } } } },
            },
          ],
        };
      }
      return null;
    });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;

    // Every query is owner-scoped by the session user, never by the request.
    const dash = h.calls.find((c) => c.op === "Dashboard");
    expect(dash?.variables).toEqual({ userId: h.userId("did:privy:alice"), currency: "myr" });

    expect(body).toMatchObject({
      reportingCurrency: "myr",
      // 19 USDC × 4.4 MYR per USDC
      wallet: { address: WALLET, usdc: "19.000000", sol: "2.5", indicativeValue: "83.60" },
      income: { total: "44.00", count: 2, unvalued: 1 },
      expense: { total: "0.00", count: 0, unvalued: 0 },
      receivables: {
        count: 2,
        overdue: 1,
        byCurrency: [
          { currency: "jpy", total: "1500", count: 1 },
          { currency: "usd", total: "5.00", count: 1 },
        ],
      },
      payables: { count: 1, overdue: 0, indicativeTotal: "10.00" },
      needsReview: 1,
    });
    // ¥1500 / 150.5 × 4.4 + $5 / 1.0001 × 4.4 = 43.85 + 22.00 → 65.85 MYR (indicative)
    expect((body.receivables as { indicativeTotal: string }).indicativeTotal).toBe("65.85");

    const recent = body.recent as Array<Record<string, unknown>>;
    expect(recent[0]).toMatchObject({
      direction: "in",
      usdcAmount: "9.336987",
      counterparty: "Snapshot Co", // the name at issue time, not today's
      invoiceNumber: "INV-0001",
      signature: SIG,
      explorerUrl: expect.stringContaining("cluster=devnet"),
      reportingValue: "41.08",
    });
    expect(recent[1]).toMatchObject({
      type: "EXTERNAL_TRANSFER",
      direction: "out",
      usdcAmount: "1.000000",
    });
  });

  it("degrades instead of failing when prices and the RPC are down", async () => {
    stubDb();
    h.market.prices = null;
    h.rpc(() => {
      throw new Error("rpc down");
    });
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      wallet: { usdc: null, sol: null, indicativeValue: null },
      income: { total: "44.00" },
      receivables: { indicativeTotal: null },
    });
  });

  it("returns wallet null before the embedded wallet exists, and empty totals for a new user", async () => {
    stubDb(
      {
        income: agg(0, null),
        incomeUnvalued: count(0),
        open: [],
        review: count(0),
        recent: [],
      },
      null,
    );
    const body = (await (await get()).json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      wallet: null,
      income: { total: "0.00", count: 0 },
      receivables: { count: 0, byCurrency: [], indicativeTotal: "0.00" },
      recent: [],
    });
  });

  it("503 with the standard error shape when the database is unreachable", async () => {
    stubDb();
    h.hasura({
      GetAppUser: () => new Response("bad gateway", { status: 502 }),
    });
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: "database_unavailable" } });
  });
});
