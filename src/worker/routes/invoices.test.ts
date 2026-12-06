import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness } from "../test/harness";
import { contactRow, invoiceRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = async (method: string, path: string, body?: unknown, sub = "did:privy:alice") =>
  exports.default.fetch(`https://x/api/invoices${path}`, {
    method,
    headers: { authorization: `Bearer ${await h.token(sub)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const INV = invoiceRow().id;
const draftBody = {
  direction: "RECEIVABLE",
  contactId: contactRow().id,
  issueDate: "2026-12-06",
  dueDate: "2026-12-20",
  currency: "JPY",
  discountPercent: "5",
  taxPercent: "10",
  items: [{ description: "Design", quantity: "3", unitPrice: "333.5" }],
  // Client-sent totals/status must be ignored.
  total: "1",
  subtotal: "1",
  status: "paid",
};

describe("/api/invoices", () => {
  it("401 without a token", async () => {
    expect(
      (await exports.default.fetch("https://x/api/invoices?direction=RECEIVABLE")).status,
    ).toBe(401);
  });

  it("creates a draft with server-computed totals and the next invoice number", async () => {
    const alice = h.userId("did:privy:alice");
    h.hasura({
      GetContact: ({ variables }) => ({
        contacts: variables.userId === alice ? [contactRow()] : [],
      }),
      CountInvoices: () => ({ invoices_aggregate: { aggregate: { count: 2 } } }),
      InsertInvoice: ({ variables }) => {
        const o = variables.object as Record<string, unknown> & { items: { data: unknown[] } };
        return {
          insert_invoices_one: invoiceRow({
            ...o,
            items: o.items.data.map((it, i) => ({ id: `x${i}`, ...(it as object) })),
          }),
        };
      },
    });
    const res = await call("POST", "", draftBody);
    expect(res.status).toBe(201);
    const obj = h.calls.find((c) => c.op === "InsertInvoice")?.variables.object;
    expect(obj).toMatchObject({
      user_id: alice,
      direction: "RECEIVABLE",
      invoice_number: "INV-0003",
      status: "draft",
      currency: "jpy",
      subtotal: "1001",
      discount_amount: "50",
      tax_amount: "95",
      total: "1046",
      items: {
        data: [
          {
            description: "Design",
            quantity: "3",
            unit_price: "333.5",
            line_total: "1001",
            sort_order: 0,
          },
        ],
      },
    });
    expect(await res.json()).toMatchObject({
      invoiceNumber: "INV-0003",
      total: "1046",
      status: "draft",
    });
  });

  it("rejects another user's contact, bad dates, bad money strings and non-fiat currencies", async () => {
    h.hasura({ GetContact: () => ({ contacts: [] }) });
    expect((await call("POST", "", draftBody, "did:privy:bob")).status).toBe(400);
    for (const patch of [
      { dueDate: "2026-12-01" },
      { items: [{ description: "x", quantity: "1", unitPrice: "-5" }] },
      { items: [{ description: "x", quantity: "0", unitPrice: "5" }] },
      { items: [{ description: "x", quantity: "1", unitPrice: 5 }] },
      { items: [] },
      { discountPercent: "101" },
      { currency: "btc" },
    ]) {
      const res = await call("POST", "", { ...draftBody, ...patch });
      expect(res.status, JSON.stringify(patch)).toBe(400);
    }
    expect(h.calls.some((c) => c.op === "InsertInvoice")).toBe(false);
  });

  it("another user's invoice is not found everywhere", async () => {
    const alice = h.userId("did:privy:alice");
    h.hasura({
      GetInvoice: ({ variables }) => ({
        invoices: variables.userId === alice ? [invoiceRow()] : [],
      }),
      SetInvoiceStatus: () => ({ update_invoices: { returning: [] } }),
      DeleteDraft: () => ({ delete_invoices: { affected_rows: 0 } }),
    });
    expect((await call("GET", `/${INV}`)).status).toBe(200);
    for (const [method, path, body] of [
      ["GET", `/${INV}`],
      ["PATCH", `/${INV}`, { description: "x" }],
      ["POST", `/${INV}/issue`],
      ["POST", `/${INV}/void`],
      ["DELETE", `/${INV}`],
    ] as const) {
      expect((await call(method, path, body, "did:privy:bob")).status, `${method} ${path}`).toBe(
        404,
      );
    }
  });

  it("only drafts can be edited", async () => {
    h.hasura({ GetInvoice: () => ({ invoices: [invoiceRow({ status: "open" })] }) });
    const res = await call("PATCH", `/${INV}`, { description: "x" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "not_editable" } });
  });

  it("issuing a receivable needs a business name and wallet", async () => {
    h.hasura({
      GetInvoice: () => ({ invoices: [invoiceRow()] }),
      GetAppUser: () => ({
        app_users_by_pk: {
          id: "u",
          privy_user_id: "did:privy:alice",
          wallet_address: null,
          email: null,
          business_name: null,
          billing_details: {},
          reporting_currency: "usd",
        },
      }),
      GetContact: () => ({ contacts: [contactRow()] }),
    });
    const res = await call("POST", `/${INV}/issue`);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "profile_incomplete" } });
  });

  it("issues a receivable: opaque token, owner wallet as recipient, snapshots", async () => {
    const wallet = "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz";
    h.hasura({
      GetInvoice: () => ({ invoices: [invoiceRow()] }),
      GetAppUser: () => ({
        app_users_by_pk: {
          id: "u",
          privy_user_id: "did:privy:alice",
          wallet_address: wallet,
          email: null,
          business_name: "Alice Studio",
          billing_details: { taxId: "T-1" },
          reporting_currency: "usd",
        },
      }),
      GetContact: () => ({ contacts: [contactRow()] }),
      SetInvoiceStatus: ({ variables }) => ({
        update_invoices: {
          returning: [invoiceRow({ ...(variables.set as object), status: "open" })],
        },
      }),
    });
    const res = await call("POST", `/${INV}/issue`);
    expect(res.status).toBe(200);
    const v = h.calls.find((c) => c.op === "SetInvoiceStatus")?.variables as {
      from: string[];
      set: Record<string, unknown>;
    };
    expect(v.from).toEqual(["draft"]);
    expect(v.set).toMatchObject({
      status: "open",
      recipient_wallet: wallet,
      contact_snapshot: {
        name: "Cust Co",
        email: "ap@cust.co",
        country: "DE",
        billingAddress: "1 Strasse",
      },
      business_snapshot: {
        businessName: "Alice Studio",
        taxId: "T-1",
        billingAddress: null,
        email: null,
      },
    });
    expect(v.set.public_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const body = (await res.json()) as { publicPath: string };
    expect(body.publicPath).toBe(`/checkout/${String(v.set.public_token)}`);
  });

  it("issuing a bill needs the supplier's wallet", async () => {
    h.hasura({
      GetInvoice: () => ({ invoices: [invoiceRow({ direction: "PAYABLE" })] }),
      GetAppUser: () => ({
        app_users_by_pk: {
          id: "u",
          privy_user_id: "did:privy:alice",
          wallet_address: null,
          email: null,
          business_name: null,
          billing_details: {},
          reporting_currency: "usd",
        },
      }),
      GetContact: () => ({ contacts: [contactRow({ roles: "supplier" })] }),
    });
    const res = await call("POST", `/${INV}/issue`);
    expect(await res.json()).toMatchObject({ error: { code: "missing_supplier_wallet" } });
  });

  it("503 without leaking details when the database fails", async () => {
    h.hasura({
      ListInvoices: () => new Response("upstream exploded: secret-host", { status: 500 }),
    });
    const res = await call("GET", "?direction=PAYABLE");
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("secret-host");
  });
});
