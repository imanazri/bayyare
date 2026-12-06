import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetPriceMemo } from "../services/market";
import { createHarness } from "../test/harness";
import { invoiceRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
  resetPriceMemo();
});
afterEach(() => h.restore());

const TOKEN = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v";
const WALLET = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";
const REF = "97jkaMPmveHoYsAQbqzBZcHamXoXotZUE8uobYrFz1Yv";
const MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const openInvoice = (over: Record<string, unknown> = {}) =>
  invoiceRow({ status: "open", public_token: TOKEN, recipient_wallet: WALLET, ...over });

const post = async (path: string, body?: unknown, sub?: string | null) =>
  exports.default.fetch(`https://x/api${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "cf-connecting-ip": `198.51.100.${Math.floor(Math.random() * 250)}`,
      ...(sub === null ? {} : { authorization: `Bearer ${await h.token(sub)}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const insertQuoteEcho = ({ variables }: { variables: Record<string, unknown> }) => ({
  update_quotes: { affected_rows: 0 },
  insert_quotes_one: {
    id: "q1",
    created_at: new Date().toISOString(),
    ...(variables.object as object),
  },
});

describe("POST /api/public/invoices/:token/quote", () => {
  it("quotes the exact USDC amount, rounded UP, from a fresh price", async () => {
    h.hasura({
      GetPublicInvoice: () => ({ invoices: [openInvoice()] }),
      InsertQuote: insertQuoteEcho,
    });
    const res = await post(`/public/invoices/${TOKEN}/quote`, undefined, null);
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, string>;
    // 100.00 EUR / 0.92 = 108.69565217… → ceil to 6 dp
    expect(body).toMatchObject({
      usdcAmount: "108.695653",
      usdcBaseUnits: "108695653",
      usdcPrice: "0.92",
      invoiceTotal: "100.00",
      recipient: WALLET,
      network: "devnet",
      mint: MINT,
    });
    const ttl = Date.parse(body.expiresAt ?? "") - Date.now();
    expect(ttl).toBeGreaterThan(50_000);
    expect(ttl).toBeLessThanOrEqual(60_000);
    const insert = h.calls.find((c) => c.op === "InsertQuote")?.variables;
    expect(insert?.object).toMatchObject({
      status: "active",
      usd_price: "1.0001",
      invoice_currency: "eur",
    });
    expect(insert?.invoiceId).toBe(invoiceRow().id); // older active quotes get superseded
  });

  it("refuses when USDC is outside the depeg band", async () => {
    h.market.prices = { usd: "0.97", eur: "0.9" };
    h.hasura({ GetPublicInvoice: () => ({ invoices: [openInvoice()] }) });
    const res = await post(`/public/invoices/${TOKEN}/quote`, undefined, null);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "usdc_depegged" } });
  });

  it("refuses stale prices and never invents one when CoinGecko is down", async () => {
    h.hasura({ GetPublicInvoice: () => ({ invoices: [openInvoice()] }) });
    h.market.updatedAt = () => Math.floor(Date.now() / 1000) - 3600;
    expect(
      await (await post(`/public/invoices/${TOKEN}/quote`, undefined, null)).json(),
    ).toMatchObject({
      error: { code: "price_stale" },
    });
    resetPriceMemo();
    h.market.prices = null;
    const res = await post(`/public/invoices/${TOKEN}/quote`, undefined, null);
    expect(res.status).toBe(503);
    expect(h.calls.some((c) => c.op === "InsertQuote")).toBe(false);
  });

  it("refuses paid, void and unknown invoices", async () => {
    h.hasura({ GetPublicInvoice: () => ({ invoices: [openInvoice({ status: "paid" })] }) });
    expect(
      await (await post(`/public/invoices/${TOKEN}/quote`, undefined, null)).json(),
    ).toMatchObject({
      error: { code: "invoice_not_payable" },
    });
    h.hasura({ GetPublicInvoice: () => ({ invoices: [] }) });
    expect((await post(`/public/invoices/${TOKEN}/quote`, undefined, null)).status).toBe(404);
  });
});

describe("POST /api/invoices/:id/quote (bills)", () => {
  it("only quotes the owner's own bills", async () => {
    const alice = h.userId("did:privy:alice");
    h.hasura({
      GetInvoice: ({ variables }) => ({
        invoices:
          variables.userId === alice
            ? [openInvoice({ direction: "PAYABLE", public_token: null })]
            : [],
      }),
      InsertQuote: insertQuoteEcho,
    });
    const id = invoiceRow().id;
    expect((await post(`/invoices/${id}/quote`, undefined, "did:privy:alice")).status).toBe(201);
    expect((await post(`/invoices/${id}/quote`, undefined, "did:privy:bob")).status).toBe(404);
    expect((await post(`/invoices/${id}/quote`, undefined, null)).status).toBe(401);
  });

  it("customers pay receivables through the public link, not this route", async () => {
    h.hasura({ GetInvoice: () => ({ invoices: [openInvoice()] }) });
    expect(
      (await post(`/invoices/${invoiceRow().id}/quote`, undefined, "did:privy:alice")).status,
    ).toBe(400);
  });
});

