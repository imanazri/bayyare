import { z } from "zod";
import {
  ManualChannel,
  PayAsset,
  type PaymentRequestStatus,
  type PaymentStatus,
  SaleChannel,
  SaleStatus,
} from "../domain";
import { OPTION_LIMITS } from "../product-options";
import { SwapToken } from "../swap-tokens";
import { decimalString, isoDate, optionalText, uuid } from "./common";

export const SALE_LIMITS = {
  /** Lines per sale. */
  lines: 50,
  /** Units per line. */
  qty: 9999,
  note: 200,
  customName: 80,
} as const;

/**
 * One cart line: a catalogue product (price comes from the database, never the client), or a
 * custom line with its own name and price.
 */
export const cartLine = z
  .object({
    productId: uuid.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Name the item")
      .max(SALE_LIMITS.customName, `Keep it under ${SALE_LIMITS.customName} characters`)
      .optional(),
    unitPrice: decimalString("Price", 3).optional(),
    /** A product's picked choices, one per option group in order. */
    options: z
      .array(z.string().trim().min(1).max(OPTION_LIMITS.name))
      .max(OPTION_LIMITS.groups)
      .optional(),
    qty: z
      .number("Enter a quantity")
      .int("Enter a whole number")
      .min(1, "At least 1")
      .max(SALE_LIMITS.qty, "That's too many"),
  })
  .refine(
    (l) =>
      l.productId !== undefined
        ? l.name === undefined && l.unitPrice === undefined
        : l.name !== undefined && l.unitPrice !== undefined && !l.options?.length,
    "Each line is a product, or a custom item with a name and price",
  );
export type CartLine = z.input<typeof cartLine>;

const lines = z
  .array(cartLine)
  .min(1, "Add an item")
  .max(SALE_LIMITS.lines, `At most ${SALE_LIMITS.lines} lines`);

/** POST /api/sales — a cash or other sale the merchant logs by hand. Paid at once. */
export const recordSaleInput = z.object({
  channel: z.enum(ManualChannel),
  lines,
  note: optionalText(SALE_LIMITS.note),
  /** When it happened, for logging past sales. Defaults to now; never in the future. */
  occurredAt: z.iso.datetime({ offset: true }).optional(),
});
export type RecordSaleInput = z.input<typeof recordSaleInput>;

/**
 * `payToken`: the customer pays with a curated Solana token, swapped into USDC for the merchant in
 * the same transaction (src/shared/swap-tokens.ts). Only with `asset: "USDC"`.
 */
const payWith = {
  asset: z.enum(PayAsset),
  payToken: z.enum(SwapToken).optional(),
};
const swapsIntoUsdc = (v: { asset: PayAsset; payToken?: SwapToken | undefined }) =>
  !v.payToken || v.asset === "USDC";
const swapsIntoUsdcError = { message: "A swap pays the merchant in USDC", path: ["payToken"] };

/** POST /api/sales/checkout — open a Solana QR sale and its first payment request. */
export const checkoutInput = z
  .object({ lines, ...payWith, note: optionalText(SALE_LIMITS.note) })
  .refine(swapsIntoUsdc, swapsIntoUsdcError);
export type CheckoutInput = z.input<typeof checkoutInput>;

/** POST /api/sales/:id/request — switch the open QR sale to another asset (a fresh quote). */
export const switchAssetInput = z.object(payWith).refine(swapsIntoUsdc, swapsIntoUsdcError);

/** GET /api/sales */
export const listSalesQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    channel: z.enum(SaleChannel).optional(),
    status: z.enum(SaleStatus).optional(),
    /** Sale number, e.g. "S-0042" or "42". */
    q: z.string().trim().max(20).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: "The start date can't be after the end date",
    path: ["to"],
  });
export type ListSalesQuery = z.input<typeof listSalesQuery>;

export type SaleItemDto = {
  productId: string | null;
  /** Name and SKU as they were at the sale. */
  name: string;
  sku: string | null;
  unitPrice: string;
  qty: number;
  lineTotal: string;
};

