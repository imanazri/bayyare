// The merchant's catalogue. Prices are fiat decimal strings checked against the currency's minor
// units; stock is an optional count the sale functions decrement.
import { parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount, roundFiat } from "@shared/money/fiat";
import { productImageMime } from "@shared/product-image";
import type { OptionGroup } from "@shared/product-options";
import type {
  createProductInput,
  listProductsQuery,
  ProductDto,
  ProductImagesResponse,
  ProductListResponse,
  updateProductInput,
} from "@shared/schemas/product";
import type { z } from "zod";
import type { NhostClient } from "../adapters/nhost/client";
import {
  countProducts,
  deleteProduct as deleteProductRow,
  getProduct,
  getProductImages,
  insertProduct,
  listProducts as listProductRows,
  type ProductRecord,
  type ProductWrite,
  setProductImage,
  updateProduct as updateProductRow,
} from "../adapters/nhost/products";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { assertSupportedFiat, type MarketDeps } from "./market";
import { loadOwnProfile } from "./profile";

export type ProductDeps = { db: NhostClient; market: MarketDeps; maxProducts: number };

export function productDepsFromEnv(env: Env, db: NhostClient, market: MarketDeps): ProductDeps {
  return { db, market, maxProducts: Number(env.PRODUCT_MAX_COUNT) || 2000 };
}

/** Tracked, and at or below its low-stock mark (or below zero). */
export function isLowStock(p: { stockQty: number | null; lowStockAt: number | null }): boolean {
  if (p.stockQty === null) return false;
  return p.stockQty < 0 || (p.lowStockAt !== null && p.stockQty <= p.lowStockAt);
}

