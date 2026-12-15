import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EXPORT_ROW_LIMIT } from "../services/exports";
import { createHarness } from "../test/harness";
import { PAYER_WALLET, productRow, REQUEST_ID, SALE_ID, saleRow, USDC_MINT } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const get = async (path: string) =>
  exports.default.fetch(`https://x/api/exports/${path}`, {
    headers: { authorization: `Bearer ${await h.token()}` },
  });

const paidQrSale = () =>
  saleRow({
    status: "paid",
    paid_at: "2026-12-14T03:01:00Z",
    note: '=HYPERLINK("x")',
    payments: [
      {
        id: "p1",
        sale_id: SALE_ID,
        request_id: REQUEST_ID,
        signature: "5".repeat(88),
        asset: "USDC",
        mint: USDC_MINT,
        amount_base_units: "2045455",
        payer_wallet: PAYER_WALLET,
        block_time: "2026-12-14T03:01:00Z",
        status: "finalized",
        review_reason: null,
        value_currency: "myr",
        value_price: "4.4",
        value_amount: "9.000",
        value_at: "2026-12-14T03:00:50Z",
        created_at: "2026-12-14T03:01:05Z",
      },
    ],
  });

describe("/api/exports", () => {
  it("rejects unknown files and bad ranges", async () => {
    h.hasura({});
    expect((await get("invoices.csv?from=2026-12-01&to=2026-12-31")).status).toBe(400);
    expect((await get("sales.csv?from=2026-12-31&to=2026-12-01")).status).toBe(400);
  });

  it("exports the owner's sales for the range, guarding text cells", async () => {
    h.hasura({ ExportSales: () => ({ sales: [paidQrSale()] }) });
    const res = await get("sales.csv?from=2026-12-01&to=2026-12-31");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="sales-2026-12-01_2026-12-31.csv"',
    );
    const vars = h.calls.find((c) => c.op === "ExportSales")?.variables;
    expect(vars).toMatchObject({
      owner: h.userId("did:privy:alice"),
      from: "2026-12-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
    });
    const lines = (await res.text()).replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toContain("Value at settlement (indicative)");
    expect(lines[1]).toBe(
      `S-0042,2026-12-14T03:00:00Z,2026-12-14T03:01:00Z,Solana QR,paid,,MYR,9.00,,,,0.00,9.00,,2,USDC,2.045455,9.000,"'=HYPERLINK(""x"")"`,
    );
  });

  it("exports the tax each sale charged", async () => {
    h.hasura({
      ExportSales: () => ({
        sales: [
          saleRow({
            channel: "cash",
            status: "paid",
            paid_at: "2026-12-14T03:00:00Z",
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
    });
    const res = await get("sales.csv?from=2026-12-01&to=2026-12-31");
    const [header, row] = (await res.text()).replace(/^\uFEFF/, "").split("\r\n");
    expect(header).toContain(
      "Currency,Subtotal,Tax name,Tax rate (%),Tax included in prices,Tax,Total,Tax registration no.",
    );
    expect(row).toContain("MYR,9.00,SST,6,No,0.54,9.54,W10-1808-32000123,2,");
  });

  it("exports line items and products", async () => {
    h.hasura({
      ExportSales: () => ({ sales: [paidQrSale()] }),
      AllProducts: () => ({ products: [productRow({ archived_at: "2026-12-10T00:00:00Z" })] }),
    });
    const items = await (await get("items.csv?from=2026-12-01&to=2026-12-31")).text();
    expect(items).toContain("S-0042,2026-12-14T03:00:00Z,paid,1,KOPI-O,Kopi O,2,4.50,9.00,MYR");
    const products = await get("products.csv?from=2026-12-01&to=2026-12-31");
    expect(products.headers.get("content-disposition")).toContain('filename="products.csv"');
    expect(await products.text()).toContain("Kopi O,KOPI-O,4.50,MYR,20,5,Yes");
  });

  it("exports what a swap payment spent next to the exact USDC it paid", async () => {
    const [payment] = paidQrSale().payments as Record<string, unknown>[];
    h.hasura({
      ExportPayments: () => ({
        payments: [
          {
            ...payment,
            paid_token: "JUP",
            paid_mint: "6NuVr3ywXFuWK9gdwQVfsV2qbY4fuW4A3QUwE4PevL56",
            paid_base_units: "4101234",
            sale: { seq: 42, currency: "myr", total: "9.00" },
          },
        ],
      }),
    });
    const lines = (await (await get("payments.csv?from=2026-12-01&to=2026-12-31")).text())
      .replace(/^﻿/, "")
      .split("\r\n");
    expect(lines[0]).toContain("Asset,Amount,Token mint,Paid with token,Paid token amount");
    expect(lines[1]).toContain(
      `USDC,2.045455,${USDC_MINT},JUP,4.101234,6NuVr3ywXFuWK9gdwQVfsV2qbY4fuW4A3QUwE4PevL56,devnet`,
    );
  });

  it("413s past the row limit", async () => {
    h.hasura({
      ExportPayments: () => ({
        payments: Array.from({ length: EXPORT_ROW_LIMIT + 1 }, () => ({
          ...(paidQrSale().payments as Record<string, unknown>[])[0],
          sale: { seq: 42, currency: "myr", total: "9.00" },
        })),
      }),
    });
    const res = await get("payments.csv?from=2026-01-01&to=2026-12-31");
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: { code: "export_too_large" } });
  });
});
