// app.products operations. Every query filters by the owner passed in by a service (the admin
// secret bypasses Hasura permissions). snake_case → camelCase here; no business rules.
import type { OptionGroup } from "@shared/product-options";
import type { NhostClient } from "./client";

export type ProductRecord = {
  id: string;
  ownerUserId: string;
  name: string;
  sku: string | null;
  /** numeric(20,3) as Hasura returns it (a string). */
  unitPrice: string;
  currency: string;
  stockQty: number | null;
  lowStockAt: number | null;
  archivedAt: string | null;
  /** null = no photo. The photo itself (image_data) is only read by getProductImages. */
  imageUpdatedAt: string | null;
  /** Option groups, extra prices as stored (decimal strings). [] = none. */
  options: OptionGroup[];
  createdAt: string;
  updatedAt: string;
};

/** How app.products.options stores a group (jsonb). */
type OptionGroupRow = { name: string; choices: { name: string; price_delta: string }[] };

type ProductRow = {
  id: string;
  owner_user_id: string;
  name: string;
  sku: string | null;
  unit_price: string | number;
  currency: string;
  stock_qty: number | null;
  low_stock_at: number | null;
  archived_at: string | null;
  image_updated_at?: string | null;
  options?: unknown;
  created_at: string;
  updated_at: string;
};

export const PRODUCT_FIELDS =
  "id owner_user_id name sku unit_price currency stock_qty low_stock_at archived_at image_updated_at options created_at updated_at";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Reads the jsonb column; anything not shaped like a group is dropped rather than trusted. */
function toOptionGroups(value: unknown): OptionGroup[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((g): OptionGroup[] => {
    if (!isRecord(g) || typeof g.name !== "string" || !Array.isArray(g.choices)) return [];
    const choices = g.choices.flatMap((c) =>
      isRecord(c) && typeof c.name === "string"
        ? [{ name: c.name, priceDelta: String(c.price_delta ?? "0") }]
        : [],
    );
    return choices.length ? [{ name: g.name, choices }] : [];
  });
}

const toOptionRows = (groups: OptionGroup[]): OptionGroupRow[] =>
  groups.map((g) => ({
    name: g.name,
    choices: g.choices.map((c) => ({ name: c.name, price_delta: c.priceDelta })),
  }));