export function toProductDto(p: ProductRecord): ProductDto {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    unitPrice: formatPrice(p.unitPrice, p.currency),
    currency: p.currency,
    stockQty: p.stockQty,
    lowStockAt: p.lowStockAt,
    lowStock: isLowStock(p),
    archived: p.archivedAt !== null,
    imageVersion: p.imageUpdatedAt,
    options: p.options.map((g) => ({
      name: g.name,
      choices: g.choices.map((c) => ({
        name: c.name,
        priceDelta: formatPrice(c.priceDelta, p.currency),
      })),
    })),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** "12.5" in MYR → "12.50"; in JPY "1200.000" → "1200". */
export function formatPrice(value: string, currency: string): string {
  return formatFiatAmount(parseDecimal(value), currency);
}

/** Rejects a price with more decimals than the currency has (never rounds a price silently). */
export function assertPriceFits(price: string, currency: string, label = "Price"): string {
  const value = parseDecimal(price);
  const rounded = roundFiat(value, currency);
  if (!rounded.eq(value)) {
    throw new AppError(
      400,
      "invalid_request",
      `${label} has more decimals than ${currency.toUpperCase()} allows`,
    );
  }
  return rounded.toFixed();
}

/** Each choice's extra price must fit the currency, the same as the price itself. */
function checkOptions(groups: OptionGroup[], currency: string): OptionGroup[] {
  return groups.map((g) => ({
    name: g.name,
    choices: g.choices.map((c) => ({
      name: c.name,
      priceDelta: assertPriceFits(c.priceDelta, currency, `${g.name} ${c.name} extra price`),
    })),
  }));
}

const skuTaken = (codes: string[]) =>
  codes.includes("constraint-violation")
    ? new AppError(409, "sku_taken", "Another product already uses that SKU")
    : undefined;

export async function listProducts(
  deps: ProductDeps,
  user: AuthedUser,
  query: z.output<typeof listProductsQuery>,
): Promise<ProductListResponse> {
  const { items, total } = await withDb(() =>
    listProductRows(deps.db, user.userId, {
      q: query.q || undefined,
      status: query.status,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    }),
  );
  return { items: items.map(toProductDto), total, page: query.page, pageSize: query.pageSize };
}

export async function getProductDto(
  deps: ProductDeps,
  user: AuthedUser,
  id: string,
): Promise<ProductDto> {
  const row = await withDb(() => getProduct(deps.db, user.userId, id));
  if (!row) throw new AppError(404, "not_found", "Product not found");
  return toProductDto(row);
}

export async function createProduct(
  deps: ProductDeps,
  user: AuthedUser,
  input: z.output<typeof createProductInput>,
): Promise<ProductDto> {
  const count = await withDb(() => countProducts(deps.db, user.userId));
  if (count >= deps.maxProducts) {
    throw new AppError(409, "too_many_products", `You can have up to ${deps.maxProducts} products`);
  }
  const currency = input.currency ?? (await loadOwnProfile(deps.db, user.userId)).reportingCurrency;
  await assertSupportedFiat(deps.market, currency);
  const unitPrice = assertPriceFits(input.unitPrice, currency);
  const row = await withDb(
    () =>
      insertProduct(deps.db, user.userId, {
        name: input.name,
        sku: input.sku ?? null,
        unitPrice,
        currency,
        options: checkOptions(input.options ?? [], currency),
        stockQty: input.stockQty ?? null,
        lowStockAt:
          input.stockQty === null || input.stockQty === undefined
            ? null
            : (input.lowStockAt ?? null),
      }),
    skuTaken,
  );
  return toProductDto(row);
}

export async function updateProduct(
  deps: ProductDeps,
  user: AuthedUser,
  id: string,
  input: z.output<typeof updateProductInput>,
  now: () => Date = () => new Date(),
): Promise<ProductDto> {
  const current = await withDb(() => getProduct(deps.db, user.userId, id));
  if (!current) throw new AppError(404, "not_found", "Product not found");

  const set: ProductWrite = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.sku !== undefined) set.sku = input.sku;
  if (input.currency !== undefined && input.currency !== current.currency) {
    await assertSupportedFiat(deps.market, input.currency);
    set.currency = input.currency;
  }
  if (input.unitPrice !== undefined || set.currency !== undefined) {
    set.unitPrice = assertPriceFits(
      input.unitPrice ?? current.unitPrice,
      set.currency ?? current.currency,
    );
  }
  if (input.options !== undefined || set.currency !== undefined) {
    set.options = checkOptions(input.options ?? current.options, set.currency ?? current.currency);
  }
  if (input.stockQty !== undefined) set.stockQty = input.stockQty;
  if (input.lowStockAt !== undefined) set.lowStockAt = input.lowStockAt;
  // Turning tracking off clears the low-stock mark with it.
  if (input.stockQty === null) set.lowStockAt = null;
  if (input.archived !== undefined) {
    set.archivedAt = input.archived ? (current.archivedAt ?? now().toISOString()) : null;
  }

  const row = await withDb(() => updateProductRow(deps.db, user.userId, id, set), skuTaken);
  if (!row) throw new AppError(404, "not_found", "Product not found");
  return toProductDto(row);
}

/**
 * Permanently deletes a product. Past and open sales keep their own copy of the line (name, SKU,
 * price), so history and totals don't change; an open sale's line just stops taking stock.
 */
export async function deleteProduct(
  deps: ProductDeps,
  user: AuthedUser,
  id: string,
): Promise<void> {
  const deleted = await withDb(() => deleteProductRow(deps.db, user.userId, id));
  if (!deleted) throw new AppError(404, "not_found", "Product not found");
}

/** Sets the product's photo (already validated by the route schema; checked again here). */
export async function setImage(
  deps: ProductDeps,
  user: AuthedUser,
  id: string,
  image: string | null,
  now: () => Date = () => new Date(),
): Promise<ProductDto> {
  if (image !== null && productImageMime(image) === null) {
    throw new AppError(400, "invalid_request", "Use a JPEG, PNG or WebP photo");
  }
  const row = await withDb(() =>
    setProductImage(
      deps.db,
      user.userId,
      id,
      image === null ? null : { data: image, at: now().toISOString() },
    ),
  );
  if (!row) throw new AppError(404, "not_found", "Product not found");
  return toProductDto(row);
}

export async function getImages(
  deps: ProductDeps,
  user: AuthedUser,
  ids: string[],
): Promise<ProductImagesResponse> {
  const rows = await withDb(() => getProductImages(deps.db, user.userId, ids));
  return { images: Object.fromEntries(rows.map((r) => [r.id, r.data])) };
}
