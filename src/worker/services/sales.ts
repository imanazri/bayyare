// Sales: the POS cart, logged by hand (cash, other) or charged through a per-sale Solana Pay
// QR (optionally paid with a swap token that becomes USDC for the merchant: services/swap.ts). Prices come from the merchant's own products, never the client. Every state change is one
// transactional Postgres function (record_sale, open_sale, replace_payment_request, void_sale).
import type { PayAsset } from "@shared/domain";
import { baseUnitsToDecimalString, fiatToAssetBaseUnits } from "@shared/money/asset";
import { Decimal, parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";
import { tokenBaseUnitsToDecimalString } from "@shared/money/swap";
import { applyTax, formatTaxRate } from "@shared/money/tax";
import { optionLineName, optionsExtra } from "@shared/product-options";
import type {
  CartLine,
  checkoutInput,
  listSalesQuery,
  NextSaleNumberResponse,
  PaymentDto,
  PaymentRequestDto,
  recordSaleInput,
  SaleDto,
  SaleListResponse,
} from "@shared/schemas/sale";
import { SWAP_TOKENS, type SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import type { z } from "zod";
import type { NhostClient } from "../adapters/nhost/client";
import { getProductsByIds } from "../adapters/nhost/products";
import {
  getSale,
  lastSaleSeq,
  listSales as listSaleRows,
  openSale,
  type PaymentRecord,
  type PaymentRequestRecord,
  type PaymentRequestWrite,
  recordSale as recordSaleRow,
  replacePaymentRequest,
  type SaleLineWrite,
  type SaleRecord,
  type SaleTaxWrite,
  voidSale as voidSaleRow,
} from "../adapters/nhost/sales";
import type { AuthedUser } from "../env";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { getAssetPrices, type MarketDeps, priceForQuote } from "./market";
import { mintFor, type PayConfig } from "./pay-config";
import { assertPriceFits, isLowStock } from "./products";
import { loadOwnProfile, storeTax } from "./profile";
import { orderLine, saleNumber } from "./sale-number";
import { explorerUrl, newReference, transferRequestUrl } from "./solana-pay";
import { payWithEstimate } from "./swap";
import type { SwapConfig } from "./swap-config";

export type SaleDeps = {
  db: NhostClient;
  market: MarketDeps;
  pay: PayConfig;
  swap: SwapConfig;
  /** https origin wallets reach for swap transaction requests (/api/pay/:reference). */
  payBaseUrl: string | null;
  now: () => number;
};

export { orderLine, saleNumber } from "./sale-number";

/** "S-0042", "s42" or "42" → 42. */
export function parseSaleNumber(q: string): number | null {
  const m = /^(?:s-?)?0*(\d{1,9})$/i.exec(q.trim());
  return m?.[1] ? Number(m[1]) : null;
}

// ── Cart pricing ──────────────────────────────────────────────────────────────────────────

export type PricedCart = {
  currency: string;
  /** What the customer pays, tax included. */
  total: string;
  /** The store's tax on this sale; null when tax is off. */
  tax: SaleTaxWrite | null;
  lines: SaleLineWrite[];
};

/**
 * Prices a cart from the owner's own products. Product lines must exist, be active and share one
 * currency; custom lines take the sale currency (the products', or the merchant's base currency).
 * The store's tax comes from the merchant's saved settings, never the request, and is worked out
 * once on the whole sale.
 */
export async function priceCart(
  db: NhostClient,
  user: AuthedUser,
  lines: CartLine[],
): Promise<PricedCart> {
  const ids = [...new Set(lines.flatMap((l) => (l.productId ? [l.productId] : [])))];
  const [products, profile] = await Promise.all([
    withDb(() => getProductsByIds(db, user.userId, ids)),
    loadOwnProfile(db, user.userId),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const id of ids) {
    const p = byId.get(id);
    if (!p)
      throw new AppError(400, "product_unavailable", "A product in the cart no longer exists");
    if (p.archivedAt) {
      throw new AppError(
        400,
        "product_unavailable",
        `${p.name} is archived. Remove it from the cart.`,
      );
    }
  }
  const currencies = new Set(products.map((p) => p.currency));
  if (currencies.size > 1) {
    throw new AppError(
      400,
      "mixed_currencies",
      "Products in one sale must share a currency. Split the sale.",
    );
  }
  const currency = [...currencies][0] ?? profile.reportingCurrency;

  let linesSum = new Decimal(0);
  const priced: SaleLineWrite[] = lines.map((l) => {
    const product = l.productId ? byId.get(l.productId) : undefined;
    const picks = l.options ?? [];
    let unitPrice: Decimal;
    if (product) {
      // One choice per option group, priced from the DB like the product itself.
      const extra = optionsExtra(product.options, picks);
      if (!extra) {
        const groups = product.options.map((g) => g.name.toLowerCase()).join(" and ");
        throw new AppError(
          400,
          "invalid_option",
          groups ? `Choose the ${groups} for ${product.name}` : `${product.name} has no options`,
        );
      }
      unitPrice = parseDecimal(product.unitPrice).add(extra);
    } else {
      unitPrice = parseDecimal(
        assertPriceFits(l.unitPrice ?? "", currency, `${l.name ?? "Item"}'s price`),
      );
    }
    const lineTotal = unitPrice.mul(l.qty);
    linesSum = linesSum.add(lineTotal);
    return {
      productId: product?.id ?? null,
      name: product ? optionLineName(product.name, picks) : (l.name ?? "Item"),
      sku: product?.sku ?? null,
      unitPrice: formatFiatAmount(unitPrice, currency),
      qty: l.qty,
      lineTotal: formatFiatAmount(lineTotal, currency),
    };
  });
  const rule = storeTax(profile);
  const taxed = applyTax(linesSum, rule, currency);
  return {
    currency,
    total: formatFiatAmount(taxed.total, currency),
    tax: rule && {
      name: rule.name,
      rate: rule.rate,
      inclusive: rule.inclusive,
      amount: formatFiatAmount(taxed.tax, currency),
      registrationNo: rule.registrationNo,
    },
    lines: priced,
  };
}

// ── Manual sales ──────────────────────────────────────────────────────────────────────────

/** Clock skew allowed on a logged sale's time (phones drift). */
const FUTURE_SKEW_MS = 5 * 60 * 1000;

export async function recordSale(
  deps: SaleDeps,
  user: AuthedUser,
  input: z.output<typeof recordSaleInput>,
): Promise<SaleDto> {
  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : null;
  if (occurredAt && occurredAt.getTime() > deps.now() + FUTURE_SKEW_MS) {
    throw new AppError(400, "invalid_request", "A sale can't be in the future");
  }
  const cart = await priceCart(deps.db, user, input.lines);
  const id = await withDb(() =>
    recordSaleRow(deps.db, {
      ownerUserId: user.userId,
      channel: input.channel,
      currency: cart.currency,
      total: cart.total,
      tax: cart.tax,
      note: input.note ?? null,
      occurredAt: occurredAt?.toISOString() ?? null,
      lines: cart.lines,
    }),
  );
  if (!id) throw new AppError(503, "database_unavailable", "Couldn't record the sale. Try again.");
  return getSaleDto(deps, user, id);
}

// ── Solana QR sales ───────────────────────────────────────────────────────────────────────

/**
 * A fresh quote for `total` in `asset`: exact base units, rounded up, from a fresh price. With
 * `payToken` the customer pays with that token instead, swapped into exactly this USDC amount.
 */
async function quote(
  deps: SaleDeps,
  recipient: string,
  currency: string,
  total: string,
  asset: PayAsset,
  payToken?: SwapToken,
): Promise<PaymentRequestWrite> {
  if (payToken && asset !== "USDC") {
    throw new AppError(400, "invalid_request", "A swap pays the merchant in USDC");
  }
  const mint = mintFor(deps.pay, asset);
  const fiat = parseDecimal(total);
  if (fiat.lte(0)) throw new AppError(400, "invalid_request", "A QR sale needs a total above zero");
  const prices = await getAssetPrices(deps.market, currency);
  const q = priceForQuote(deps.market, prices, asset);
  const amountBaseUnits = fiatToAssetBaseUnits(fiat, q.price, asset);
  const payWith = payToken
    ? await payWithEstimate({ market: deps.market, swap: deps.swap }, payToken, amountBaseUnits)
    : null;
  return {
    asset,
    mint,
    decimals: PAY_TOKENS[asset].decimals,
    amountBaseUnits,
    reference: newReference(),
    recipientWallet: recipient,
    network: deps.pay.network,
    price: q.price.toFixed(),
    priceAt: q.priceAt,
    atPar: q.atPar,
    expiresAt: new Date(deps.now() + deps.pay.requestTtlSeconds * 1000).toISOString(),
    payWith,
  };
}

/** Paying with another coin needs the store to accept them (onboarding, or Profile → Wallet). */
async function assertSwapAccepted(
  db: NhostClient,
  user: AuthedUser,
  payToken: SwapToken | undefined,
): Promise<void> {
  if (!payToken) return;
  const profile = await loadOwnProfile(db, user.userId);
  if (!profile.acceptSwapTokens) {
    throw new AppError(
      409,
      "swap_disabled",
      "This store doesn't take other coins. Turn them on in Profile.",
    );
  }
}

function requireWallet(user: AuthedUser): string {
  if (!user.walletAddress) {
    throw new AppError(
      409,
      "wallet_missing",
      "Your wallet isn't ready yet. Reload in a moment and try again.",
    );
  }
  return user.walletAddress;
}

export async function checkout(
  deps: SaleDeps,
  user: AuthedUser,
  input: z.output<typeof checkoutInput>,
): Promise<SaleDto> {
  const recipient = requireWallet(user);
  await assertSwapAccepted(deps.db, user, input.payToken);
  const cart = await priceCart(deps.db, user, input.lines);
  const request = await quote(
    deps,
    recipient,
    cart.currency,
    cart.total,
    input.asset,
    input.payToken,
  );
  const id = await withDb(() =>
    openSale(deps.db, {
      ownerUserId: user.userId,
      currency: cart.currency,
      total: cart.total,
      tax: cart.tax,
      note: input.note ?? null,
      lines: cart.lines,
      request,
    }),
  );
  if (!id) throw new AppError(503, "database_unavailable", "Couldn't start the sale. Try again.");
  return getSaleDto(deps, user, id);
}

/** Show a fresh QR for an open (or expired, unpaid) QR sale, in `asset`. */
export async function switchAsset(
  deps: SaleDeps,
  user: AuthedUser,
  saleId: string,
  asset: PayAsset,
  payToken?: SwapToken,
): Promise<SaleDto> {
  const recipient = requireWallet(user);
  const sale = await loadOwnSale(deps.db, user, saleId);
  if (sale.channel !== "solana_qr" || !["awaiting_payment", "expired"].includes(sale.status)) {
    throw new AppError(409, "sale_closed", "This sale can't be paid any more");
  }
  await assertSwapAccepted(deps.db, user, payToken);
  const request = await quote(deps, recipient, sale.currency, sale.total, asset, payToken);
  const id = await withDb(() => replacePaymentRequest(deps.db, user.userId, saleId, request));
  if (!id) throw new AppError(409, "sale_closed", "This sale can't be paid any more");
  return getSaleDto(deps, user, saleId);
}

export async function voidSale(deps: SaleDeps, user: AuthedUser, saleId: string): Promise<SaleDto> {
  const sale = await loadOwnSale(deps.db, user, saleId);
  const ok = await withDb(() => voidSaleRow(deps.db, user.userId, saleId));
  if (!ok) {
    throw new AppError(
      409,
      "cannot_void",
      sale.channel === "solana_qr" && sale.status === "paid"
        ? "A sale paid on Solana can't be voided. Refund the customer from your wallet."
        : "This sale can't be voided",
    );
  }
  return getSaleDto(deps, user, saleId);
}

// ── Reads ─────────────────────────────────────────────────────────────────────────────────

export async function loadOwnSale(
  db: NhostClient,
  user: AuthedUser,
  id: string,
): Promise<SaleRecord> {
  const sale = await withDb(() => getSale(db, user.userId, id));
  if (!sale) throw new AppError(404, "not_found", "Sale not found");
  return sale;
}

export async function getSaleDto(deps: SaleDeps, user: AuthedUser, id: string): Promise<SaleDto> {
  const [sale, profile] = await Promise.all([
    loadOwnSale(deps.db, user, id),
    loadOwnProfile(deps.db, user.userId),
  ]);
  let lowStock: SaleDto["lowStock"] = [];
  const productIds = [...new Set(sale.items.flatMap((i) => (i.productId ? [i.productId] : [])))];
  if (sale.status === "paid" && productIds.length > 0) {
    const products = await withDb(() => getProductsByIds(deps.db, user.userId, productIds));
    lowStock = products
      .filter(isLowStock)
      .map((p) => ({ id: p.id, name: p.name, stockQty: p.stockQty ?? 0 }));
  }
  return toSaleDto(sale, profile.businessName, lowStock, deps.payBaseUrl);
}

/** solana:<https link> for a swap request (Solana Pay transaction request), or null. */
export function transactionRequestUrl(reference: string, payBaseUrl: string | null): string | null {
  return payBaseUrl ? `solana:${payBaseUrl}/api/pay/${reference}` : null;
}

/** An https origin a customer's phone can reach (not localhost), so a wallet can fetch from it. */
export function isPublicHttps(base: string | null): base is string {
  if (!base) return false;
  try {
    const u = new URL(base);
    return (
      u.protocol === "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
      !u.hostname.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

export function toRequestDto(
  r: PaymentRequestRecord,
  sale: { seq: number; total: string; currency: string },
  label: string,
  payBaseUrl: string | null = null,
): PaymentRequestDto {
  const amount = baseUnitsToDecimalString(r.amountBaseUnits, r.asset);
  // A swap is always a transaction request. A direct payment is one too when wallets can reach
  // us (a wallet then can't drop the reference, services/pay-transaction.ts); on localhost it
  // stays a transfer request, and settlement falls back to amount matching.
  const txUrl =
    r.payWith || isPublicHttps(payBaseUrl) ? transactionRequestUrl(r.reference, payBaseUrl) : null;
  return {
    id: r.id,
    asset: r.asset,
    amount,
    amountBaseUnits: r.amountBaseUnits.toString(),
    recipient: r.recipientWallet,
    reference: r.reference,
    solanaPayUrl:
      txUrl ??
      transferRequestUrl({
        recipient: r.recipientWallet,
        amount,
        mint: r.mint,
        reference: r.reference,
        label,
        message: orderLine(sale),
      }),
    network: r.network,
    status: r.status,
    expiresAt: r.expiresAt,
    price: r.price,
    priceAt: r.priceAt,
    atPar: r.atPar,
    payWith: r.payWith
      ? {
          token: r.payWith.token,
          mint: r.payWith.mint,
          estimate: tokenBaseUnitsToDecimalString(r.payWith.estimateBaseUnits, r.payWith.decimals),
          priceUsd: r.payWith.priceUsd,
          priceAt: r.payWith.priceAt,
        }
      : null,
  };
}

export function toPaymentDto(p: PaymentRecord, network: string): PaymentDto {
  return {
    id: p.id,
    asset: p.asset,
    amount: baseUnitsToDecimalString(p.amountBaseUnits, p.asset),
    signature: p.signature,
    explorerUrl: explorerUrl(p.signature, network),
    payer: p.payerWallet,
    status: p.status,
    settledAt: p.blockTime ?? p.createdAt,
    value:
      p.valueCurrency && p.valueAmount && p.valuePrice && p.valueAt
        ? {
            currency: p.valueCurrency,
            amount: formatFiatAmount(parseDecimal(p.valueAmount), p.valueCurrency),
            price: p.valuePrice,
            at: p.valueAt,
          }
        : null,
    paidWith:
      p.paidWith && p.paidWith.baseUnits !== null
        ? {
            token: p.paidWith.token,
            amount: tokenBaseUnitsToDecimalString(
              p.paidWith.baseUnits,
              SWAP_TOKENS[p.paidWith.token].decimals,
            ),
          }
        : null,
  };
}

export function toSaleDto(
  sale: SaleRecord,
  businessName: string | null,
  lowStock: SaleDto["lowStock"] = [],
  payBaseUrl: string | null = null,
): SaleDto {
  const label = businessName?.trim() || "Shop";
  const current = sale.requests[0];
  const network = current?.network ?? "devnet";
  const fiat = (v: string) => formatFiatAmount(parseDecimal(v), sale.currency);
  const total = parseDecimal(sale.total);
  return {
    id: sale.id,
    number: saleNumber(sale.seq),
    channel: sale.channel,
    status: sale.status,
    reviewReason: sale.reviewReason,
    currency: sale.currency,
    subtotal: formatFiatAmount(
      sale.tax ? total.sub(parseDecimal(sale.tax.amount)) : total,
      sale.currency,
    ),
    tax: sale.tax && {
      name: sale.tax.name,
      rate: formatTaxRate(sale.tax.rate),
      inclusive: sale.tax.inclusive,
      amount: fiat(sale.tax.amount),
      registrationNo: sale.tax.registrationNo,
    },
    total: formatFiatAmount(total, sale.currency),
    note: sale.note,
    occurredAt: sale.occurredAt,
    paidAt: sale.paidAt,
    createdAt: sale.createdAt,
    items: sale.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      sku: i.sku,
      unitPrice: formatFiatAmount(parseDecimal(i.unitPrice), sale.currency),
      qty: i.qty,
      lineTotal: formatFiatAmount(parseDecimal(i.lineTotal), sale.currency),
    })),
    request: current ? toRequestDto(current, sale, label, payBaseUrl) : null,
    payments: sale.payments.map((p) =>
      toPaymentDto(p, sale.requests.find((r) => r.id === p.requestId)?.network ?? network),
    ),
    lowStock,
  };
}

/** Inclusive UTC calendar dates → [from 00:00, to + 1 day 00:00). */
export function dayRange(from: string, to: string): { fromIso: string; toIso: string } {
  const end = new Date(`${to}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { fromIso: `${from}T00:00:00.000Z`, toIso: end.toISOString() };
}

/**
 * The number the merchant's next sale will most likely get, for the till to show above the cart.
 * Indicative: the sale functions assign the real one, so a sale from another till can take it.
 */
export async function nextSaleNumber(
  deps: SaleDeps,
  user: AuthedUser,
): Promise<NextSaleNumberResponse> {
  const last = await withDb(() => lastSaleSeq(deps.db, user.userId));
  return { number: saleNumber(last + 1) };
}

export async function listSales(
  deps: SaleDeps,
  user: AuthedUser,
  query: z.output<typeof listSalesQuery>,
): Promise<SaleListResponse> {
  const seq = query.q ? parseSaleNumber(query.q) : undefined;
  if (seq === null) return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
  const range =
    query.from || query.to
      ? dayRange(query.from ?? "1970-01-01", query.to ?? "9999-12-30")
      : undefined;
  const { items, total } = await withDb(() =>
    listSaleRows(deps.db, user.userId, {
      fromIso: query.from ? range?.fromIso : undefined,
      toIso: query.to ? range?.toIso : undefined,
      channel: query.channel,
      status: query.status,
      seq,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    }),
  );
  return {
    items: items.map((s) => ({
      id: s.id,
      number: saleNumber(s.seq),
      channel: s.channel,
      status: s.status,
      currency: s.currency,
      total: formatFiatAmount(parseDecimal(s.total), s.currency),
      units: s.units,
      asset: s.asset,
      payToken: s.payToken,
      occurredAt: s.occurredAt,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
