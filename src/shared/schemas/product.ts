import { z } from "zod";
import { PRODUCT_IMAGE, productImageMime } from "../product-image";
import { OPTION_LIMITS, type OptionGroup } from "../product-options";
import { currencyCode, decimalString, optionalText } from "./common";

export const PRODUCT_LIMITS = {
  name: 80,
  sku: 40,
  /** Stock counts are quantities (not money), so plain integers are fine. */
  maxStock: 1_000_000,
} as const;

const stockCount = z
  .number("Enter a whole number")
  .int("Enter a whole number")
  .min(-PRODUCT_LIMITS.maxStock, "That's too low")
  .max(PRODUCT_LIMITS.maxStock, "That's too many");

const optionName = (what: string) =>
  z
    .string()
    .trim()
    .min(1, `Name the ${what}`)
    .max(OPTION_LIMITS.name, `Keep it under ${OPTION_LIMITS.name} characters`);

const unique = (names: string[]) =>
  new Set(names.map((n) => n.toLowerCase())).size === names.length;

/** One option group: "Size" with S / M / L, each choice optionally adding to the price. */
export const productOptionGroup = z.object({
  name: optionName("option"),
  choices: z
    .array(z.object({ name: optionName("choice"), priceDelta: decimalString("Extra price", 3) }))
    .min(1, "Add a choice")
    .max(OPTION_LIMITS.choices, `At most ${OPTION_LIMITS.choices} choices`)
    .refine((cs) => unique(cs.map((c) => c.name)), "Each choice needs its own name"),
});

const productOptions = z
  .array(productOptionGroup)
  .max(OPTION_LIMITS.groups, `At most ${OPTION_LIMITS.groups} options`)
  .refine((gs) => unique(gs.map((g) => g.name)), "Each option needs its own name");

const productFields = {
  name: z
    .string()
    .trim()
    .min(1, "Enter a name")
    .max(PRODUCT_LIMITS.name, `Keep it under ${PRODUCT_LIMITS.name} characters`),
  sku: optionalText(PRODUCT_LIMITS.sku),
  /** Fiat price as a decimal string. The server checks it fits the currency's minor units. */
  unitPrice: decimalString("Price", 3),
  /** Defaults to the merchant's base currency on create. */
  currency: currencyCode.optional(),
  /** null = stock isn't tracked for this product. */
  stockQty: stockCount.nullable().optional(),
  /** Flag the product as low on stock at or below this count. */
  lowStockAt: z
    .number("Enter a whole number")
    .int("Enter a whole number")
    .min(0, "Can't be negative")
    .max(PRODUCT_LIMITS.maxStock, "That's too many")
    .nullable()
    .optional(),
  /** Up to two option groups; [] = none. */
  options: productOptions.optional(),
};

/** POST /api/products */
export const createProductInput = z.object(productFields);
export type CreateProductInput = z.input<typeof createProductInput>;

/** PATCH /api/products/:id — omitted fields stay unchanged. `archived` hides it from the till. */
export const updateProductInput = z
  .object({ ...productFields, archived: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type UpdateProductInput = z.input<typeof updateProductInput>;

/** GET /api/products */
export const listProductsQuery = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.enum(["active", "archived", "all"]).default("active"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListProductsQuery = z.input<typeof listProductsQuery>;

/** PUT /api/products/:id/image — a small square photo as a data URL (the editor makes it). */
export const productImageInput = z.object({
  image: z
    .string()
    .max(PRODUCT_IMAGE.maxChars, "That photo is too large")
    .refine((v) => productImageMime(v) !== null, "Use a JPEG, PNG or WebP photo"),
});
export type ProductImageInput = z.input<typeof productImageInput>;

/** GET /api/products/images?ids=a,b,c — photos for up to 100 of the caller's products. */
export const productImagesQuery = z.object({
  ids: z
    .string()
    .transform((v) => [...new Set(v.split(",").filter(Boolean))])
    .pipe(z.array(z.uuid("Product not found")).min(1).max(100)),
});

export type ProductImagesResponse = {
  /** Data URLs by product id. Products without a photo (or not the caller's) are missing. */
  images: Record<string, string>;
};

export type ProductDto = {
  id: string;
  name: string;
  sku: string | null;
  /** Fiat decimal string at the currency's minor units. */
  unitPrice: string;
  currency: string;
  /** null = not tracked. May be negative when more was sold than was counted. */
  stockQty: number | null;
  lowStockAt: number | null;
  /** Tracked and at or below lowStockAt (or below zero). */
  lowStock: boolean;
  archived: boolean;
  /** Changes whenever the photo does; null = no photo. Fetch it from /api/products/images. */
  imageVersion: string | null;
  /** Option groups the till asks for; extra prices at the currency's minor units. */
  options: OptionGroup[];
  createdAt: string;
  updatedAt: string;
};

export type ProductListResponse = {
  items: ProductDto[];
  total: number;
  page: number;
  pageSize: number;
};