export const toProductRecord = (r: ProductRow): ProductRecord => ({
  id: r.id,
  ownerUserId: r.owner_user_id,
  name: r.name,
  sku: r.sku,
  unitPrice: String(r.unit_price),
  currency: r.currency,
  stockQty: r.stock_qty,
  lowStockAt: r.low_stock_at,
  archivedAt: r.archived_at,
  imageUpdatedAt: r.image_updated_at ?? null,
  options: toOptionGroups(r.options),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const LIST = `query ListProducts($where: products_bool_exp!, $limit: Int!, $offset: Int!) {
  products(where: $where, order_by: [{ name: asc }, { id: asc }], limit: $limit, offset: $offset) { ${PRODUCT_FIELDS} }
  products_aggregate(where: $where) { aggregate { count } }
}`;

export async function listProducts(
  db: NhostClient,
  ownerUserId: string,
  filter: { q?: string; status: "active" | "archived" | "all"; limit: number; offset: number },
): Promise<{ items: ProductRecord[]; total: number }> {
  const and: Record<string, unknown>[] = [{ owner_user_id: { _eq: ownerUserId } }];
  if (filter.status === "active") and.push({ archived_at: { _is_null: true } });
  if (filter.status === "archived") and.push({ archived_at: { _is_null: false } });
  if (filter.q) {
    // Hasura escapes the value; % and _ in the search text are treated as wildcards, which is fine.
    const pattern = `%${filter.q}%`;
    and.push({ _or: [{ name: { _ilike: pattern } }, { sku: { _ilike: pattern } }] });
  }
  const data = await db.request<{
    products: ProductRow[];
    products_aggregate: { aggregate: { count: number } | null };
  }>(LIST, { where: { _and: and }, limit: filter.limit, offset: filter.offset });
  return {
    items: data.products.map(toProductRecord),
    total: data.products_aggregate.aggregate?.count ?? 0,
  };
}

const BY_IDS = `query GetProductsByIds($owner: uuid!, $ids: [uuid!]!) {
  products(where: { owner_user_id: { _eq: $owner }, id: { _in: $ids } }) { ${PRODUCT_FIELDS} }
}`;

/** Only the owner's own products come back; unknown ids are simply missing. */
export async function getProductsByIds(
  db: NhostClient,
  ownerUserId: string,
  ids: string[],
): Promise<ProductRecord[]> {
  if (ids.length === 0) return [];
  const data = await db.request<{ products: ProductRow[] }>(BY_IDS, { owner: ownerUserId, ids });
  return data.products.map(toProductRecord);
}

const COUNT = `query CountProducts($owner: uuid!) {
  products_aggregate(where: { owner_user_id: { _eq: $owner } }) { aggregate { count } }
}`;

export async function countProducts(db: NhostClient, ownerUserId: string): Promise<number> {
  const data = await db.request<{ products_aggregate: { aggregate: { count: number } | null } }>(
    COUNT,
    { owner: ownerUserId },
  );
  return data.products_aggregate.aggregate?.count ?? 0;
}

const TRACKED = `query TrackedProducts($owner: uuid!, $limit: Int!) {
  products(
    where: { owner_user_id: { _eq: $owner }, archived_at: { _is_null: true }, stock_qty: { _is_null: false } }
    order_by: [{ stock_qty: asc }, { name: asc }]
    limit: $limit
  ) { ${PRODUCT_FIELDS} }
}`;

/** Active products with stock tracking, lowest stock first. */
export async function listTrackedProducts(
  db: NhostClient,
  ownerUserId: string,
  limit: number,
): Promise<ProductRecord[]> {
  const data = await db.request<{ products: ProductRow[] }>(TRACKED, { owner: ownerUserId, limit });
  return data.products.map(toProductRecord);
}

const ALL = `query AllProducts($owner: uuid!, $limit: Int!) {
  products(where: { owner_user_id: { _eq: $owner } }, order_by: [{ name: asc }, { id: asc }], limit: $limit) { ${PRODUCT_FIELDS} }
}`;

export async function listAllProducts(
  db: NhostClient,
  ownerUserId: string,
  limit: number,
): Promise<ProductRecord[]> {
  const data = await db.request<{ products: ProductRow[] }>(ALL, { owner: ownerUserId, limit });
  return data.products.map(toProductRecord);
}

export type ProductWrite = {
  name?: string;
  sku?: string | null;
  unitPrice?: string;
  currency?: string;
  stockQty?: number | null;
  lowStockAt?: number | null;
  archivedAt?: string | null;
  options?: OptionGroup[];
};

function toColumns(values: ProductWrite): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  if (values.name !== undefined) set.name = values.name;
  if (values.sku !== undefined) set.sku = values.sku;
  if (values.unitPrice !== undefined) set.unit_price = values.unitPrice;
  if (values.currency !== undefined) set.currency = values.currency;
  if (values.stockQty !== undefined) set.stock_qty = values.stockQty;
  if (values.lowStockAt !== undefined) set.low_stock_at = values.lowStockAt;
  if (values.archivedAt !== undefined) set.archived_at = values.archivedAt;
  if (values.options !== undefined) set.options = toOptionRows(values.options);
  return set;
}

const INSERT = `mutation InsertProduct($object: products_insert_input!) {
  insert_products_one(object: $object) { ${PRODUCT_FIELDS} }
}`;

export async function insertProduct(
  db: NhostClient,
  ownerUserId: string,
  values: ProductWrite & { name: string; unitPrice: string; currency: string },
): Promise<ProductRecord> {
  const data = await db.request<{ insert_products_one: ProductRow }>(INSERT, {
    object: { ...toColumns(values), owner_user_id: ownerUserId },
  });
  return toProductRecord(data.insert_products_one);
}

const UPDATE = `mutation UpdateProduct($id: uuid!, $owner: uuid!, $set: products_set_input!) {
  update_products(where: { id: { _eq: $id }, owner_user_id: { _eq: $owner } }, _set: $set) {
    returning { ${PRODUCT_FIELDS} }
  }
}`;

/** null when the product doesn't exist or isn't the owner's. */
export async function updateProduct(
  db: NhostClient,
  ownerUserId: string,
  id: string,
  values: ProductWrite,
): Promise<ProductRecord | null> {
  const data = await db.request<{ update_products: { returning: ProductRow[] } }>(UPDATE, {
    id,
    owner: ownerUserId,
    set: toColumns(values),
  });
  const row = data.update_products.returning[0];
  return row ? toProductRecord(row) : null;
}

const GET = `query GetProduct($id: uuid!, $owner: uuid!) {
  products(where: { id: { _eq: $id }, owner_user_id: { _eq: $owner } }, limit: 1) { ${PRODUCT_FIELDS} }
}`;

export async function getProduct(
  db: NhostClient,
  ownerUserId: string,
  id: string,
): Promise<ProductRecord | null> {
  const data = await db.request<{ products: ProductRow[] }>(GET, { id, owner: ownerUserId });
  const row = data.products[0];
  return row ? toProductRecord(row) : null;
}

const SET_IMAGE = `mutation SetProductImage($id: uuid!, $owner: uuid!, $set: products_set_input!) {
  update_products(where: { id: { _eq: $id }, owner_user_id: { _eq: $owner } }, _set: $set) {
    returning { ${PRODUCT_FIELDS} }
  }
}`;

/** Sets (or with null, removes) the photo. null when the product isn't the owner's. */
export async function setProductImage(
  db: NhostClient,
  ownerUserId: string,
  id: string,
  image: { data: string; at: string } | null,
): Promise<ProductRecord | null> {
  const data = await db.request<{ update_products: { returning: ProductRow[] } }>(SET_IMAGE, {
    id,
    owner: ownerUserId,
    set: { image_data: image?.data ?? null, image_updated_at: image?.at ?? null },
  });
  const row = data.update_products.returning[0];
  return row ? toProductRecord(row) : null;
}

const IMAGES = `query GetProductImages($owner: uuid!, $ids: [uuid!]!) {
  products(where: { owner_user_id: { _eq: $owner }, id: { _in: $ids }, image_data: { _is_null: false } }) {
    id image_data
  }
}`;

/** Photos of the owner's products among `ids`; others are simply missing. */
export async function getProductImages(
  db: NhostClient,
  ownerUserId: string,
  ids: string[],
): Promise<{ id: string; data: string }[]> {
  const data = await db.request<{ products: { id: string; image_data: string | null }[] }>(IMAGES, {
    owner: ownerUserId,
    ids,
  });
  return data.products.flatMap((r) => (r.image_data ? [{ id: r.id, data: r.image_data }] : []));
}

const DELETE = `mutation DeleteProduct($id: uuid!, $owner: uuid!) {
  delete_products(where: { id: { _eq: $id }, owner_user_id: { _eq: $owner } }) { affected_rows }
}`;

/**
 * Deletes the owner's product. Its sale lines keep their name, SKU and price; the database nulls
 * their `product_id` (on delete set null). false when it doesn't exist or isn't the owner's.
 */
export async function deleteProduct(
  db: NhostClient,
  ownerUserId: string,
  id: string,
): Promise<boolean> {
  const data = await db.request<{ delete_products: { affected_rows: number } }>(DELETE, {
    id,
    owner: ownerUserId,
  });
  return data.delete_products.affected_rows > 0;
}