const quoteCtx = (over: Record<string, unknown> = {}, invoice: Record<string, unknown> = {}) => ({
  id: "q1",
  invoice_id: invoiceRow().id,
  reference: REF,
  recipient: WALLET,
  recipient_ata: "3u8EyWNTpXWAqfq2i968aFYZvwnMtVkeidCT7HxCJSDm",
  mint: MINT,
  network: "devnet",
  token_amount_base_units: "500000",
  invoice_currency: "usd",
  invoice_total: "0.50",
  reference_price: "1",
  usd_price: "1",
  source_timestamp: new Date().toISOString(),
  status: "active",
  created_at: new Date(Date.now() - 120_000).toISOString(),
  expires_at: new Date(Date.now() - 60_000).toISOString(),
  invoice: {
    id: invoiceRow().id,
    user_id: "owner",
    direction: "RECEIVABLE",
    status: "open",
    public_token: TOKEN,
    owner: { reporting_currency: "myr", wallet_address: WALLET, privy_user_id: "did:privy:owner" },
    ...invoice,
  },
  ...over,
});

describe("/api/payments", () => {
  it("prepare needs a signed-in payer", async () => {
    h.hasura({});
    expect((await post("/payments/prepare", { reference: REF }, null)).status).toBe(401);
  });

  it("prepare refuses an expired quote", async () => {
    h.hasura({ GetQuoteByReference: () => ({ quotes: [quoteCtx()] }) });
    const res = await post("/payments/prepare", { reference: REF }, "did:privy:customer");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "quote_expired" } });
  });

  it("only the owner can prepare a bill payment", async () => {
    h.hasura({
      GetQuoteByReference: () => ({
        quotes: [
          quoteCtx(
            { expires_at: new Date(Date.now() + 60_000).toISOString() },
            { direction: "PAYABLE" },
          ),
        ],
      }),
    });
    expect((await post("/payments/prepare", { reference: REF }, "did:privy:mallory")).status).toBe(
      404,
    );
  });

  it("submit hides payments prepared by someone else", async () => {
    h.hasura({});
    const res = await post(
      "/payments/submit",
      { reference: REF, signedTransaction: "AAAA" },
      "did:privy:x",
    );
    expect(res.status).toBe(404);
  });

  it("verify is public: nothing on-chain and the quote expired → expired", async () => {
    h.hasura({
      GetQuoteByReference: () => ({ quotes: [quoteCtx()] }),
      PaymentsByQuote: () => ({ payments: [] }),
    });
    h.rpc((method) => (method === "getSignaturesForAddress" ? [] : null));
    const res = await post("/payments/verify", { reference: REF }, null);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "expired",
      invoiceStatus: "open",
      signature: null,
    });
  });

  it("verify never settles a transaction to the wrong recipient", async () => {
    h.hasura({
      GetQuoteByReference: () => ({ quotes: [quoteCtx()] }),
      PaymentsByQuote: () => ({ payments: [] }),
    });
    h.rpc((method) => {
      if (method === "getSignaturesForAddress")
        return [{ signature: "SigX", err: null, blockTime: 1, slot: 1 }];
      if (method === "getTransaction") {
        return {
          slot: 1,
          blockTime: 1,
          meta: {
            err: null,
            preTokenBalances: [
              { accountIndex: 1, mint: MINT, owner: "Payer", uiTokenAmount: { amount: "900000" } },
            ],
            postTokenBalances: [
              { accountIndex: 1, mint: MINT, owner: "Payer", uiTokenAmount: { amount: "400000" } },
              {
                accountIndex: 2,
                mint: MINT,
                owner: "Attacker111111111111111111111111111111111111",
                uiTokenAmount: { amount: "500000" },
              },
            ],
          },
          transaction: {
            signatures: ["SigX"],
            message: {
              accountKeys: [
                { pubkey: "Payer", signer: true },
                { pubkey: "PayerAta", signer: false },
                { pubkey: "3u8EyWNTpXWAqfq2i968aFYZvwnMtVkeidCT7HxCJSDm", signer: false },
                { pubkey: REF, signer: false },
              ],
            },
          },
        };
      }
      return null;
    });
    const res = await post("/payments/verify", { reference: REF }, null);
    expect(await res.json()).toMatchObject({ status: "expired" });
    expect(h.calls.some((c) => c.op === "SettlePayment")).toBe(false);
  });
});