export type PaymentRequestDto = {
  id: string;
  asset: PayAsset;
  /** Exact amount the customer pays, at the asset's full scale ("12.345678"). */
  amount: string;
  amountBaseUnits: string;
  /** The merchant's wallet. */
  recipient: string;
  reference: string;
  /**
   * The solana: URL the QR encodes: a transfer request, or (when `payWith` is set) a transaction
   * request link to /api/pay/:reference that builds the swap-and-pay transaction.
   */
  solanaPayUrl: string;
  network: string;
  status: PaymentRequestStatus;
  expiresAt: string;
  /** Price of 1 unit of the asset in the sale currency used for this quote. */
  price: string;
  priceAt: string;
  /** Quoted 1:1 because the sale currency is the stablecoin's peg currency. */
  atPar: boolean;
  /**
   * Set when the customer pays with a swap token: `asset` is then USDC (what the merchant gets)
   * and this is the indicative token amount at the quote's price. The exact amount is fixed when
   * the customer's wallet asks for the transaction.
   */
  payWith: {
    token: SwapToken;
    mint: string;
    /** Indicative, at the token's full scale ("4.351818"). */
    estimate: string;
    /** USD price of one token used for the estimate (CoinGecko on-chain). */
    priceUsd: string;
    priceAt: string;
  } | null;
};

export type PaymentDto = {
  id: string;
  asset: PayAsset;
  amount: string;
  signature: string;
  explorerUrl: string;
  payer: string;
  status: PaymentStatus;
  settledAt: string;
  /** Fiat value captured at settlement (sale currency). Indicative, never rewritten. */
  value: { currency: string; amount: string; price: string; at: string } | null;
  /** What the customer actually spent when they paid with a swap token (from the chain). */
  paidWith: { token: SwapToken; amount: string } | null;
};

/** The store's tax as it was when the sale was made (frozen with the sale). */
export type SaleTaxDto = {
  name: string;
  /** Percent ("6", "8.25"). */
  rate: string;
  /** Prices included it; otherwise it was added on top. */
  inclusive: boolean;
  amount: string;
  registrationNo: string | null;
};

export type SaleDto = {
  id: string;
  number: string;
  channel: SaleChannel;
  status: SaleStatus;
  reviewReason: string | null;
  currency: string;
  /** Before tax: the lines' sum when tax was added, or the total less the tax it included. */
  subtotal: string;
  /** Null when the sale has no tax. */
  tax: SaleTaxDto | null;
  /** What the customer paid, tax included. */
  total: string;
  note: string | null;
  occurredAt: string;
  paidAt: string | null;
  createdAt: string;
  items: SaleItemDto[];
  /** The current QR request (active, or the last one), for solana_qr sales. */
  request: PaymentRequestDto | null;
  payments: PaymentDto[];
  /** Products in this sale that are now low on stock (after a paid sale). */
  lowStock: { id: string; name: string; stockQty: number }[];
};

export type SaleListItem = {
  id: string;
  number: string;
  channel: SaleChannel;
  status: SaleStatus;
  currency: string;
  total: string;
  units: number;
  /** Asset of the settled (or current) payment, for QR sales. */
  asset: PayAsset | null;
  /** The swap token the customer paid with (or is paying with), when any. */
  payToken: SwapToken | null;
  occurredAt: string;
};

export type SaleListResponse = {
  items: SaleListItem[];
  total: number;
  page: number;
  pageSize: number;
};

/** GET /api/sales/next-number — the number the next sale will most likely get ("S-0043"). */
export type NextSaleNumberResponse = { number: string };

/** POST /api/sales/:id/sync — the sale, plus whether a payment is visible but not final yet. */
export type SaleSyncResponse = {
  sale: SaleDto;
  /** confirming: a matching transaction is confirmed and waiting for finality. */
  onChain: "none" | "confirming" | "finalized";
};
