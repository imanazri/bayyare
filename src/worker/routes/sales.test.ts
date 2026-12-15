import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { resetPriceMemo } from "../services/market";
import { createHarness, type HasuraHandler } from "../test/harness";
import {
  MERCHANT_WALLET,
  MYRC_MINT,
  PAYER_WALLET,
  PRODUCT_ID,
  productRow,
  REFERENCE,
  REQUEST_ID,
  requestRow,
  SALE_ID,
  saleRow,
  USDC_MINT,
} from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const DID = "did:privy:alice";

const call = async (path: string, method = "GET", body?: unknown) =>
  exports.default.fetch(`https://x/api/sales${path}`, {
    method,
    headers: { authorization: `Bearer ${await h.token(DID)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** The merchant, with a wallet, a business name and MYR as base currency (`over`: e.g. tax). */
function merchant(
  wallet: string | null = MERCHANT_WALLET,
  over: Record<string, unknown> = {},
): Record<string, HasuraHandler> {
  const row = () => ({
    id: h.userId(DID),
    privy_user_id: DID,
    wallet_address: wallet,
    email: null,
    business_name: "Kedai Kopi",
    reporting_currency: "myr",
    ...over,
  });
  return {
    FindAppUser: () => ({ app_users: [row()] }),
    GetAppUser: () => ({ app_users_by_pk: row() }),
  };
}

const products = (over: Record<string, unknown> = {}): Record<string, HasuraHandler> => ({
  GetProductsByIds: ({ variables }) => ({
    products: (variables.ids as string[]).includes(PRODUCT_ID) ? [productRow(over)] : [],
  }),
});

describe("manual sales", () => {
  it("prices lines from the merchant's own products and records them paid", async () => {
    h.hasura({
      ...merchant(),
      ...products(),
      RecordSale: () => ({ record_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow({ channel: "cash", status: "paid", requests: [] })] }),
    });
    const res = await call("", "POST", {
      channel: "cash",
      lines: [
        { productId: PRODUCT_ID, qty: 2 },
        { name: "Kuih", unitPrice: "1.2", qty: 3 },
      ],
    });
    expect(res.status).toBe(201);
    const vars = h.calls.find((c) => c.op === "RecordSale")?.variables;
    expect(vars).toMatchObject({
      owner: h.userId(DID),
      channel: "cash",
      currency: "myr",
      total: "12.60",
      tax: null,
      lines: [
        { product_id: PRODUCT_ID, name: "Kopi O", unit_price: "4.50", qty: 2, line_total: "9.00" },
        { product_id: null, name: "Kuih", unit_price: "1.20", qty: 3, line_total: "3.60" },
      ],
    });
    expect(h.calls.find((c) => c.op === "GetProductsByIds")?.variables.owner).toBe(h.userId(DID));
  });

  it("refuses a client-set price on a product line, and archived or unknown products", async () => {
    h.hasura({ ...merchant(), ...products({ archived_at: "2026-12-01T00:00:00Z" }) });
    const priced = await call("", "POST", {
      channel: "cash",
      lines: [{ productId: PRODUCT_ID, unitPrice: "0.01", qty: 1 }],
    });
    expect(priced.status).toBe(400);
    const archived = await call("", "POST", {
      channel: "cash",
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
    });
    expect(archived.status).toBe(400);
    expect(await archived.json()).toMatchObject({ error: { code: "product_unavailable" } });
    const unknown = await call("", "POST", {
      channel: "cash",
      lines: [{ productId: "b0000000-0000-4000-8000-00000000ffff", qty: 1 }],
    });
    expect(await unknown.json()).toMatchObject({ error: { code: "product_unavailable" } });
    expect(h.calls.some((c) => c.op === "RecordSale")).toBe(false);
  });

  it("prices options from the DB and names the line after the choices", async () => {
    const options = [
      {
        name: "Size",
        choices: [
          { name: "Regular", price_delta: "0" },
          { name: "Large", price_delta: "2.00" },
        ],
      },
      {
        name: "Milk",
        choices: [
          { name: "Dairy", price_delta: "0" },
          { name: "Oat", price_delta: "1.50" },
        ],
      },
    ];
    h.hasura({
      ...merchant(),
      ...products({ options }),
      RecordSale: () => ({ record_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow({ channel: "cash", status: "paid", requests: [] })] }),
    });
    const res = await call("", "POST", {
      channel: "cash",
      lines: [
        { productId: PRODUCT_ID, options: ["Large", "Oat"], qty: 2 },
        { productId: PRODUCT_ID, options: ["Regular", "Dairy"], qty: 1 },
      ],
    });
    expect(res.status).toBe(201);
    expect(h.calls.find((c) => c.op === "RecordSale")?.variables).toMatchObject({
      total: "20.50",
      lines: [
        {
          product_id: PRODUCT_ID,
          name: "Kopi O · Large / Oat",
          unit_price: "8.00",
          qty: 2,
          line_total: "16.00",
        },
        {
          product_id: PRODUCT_ID,
          name: "Kopi O · Regular / Dairy",
          unit_price: "4.50",
          qty: 1,
          line_total: "4.50",
        },
      ],
    });
  });

  it("refuses a missing or unknown choice, and choices on a custom line", async () => {
    h.hasura({
      ...merchant(),
      ...products({ options: [{ name: "Size", choices: [{ name: "L", price_delta: "2" }] }] }),
    });
    for (const options of [undefined, ["XL"], ["L", "L"]]) {
      const res = await call("", "POST", {
        channel: "cash",
        lines: [{ productId: PRODUCT_ID, ...(options ? { options } : {}), qty: 1 }],
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_option" } });
    }
    const custom = await call("", "POST", {
      channel: "cash",
      lines: [{ name: "Tip", unitPrice: "1", options: ["L"], qty: 1 }],
    });
    expect(custom.status).toBe(400);
    expect(h.calls.some((c) => c.op === "RecordSale")).toBe(false);
  });

  it("no longer records card sales", async () => {
    h.hasura({ ...merchant(), ...products() });
    const res = await call("", "POST", {
      channel: "card",
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
    });
    expect(res.status).toBe(400);
    expect(h.calls.some((c) => c.op === "RecordSale")).toBe(false);
  });

  it("rejects a sale dated in the future", async () => {
    h.hasura({ ...merchant(), ...products() });
    const res = await call("", "POST", {
      channel: "other",
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      occurredAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(res.status).toBe(400);
  });
});

describe("Solana QR checkout", () => {
  const openSale = (): Record<string, HasuraHandler> => ({
    OpenSale: () => ({ open_sale: [{ id: SALE_ID }] }),
    GetSale: ({ variables }) => {
      const req = h.calls.find((c) => c.op === "OpenSale")?.variables.request as Record<
        string,
        unknown
      >;
      return {
        sales:
          variables.owner === h.userId(DID)
            ? [saleRow({ requests: [requestRow({ ...req, id: REQUEST_ID })] })]
            : [],
      };
    },
  });

  it("quotes USDC from a fresh price, rounded up, paid to the merchant's own wallet", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 2 }],
      asset: "USDC",
      recipient: "attacker-wallet",
    });
    expect(res.status).toBe(201);
    const request = h.calls.find((c) => c.op === "OpenSale")?.variables.request;
    // RM 9.00 at 4.4 MYR per USDC = 2.04545454… → 2.045455 USDC
    expect(request).toMatchObject({
      asset: "USDC",
      mint: USDC_MINT,
      decimals: 6,
      amount_base_units: "2045455",
      recipient_wallet: MERCHANT_WALLET,
      network: "devnet",
      price: "4.4",
      at_par: false,
    });
    const body = (await res.json()) as {
      number: string;
      request: { solanaPayUrl: string; reference: string };
    };
    expect(body.number).toBe("S-0042");
    // On a public https origin the wallet fetches a transaction we build (it can't drop the
    // reference): a Solana Pay transaction request.
    expect(body.request.solanaPayUrl).toBe(`solana:https://x/api/pay/${body.request.reference}`);
  });

  it("falls back to a transfer request where wallets can't reach us (localhost)", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    const res = await exports.default.fetch("http://localhost:5173/api/sales/checkout", {
      method: "POST",
      headers: {
        authorization: `Bearer ${await h.token(DID)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ lines: [{ productId: PRODUCT_ID, qty: 2 }], asset: "USDC" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { request: { solanaPayUrl: string } };
    expect(body.request.solanaPayUrl).toMatch(
      new RegExp(
        `^solana:${MERCHANT_WALLET}\\?amount=2\\.045455&spl-token=${USDC_MINT}&reference=\\w+&label=Kedai%20Kopi&message=Order%20S-0042%20%C2%B7%209\\.00%20MYR$`,
      ),
    );
  });

  it("quotes MYRC at par for a ringgit sale, after an in-band price", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 2 }],
      asset: "MYRC",
    });
    expect(res.status).toBe(201);
    expect(h.calls.find((c) => c.op === "OpenSale")?.variables.request).toMatchObject({
      asset: "MYRC",
      mint: MYRC_MINT,
      amount_base_units: "9000000",
      price: "1",
      at_par: true,
    });
  });

  it("refuses MYRC outside its peg band, and stale prices", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    h.market.myrc = { myr: "0.95", usd: "0.21" };
    const depegged = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "MYRC",
    });
    expect(depegged.status).toBe(409);
    expect(await depegged.json()).toMatchObject({ error: { code: "stablecoin_depegged" } });

    h.market.updatedAt = () => Math.floor(Date.now() / 1000) - 3600;
    resetPriceMemo(); // the 30 s price memo would otherwise serve the fresh reply
    const stale = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "SOL",
    });
    expect(stale.status).toBe(503);
    expect(h.calls.some((c) => c.op === "OpenSale")).toBe(false);
  });

  it("needs the merchant's wallet", async () => {
    h.hasura({ ...merchant(null), ...products() });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "SOL",
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "wallet_missing" } });
  });

  it("quotes exact USDC for a swap token, with a live estimate and a transaction-request link", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 2 }],
      asset: "USDC",
      payToken: "JUP",
    });
    expect(res.status).toBe(201);
    // The merchant still gets exactly the USDC quote; the token amount is only an estimate.
    expect(h.calls.find((c) => c.op === "OpenSale")?.variables.request).toMatchObject({
      asset: "USDC",
      mint: USDC_MINT,
      amount_base_units: "2045455",
      recipient_wallet: MERCHANT_WALLET,
      pay_token: "JUP",
      pay_mint: "6NuVr3ywXFuWK9gdwQVfsV2qbY4fuW4A3QUwE4PevL56",
      pay_decimals: 6,
      // 2.045455 × 1.0001 / 0.5 × 1.015 = 4.152688877… → 4.152689 JUP
      pay_estimate_base_units: "4152689",
      pay_price_usd: "0.5",
    });
    const body = (await res.json()) as {
      request: { solanaPayUrl: string; payWith: { token: string; estimate: string } | null };
    };
    expect(body.request.solanaPayUrl).toMatch(/^solana:https:\/\/x\/api\/pay\/\w{32,44}$/);
    expect(body.request.payWith).toMatchObject({ token: "JUP", estimate: "4.152689" });
  });

  it("refuses another coin when the store turned them off", async () => {
    h.hasura({
      ...merchant(MERCHANT_WALLET, { accept_swap_tokens: false }),
      ...products(),
      ...openSale(),
    });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "USDC",
      payToken: "JUP",
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "swap_disabled" } });
    expect(h.calls.some((c) => c.op === "OpenSale")).toBe(false);
    // Plain USDC still works.
    const usdc = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "USDC",
    });
    expect(usdc.status).toBe(201);
  });

  it("only swaps into USDC, and only tokens this shop routes", async () => {
    h.hasura({ ...merchant(), ...products(), ...openSale() });
    const sol = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "SOL",
      payToken: "JUP",
    });
    expect(sol.status).toBe(400);
    const bonk = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 1 }],
      asset: "USDC",
      payToken: "BONK",
    });
    expect(bonk.status).toBe(400);
    expect(await bonk.json()).toMatchObject({ error: { code: "asset_unavailable" } });
    expect(h.calls.some((c) => c.op === "OpenSale")).toBe(false);
  });
});

describe("settlement sync", () => {
  const SIG = "5".repeat(88);

  async function usdcTx(received: bigint) {
    const ata = await associatedTokenAddress(MERCHANT_WALLET, USDC_MINT);
    return {
      slot: 10,
      blockTime: 1_800_000_000,
      meta: {
        err: null,
        preTokenBalances: [
          {
            accountIndex: 1,
            mint: USDC_MINT,
            owner: PAYER_WALLET,
            uiTokenAmount: { amount: "50000000" },
          },
        ],
        postTokenBalances: [
          {
            accountIndex: 1,
            mint: USDC_MINT,
            owner: PAYER_WALLET,
            uiTokenAmount: { amount: String(50_000_000n - received) },
          },
          {
            accountIndex: 2,
            mint: USDC_MINT,
            owner: MERCHANT_WALLET,
            uiTokenAmount: { amount: String(received) },
          },
        ],
      },
      transaction: {
        signatures: [SIG],
        message: {
          accountKeys: [
            { pubkey: PAYER_WALLET, signer: true },
            { pubkey: "PayerAta1111111111111111111111111111111111", signer: false },
            { pubkey: ata, signer: false },
            { pubkey: REFERENCE, signer: false },
          ],
        },
      },
    };
  }

  function chain(opts: { finalized: boolean; tx?: unknown }) {
    h.rpc((method, params) => {
      if (method === "getSignaturesForAddress") {
        const commitment = (params[1] as { commitment: string }).commitment;
        if (commitment === "finalized" && !opts.finalized) return [];
        return [{ signature: SIG, err: null, blockTime: 1_800_000_000, slot: 10 }];
      }
      if (method === "getTransaction") return opts.tx;
      throw new Error(`unexpected ${method}`);
    });
  }

  it("settles an exact finalized payment with its settlement value", async () => {
    h.hasura({
      ...merchant(),
      GetSale: () => ({ sales: [saleRow()] }),
      SettleSalePayment: () => ({ settle_sale_payment: [{ id: SALE_ID, status: "paid" }] }),
      GetProductsByIds: () => ({ products: [] }),
    });
    chain({ finalized: true, tx: await usdcTx(2_045_455n) });
    const res = await call(`/${SALE_ID}/sync`, "POST");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ onChain: "finalized" });
    expect(h.calls.find((c) => c.op === "SettleSalePayment")?.variables).toMatchObject({
      requestId: REQUEST_ID,
      signature: SIG,
      payer: PAYER_WALLET,
      received: "2045455",
      verdict: "verified",
      blockTime: new Date(1_800_000_000_000).toISOString(),
      valueCurrency: "myr",
      valuePrice: "4.4",
      // 2.045455 × 4.4 = 9.000002 → RM 9.00
      valueAmount: "9.00",
    });
  });

  it("records a short payment for review, never as paid", async () => {
    h.hasura({
      ...merchant(),
      GetSale: () => ({ sales: [saleRow()] }),
      SettleSalePayment: () => ({ settle_sale_payment: [{ id: SALE_ID, status: "review" }] }),
    });
    chain({ finalized: true, tx: await usdcTx(2_000_000n) });
    await call(`/${SALE_ID}/sync`, "POST");
    expect(h.calls.find((c) => c.op === "SettleSalePayment")?.variables).toMatchObject({
      verdict: "underpaid",
      received: "2000000",
    });
  });

  it("reports a confirmed-but-not-final payment without settling it", async () => {
    h.hasura({ ...merchant(), GetSale: () => ({ sales: [saleRow()] }) });
    chain({ finalized: false });
    const res = await call(`/${SALE_ID}/sync`, "POST");
    expect(await res.json()).toMatchObject({ onChain: "confirming" });
    expect(h.calls.some((c) => c.op === "SettleSalePayment")).toBe(false);
  });

  describe("a wallet that drops the reference (amount matching)", () => {
    // The transfer lands on the merchant's USDC account after the request, but nothing carries
    // the reference, so only the token account's history finds it.
    async function unreferenced(received: bigint) {
      const tx = await usdcTx(received);
      tx.transaction.message.accountKeys = tx.transaction.message.accountKeys.filter(
        (k) => k.pubkey !== REFERENCE,
      );
      const blockTime = Math.floor(Date.now() / 1000) + 5;
      tx.blockTime = blockTime;
      h.rpc((method, params) => {
        if (method === "getSignaturesForAddress") {
          if (params[0] === REFERENCE) return [];
          return [{ signature: SIG, err: null, blockTime, slot: 10 }];
        }
        if (method === "getTransaction") return tx;
        throw new Error(`unexpected ${method}`);
      });
    }
    const match = (over: { candidates?: string[]; referenced?: boolean; recorded?: boolean }) => ({
      candidates: (over.candidates ?? [REQUEST_ID]).map((id) => ({ id })),
      referenced: over.referenced ? [{ id: "other" }] : [],
      recorded: over.recorded ? [{ id: "p" }] : [],
    });

    it("settles an exact transfer made after the request", async () => {
      h.hasura({
        ...merchant(),
        GetSale: () => ({ sales: [saleRow()] }),
        AmountMatch: () => match({}),
        SettleSalePayment: () => ({ settle_sale_payment: [{ id: SALE_ID, status: "paid" }] }),
        GetProductsByIds: () => ({ products: [] }),
      });
      await unreferenced(2_045_455n);
      const res = await call(`/${SALE_ID}/sync`, "POST");
      expect(await res.json()).toMatchObject({ onChain: "finalized" });
      expect(h.calls.find((c) => c.op === "AmountMatch")?.variables).toMatchObject({
        owner: "owner",
        recipient: MERCHANT_WALLET,
        asset: "USDC",
        amount: "2045455",
        signature: SIG,
      });
      expect(h.calls.find((c) => c.op === "SettleSalePayment")?.variables).toMatchObject({
        requestId: REQUEST_ID,
        signature: SIG,
        payer: PAYER_WALLET,
        verdict: "verified",
      });
    });

    it("leaves it alone when another unpaid request asks the same amount", async () => {
      h.hasura({
        ...merchant(),
        GetSale: () => ({ sales: [saleRow()] }),
        AmountMatch: () =>
          match({ candidates: [REQUEST_ID, "d0000000-0000-4000-8000-000000000002"] }),
      });
      await unreferenced(2_045_455n);
      expect(await (await call(`/${SALE_ID}/sync`, "POST")).json()).toMatchObject({
        onChain: "none",
      });
      expect(h.calls.some((c) => c.op === "SettleSalePayment")).toBe(false);
    });

    it("leaves it alone when it carries another request's reference or is recorded", async () => {
      for (const over of [{ referenced: true }, { recorded: true }]) {
        h.hasura({
          ...merchant(),
          GetSale: () => ({ sales: [saleRow()] }),
          AmountMatch: () => match(over),
        });
        await unreferenced(2_045_455n);
        await call(`/${SALE_ID}/sync`, "POST");
        expect(h.calls.some((c) => c.op === "SettleSalePayment")).toBe(false);
      }
    });

    it("never claims an unreferenced transfer of a different amount", async () => {
      h.hasura({ ...merchant(), GetSale: () => ({ sales: [saleRow()] }) });
      await unreferenced(2_000_000n);
      await call(`/${SALE_ID}/sync`, "POST");
      expect(h.calls.some((c) => c.op === "AmountMatch")).toBe(false);
      expect(h.calls.some((c) => c.op === "SettleSalePayment")).toBe(false);
    });
  });

  it("skips signatures already recorded", async () => {
    h.hasura({
      ...merchant(),
      GetSale: () => ({
        sales: [
          saleRow({
            status: "paid",
            payments: [
              {
                id: "p1",
                sale_id: SALE_ID,
                request_id: REQUEST_ID,
                signature: SIG,
                asset: "USDC",
                mint: USDC_MINT,
                amount_base_units: "2045455",
                payer_wallet: PAYER_WALLET,
                block_time: null,
                status: "finalized",
                review_reason: null,
                value_currency: null,
                value_price: null,
                value_amount: null,
                value_at: null,
                created_at: "2026-12-14T03:01:00Z",
              },
            ],
          }),
        ],
      }),
      GetProductsByIds: () => ({ products: [] }),
    });
    chain({ finalized: true, tx: await usdcTx(2_045_455n) });
    expect(await (await call(`/${SALE_ID}/sync`, "POST")).json()).toMatchObject({
      onChain: "finalized",
    });
    expect(h.rpcCalls.some((c) => c.method === "getTransaction")).toBe(false);
  });
});

describe("next sale number", () => {
  it("is one past the merchant's own highest sale number", async () => {
    h.hasura({ ...merchant(), LastSaleSeq: () => ({ sales: [{ seq: 42 }] }) });
    const res = await call("/next-number");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ number: "S-0043" });
    expect(h.calls.find((c) => c.op === "LastSaleSeq")?.variables.owner).toBe(h.userId(DID));
  });

  it("starts at S-0001", async () => {
    h.hasura({ ...merchant(), LastSaleSeq: () => ({ sales: [] }) });
    expect(await (await call("/next-number")).json()).toEqual({ number: "S-0001" });
  });
});

describe("void", () => {
  it("can't void a sale paid on Solana", async () => {
    h.hasura({
      ...merchant(),
      GetSale: () => ({ sales: [saleRow({ status: "paid" })] }),
      VoidSale: () => ({ void_sale: [] }),
    });
    const res = await call(`/${SALE_ID}/void`, "POST");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "cannot_void" } });
    expect(h.calls.find((c) => c.op === "VoidSale")?.variables.owner).toBe(h.userId(DID));
  });

  it("404s another merchant's sale", async () => {
    h.hasura({ ...merchant(), GetSale: () => ({ sales: [] }) });
    expect((await call(`/${SALE_ID}/void`, "POST")).status).toBe(404);
  });
});

describe("store tax", () => {
  const SST = {
    tax_enabled: true,
    tax_name: "SST",
    tax_rate: "6.000",
    tax_inclusive: false,
    tax_registration_no: "W10-1808-32000123",
  };

  it("adds the saved tax to a manual sale, worked out once on the whole sale", async () => {
    h.hasura({
      ...merchant(MERCHANT_WALLET, SST),
      ...products(),
      RecordSale: () => ({ record_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow({ channel: "cash", status: "paid", requests: [] })] }),
    });
    const res = await call("", "POST", {
      channel: "cash",
      lines: [
        { productId: PRODUCT_ID, qty: 2 },
        { name: "Kuih", unitPrice: "1.2", qty: 3 },
      ],
      // The client can't set or skip the tax.
      tax: null,
    });
    expect(res.status).toBe(201);
    // 12.60 × 6% = 0.756 → 0.76
    expect(h.calls.find((c) => c.op === "RecordSale")?.variables).toMatchObject({
      total: "13.36",
      tax: {
        name: "SST",
        rate: "6",
        inclusive: false,
        amount: "0.76",
        registration_no: "W10-1808-32000123",
      },
    });
  });

  it("takes tax out of prices that include it, and ignores tax that's switched off", async () => {
    h.hasura({
      ...merchant(MERCHANT_WALLET, { ...SST, tax_name: "GST", tax_rate: "9", tax_inclusive: true }),
      ...products(),
      RecordSale: () => ({ record_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow({ channel: "cash", status: "paid", requests: [] })] }),
    });
    await call("", "POST", { channel: "cash", lines: [{ productId: PRODUCT_ID, qty: 2 }] });
    // 9.00 × 9/109 = 0.743… → 0.74, inside the 9.00 total.
    expect(h.calls.find((c) => c.op === "RecordSale")?.variables).toMatchObject({
      total: "9.00",
      tax: { name: "GST", rate: "9", inclusive: true, amount: "0.74" },
    });

    h.hasura({
      ...merchant(MERCHANT_WALLET, { ...SST, tax_enabled: false }),
      ...products(),
      RecordSale: () => ({ record_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow({ channel: "cash", status: "paid", requests: [] })] }),
    });
    await call("", "POST", { channel: "cash", lines: [{ productId: PRODUCT_ID, qty: 2 }] });
    expect(h.calls.filter((c) => c.op === "RecordSale").at(-1)?.variables).toMatchObject({
      total: "9.00",
      tax: null,
    });
  });

  it("charges the total with tax on the QR", async () => {
    h.hasura({
      ...merchant(MERCHANT_WALLET, SST),
      ...products(),
      OpenSale: () => ({ open_sale: [{ id: SALE_ID }] }),
      GetSale: () => ({ sales: [saleRow()] }),
    });
    const res = await call("/checkout", "POST", {
      lines: [{ productId: PRODUCT_ID, qty: 2 }],
      asset: "USDC",
    });
    expect(res.status).toBe(201);
    const vars = h.calls.find((c) => c.op === "OpenSale")?.variables;
    // RM 9.54 at 4.4 MYR per USDC = 2.1681818… → 2.168182 USDC
    expect(vars).toMatchObject({
      total: "9.54",
      tax: { name: "SST", amount: "0.54" },
      request: { amount_base_units: "2168182" },
    });
  });

  it("returns a sale's frozen tax with its subtotal", async () => {
    h.hasura({
      ...merchant(),
      GetSale: () => ({
        sales: [
          saleRow({
            channel: "cash",
            status: "paid",
            total: "9.54",
            tax_amount: "0.54",
            tax_name: "SST",
            tax_rate: "6.000",
            tax_inclusive: false,
            tax_registration_no: "W10-1808-32000123",
            requests: [],
          }),
        ],
      }),
      GetProductsByIds: () => ({ products: [] }),
    });
    const body = await (await call(`/${SALE_ID}`)).json();
    expect(body).toMatchObject({
      subtotal: "9.00",
      total: "9.54",
      tax: {
        name: "SST",
        rate: "6",
        inclusive: false,
        amount: "0.54",
        registrationNo: "W10-1808-32000123",
      },
    });
  });
});
