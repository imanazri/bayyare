import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness } from "../test/harness";
import { PRODUCT_ID, productRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = async (path: string, method = "GET", body?: unknown, sub?: string) =>
  exports.default.fetch(`https://x/api/products${path}`, {
    method,
    headers: { authorization: `Bearer ${await h.token(sub)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const profile = (currency = "myr") => ({
  GetAppUser: ({ variables }: { variables: Record<string, unknown> }) => ({
    app_users_by_pk: {
      id: variables.id,
      privy_user_id: "did:privy:alice",
      wallet_address: null,
      email: null,
      business_name: "Kedai",
      reporting_currency: currency,
    },
  }),
});

describe("/api/products", () => {
  it("401 without a token", async () => {
    expect((await exports.default.fetch("https://x/api/products")).status).toBe(401);
  });

  it("lists only the caller's products, with formatted prices and low-stock flags", async () => {
    h.hasura({
      ListProducts: () => ({
        products: [
          productRow({ stock_qty: 3 }),
          productRow({ id: "x", unit_price: "1200.000", currency: "jpy", stock_qty: null }),
        ],
        products_aggregate: { aggregate: { count: 2 } },
      }),
    });
    const res = await call("?q=kopi");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: { unitPrice: string; lowStock: boolean }[] };
    expect(body.items.map((p) => [p.unitPrice, p.lowStock])).toEqual([
      ["4.50", true],
      ["1200", false],
    ]);
    const where = h.calls.find((c) => c.op === "ListProducts")?.variables.where as {
      _and: Record<string, unknown>[];
    };
    expect(where._and[0]).toEqual({ owner_user_id: { _eq: h.userId("did:privy:alice") } });
    expect(where._and).toContainEqual({ archived_at: { _is_null: true } });
  });

  it("creates in the base currency by default, owner from the session", async () => {
    h.hasura({
      ...profile("myr"),
      CountProducts: () => ({ products_aggregate: { aggregate: { count: 0 } } }),
      InsertProduct: ({ variables }) => ({
        insert_products_one: productRow(variables.object as Record<string, unknown>),
      }),
    });
    const res = await call("", "POST", {
      name: " Teh Tarik ",
      unitPrice: "3.5",
      stockQty: 10,
      lowStockAt: 2,
      ownerUserId: "someone-else",
    });
    expect(res.status).toBe(201);
    expect(h.calls.find((c) => c.op === "InsertProduct")?.variables.object).toEqual({
      name: "Teh Tarik",
      sku: null,
      unit_price: "3.5",
      currency: "myr",
      stock_qty: 10,
      low_stock_at: 2,
      options: [],
      owner_user_id: h.userId("did:privy:alice"),
    });
  });

  it("saves options with their extra prices, and returns them formatted", async () => {
    h.hasura({
      ...profile("myr"),
      CountProducts: () => ({ products_aggregate: { aggregate: { count: 0 } } }),
      InsertProduct: ({ variables }) => ({
        insert_products_one: productRow(variables.object as Record<string, unknown>),
      }),
    });
    const res = await call("", "POST", {
      name: "T-shirt",
      unitPrice: "39",
      options: [
        {
          name: " Size ",
          choices: [
            { name: "M", priceDelta: "0" },
            { name: "XL", priceDelta: "5" },
          ],
        },
      ],
    });
    expect(res.status).toBe(201);
    expect(h.calls.find((c) => c.op === "InsertProduct")?.variables.object).toMatchObject({
      options: [
        {
          name: "Size",
          choices: [
            { name: "M", price_delta: "0" },
            { name: "XL", price_delta: "5" },
          ],
        },
      ],
    });
    expect(await res.json()).toMatchObject({
      options: [
        {
          name: "Size",
          choices: [
            { name: "M", priceDelta: "0.00" },
            { name: "XL", priceDelta: "5.00" },
          ],
        },
      ],
    });
  });

  it("rejects more than two options, repeated choices, and extra prices the currency can't hold", async () => {
    h.hasura({
      ...profile("jpy"),
      CountProducts: () => ({ products_aggregate: { aggregate: { count: 0 } } }),
    });
    const group = (name: string) => ({ name, choices: [{ name: "A", priceDelta: "0" }] });
    const tooMany = await call("", "POST", {
      name: "Ramen",
      unitPrice: "980",
      options: [group("Size"), group("Broth"), group("Spice")],
    });
    expect(tooMany.status).toBe(400);
    const repeated = await call("", "POST", {
      name: "Ramen",
      unitPrice: "980",
      options: [
        {
          name: "Size",
          choices: [
            { name: "L", priceDelta: "0" },
            { name: "l", priceDelta: "1" },
          ],
        },
      ],
    });
    expect(repeated.status).toBe(400);
    const decimals = await call("", "POST", {
      name: "Ramen",
      unitPrice: "980",
      options: [{ name: "Size", choices: [{ name: "Large", priceDelta: "100.5" }] }],
    });
    expect(decimals.status).toBe(400);
    expect(await decimals.json()).toMatchObject({
      error: { message: expect.stringContaining("Size Large extra price") },
    });
    expect(h.calls.some((c) => c.op === "InsertProduct")).toBe(false);
  });

  it("re-checks options against a new currency", async () => {
    h.hasura({
      GetProduct: () => ({
        products: [
          productRow({
            options: [{ name: "Size", choices: [{ name: "L", price_delta: "1.50" }] }],
          }),
        ],
      }),
    });
    const res = await call(`/${PRODUCT_ID}`, "PATCH", { currency: "jpy", unitPrice: "500" });
    expect(res.status).toBe(400);
    expect(h.calls.some((c) => c.op === "UpdateProduct")).toBe(false);
  });

  it("rejects a price with more decimals than the currency has", async () => {
    h.hasura({
      CountProducts: () => ({ products_aggregate: { aggregate: { count: 0 } } }),
    });
    const res = await call("", "POST", { name: "Ramen", unitPrice: "980.5", currency: "jpy" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { message: expect.stringContaining("JPY") } });
  });

  it("maps a duplicate SKU to 409", async () => {
    h.hasura({
      ...profile(),
      CountProducts: () => ({ products_aggregate: { aggregate: { count: 0 } } }),
      InsertProduct: () =>
        new Response(
          JSON.stringify({ errors: [{ extensions: { code: "constraint-violation" } }] }),
        ),
    });
    const res = await call("", "POST", { name: "Kopi", unitPrice: "4", sku: "KOPI-O" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "sku_taken" } });
  });

  it("archives, and turning tracking off clears the low-stock mark", async () => {
    h.hasura({
      GetProduct: () => ({ products: [productRow()] }),
      UpdateProduct: ({ variables }) => ({
        update_products: { returning: [productRow(variables.set as Record<string, unknown>)] },
      }),
    });
    const res = await call(`/${PRODUCT_ID}`, "PATCH", { archived: true, stockQty: null });
    expect(res.status).toBe(200);
    const update = h.calls.find((c) => c.op === "UpdateProduct")?.variables;
    expect(update?.owner).toBe(h.userId("did:privy:alice"));
    expect(update?.set).toMatchObject({ stock_qty: null, low_stock_at: null });
    expect((update?.set as { archived_at?: string } | undefined)?.archived_at).toMatch(/^\d{4}-/);
  });

  it("404s another merchant's product", async () => {
    h.hasura({ GetProduct: () => ({ products: [] }) });
    expect((await call(`/${PRODUCT_ID}`, "PATCH", { name: "Mine now" })).status).toBe(404);
  });

  it("deletes the caller's product, owner from the session", async () => {
    h.hasura({ DeleteProduct: () => ({ delete_products: { affected_rows: 1 } }) });
    const res = await call(`/${PRODUCT_ID}`, "DELETE");
    expect(res.status).toBe(204);
    expect(h.calls.find((c) => c.op === "DeleteProduct")?.variables).toEqual({
      id: PRODUCT_ID,
      owner: h.userId("did:privy:alice"),
    });
  });

  it("404s deleting another merchant's product", async () => {
    h.hasura({ DeleteProduct: () => ({ delete_products: { affected_rows: 0 } }) });
    const res = await call(`/${PRODUCT_ID}`, "DELETE");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
  });

  describe("photos", () => {
    const jpeg = `data:image/jpeg;base64,${btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, ...Array(20).fill(0)))}`;

    it("stores a photo for the caller's product and returns its version", async () => {
      h.hasura({
        SetProductImage: ({ variables }) => {
          const set = variables.set as Record<string, unknown>;
          return { update_products: { returning: [productRow(set)] } };
        },
      });
      const res = await call(`/${PRODUCT_ID}/image`, "PUT", { image: jpeg });
      expect(res.status).toBe(200);
      const v = h.calls.find((c) => c.op === "SetProductImage")?.variables;
      expect(v?.owner).toBe(h.userId("did:privy:alice"));
      expect(v?.set).toMatchObject({ image_data: jpeg });
      const body = (await res.json()) as { imageVersion: string | null };
      expect(body.imageVersion).toMatch(/^\d{4}-/);
      expect(JSON.stringify(body)).not.toContain("base64");
    });

    it("rejects svg and mismatched bytes without touching the DB", async () => {
      h.hasura({});
      const svg = `data:image/svg+xml;base64,${btoa("<svg/>")}`;
      expect((await call(`/${PRODUCT_ID}/image`, "PUT", { image: svg })).status).toBe(400);
      const fake = `data:image/png;base64,${btoa("not really a png at all")}`;
      expect((await call(`/${PRODUCT_ID}/image`, "PUT", { image: fake })).status).toBe(400);
      expect(h.calls.some((c) => c.op === "SetProductImage")).toBe(false);
    });

    it("413s an oversized body", async () => {
      h.hasura({});
      const res = await call(`/${PRODUCT_ID}/image`, "PUT", {
        image: `${jpeg}${"A".repeat(300_000)}`,
      });
      expect(res.status).toBe(413);
    });

    it("404s another merchant's product, and removes with DELETE", async () => {
      h.hasura({ SetProductImage: () => ({ update_products: { returning: [] } }) });
      expect((await call(`/${PRODUCT_ID}/image`, "PUT", { image: jpeg })).status).toBe(404);
      expect((await call(`/${PRODUCT_ID}/image`, "DELETE")).status).toBe(404);
      const del = h.calls.filter((c) => c.op === "SetProductImage")[1]?.variables;
      expect(del?.set).toEqual({ image_data: null, image_updated_at: null });
    });

    it("serves only the caller's photos, by id", async () => {
      h.hasura({
        GetProductImages: () => ({ products: [{ id: PRODUCT_ID, image_data: jpeg }] }),
      });
      const res = await call(`/images?ids=${PRODUCT_ID},${PRODUCT_ID}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).toEqual({ images: { [PRODUCT_ID]: jpeg } });
      const v = h.calls.find((c) => c.op === "GetProductImages")?.variables;
      expect(v).toEqual({ owner: h.userId("did:privy:alice"), ids: [PRODUCT_ID] });
      expect((await call("/images?ids=nope")).status).toBe(400);
    });
  });
});
