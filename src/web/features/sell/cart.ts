// The till's cart: pure state transitions, no React, no DOM, no fetch. Prices here are for display
// only; the server recomputes every total from product ids (and custom lines' own prices).
import { Decimal, fiatMinorUnits, formatFiatAmount, parseDecimal } from "@shared/money";
import { applyTax, type TaxRule } from "@shared/money/tax";
import { type OptionGroup, optionLineName, optionsExtra } from "@shared/product-options";
import { type CartLine, SALE_LIMITS } from "@shared/schemas/sale";

export type CartItem =
  | {
      key: string;
      kind: "product";
      productId: string;
      /** The picked choices, one per option group ([] = none). */
      options: string[];
      /** "T-shirt · L" with options. */
      name: string;
      /** Base price plus the choices' extra prices. */
      unitPrice: string;
      qty: number;
    }
  | { key: string; kind: "custom"; name: string; unitPrice: string; qty: number };

/** One currency per cart: set by the first line, cleared when the cart empties. */
export type Cart = { currency: string | null; lines: CartItem[]; nextId: number };

export type CartProduct = {
  id: string;
  name: string;
  unitPrice: string;
  currency: string;
  options?: OptionGroup[];
};

/** A product with these choices as one cart line's name and display price; null if they don't fit. */
function pricedPick(
  product: CartProduct,
  picks: readonly string[],
): { name: string; unitPrice: string } | null {
  const extra = optionsExtra(product.options ?? [], picks);
  if (!extra) return null;
  const price = parseDecimal(product.unitPrice).add(extra);
  let unitPrice: string;
  try {
    unitPrice = formatFiatAmount(price, product.currency);
  } catch {
    unitPrice = price.toFixed();
  }
  return { name: optionLineName(product.name, picks), unitPrice };
}

const productKey = (id: string, picks: readonly string[]) =>
  picks.length ? `p:${id}:${picks.join("|")}` : `p:${id}`;

export type CartResult =
  | { ok: true; cart: Cart }
  | { ok: false; reason: "currency" | "lines" | "qty" | "options"; message: string };

export const emptyCart = (): Cart => ({ currency: null, lines: [], nextId: 1 });

const sameCurrency = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

const clampQty = (qty: number) => Math.min(SALE_LIMITS.qty, Math.max(1, Math.trunc(qty)));

const withLines = (cart: Cart, lines: CartItem[]): Cart => ({
  ...cart,
  lines,
  currency: lines.length === 0 ? null : cart.currency,
});

function currencyBlock(cart: Cart, currency: string): CartResult | null {
  if (cart.currency === null || sameCurrency(cart.currency, currency)) return null;
  return {
    ok: false,
    reason: "currency",
    message: `Priced in ${currency.toUpperCase()}; this cart is in ${cart.currency.toUpperCase()}.`,
  };
}

const tooManyLines: CartResult = {
  ok: false,
  reason: "lines",
  message: `At most ${SALE_LIMITS.lines} lines per sale.`,
};

/**
 * Add one of a catalogue product with its picked choices (one per option group). The same product
 * with the same choices adds to its line; other choices get their own line.
 */
export function addProduct(
  cart: Cart,
  product: CartProduct,
  picks: readonly string[] = [],
): CartResult {
  const blocked = currencyBlock(cart, product.currency);
  if (blocked) return blocked;
  const priced = pricedPick(product, picks);
  if (!priced) {
    return { ok: false, reason: "options", message: `Choose the options for ${product.name}.` };
  }
  const key = productKey(product.id, picks);
  const existing = cart.lines.find((l) => l.key === key);
  if (existing) {
    if (existing.qty >= SALE_LIMITS.qty) {
      return { ok: false, reason: "qty", message: "That's the most one line can hold." };
    }
    return {
      ok: true,
      cart: withLines(
        cart,
        cart.lines.map((l) => (l === existing ? { ...l, qty: l.qty + 1 } : l)),
      ),
    };
  }
  if (cart.lines.length >= SALE_LIMITS.lines) return tooManyLines;
  const line: CartItem = {
    key,
    kind: "product",
    productId: product.id,
    options: [...picks],
    ...priced,
    qty: 1,
  };
  return {
    ok: true,
    cart: {
      currency: cart.currency ?? product.currency,
      lines: [...cart.lines, line],
      nextId: cart.nextId,
    },
  };
}

/** Add a custom line (name + price) in `currency`. Validate the inputs first (customItemErrors). */
export function addCustom(
  cart: Cart,
  item: { name: string; unitPrice: string; qty?: number },
  currency: string,
): CartResult {
  const blocked = currencyBlock(cart, currency);
  if (blocked) return blocked;
  if (cart.lines.length >= SALE_LIMITS.lines) return tooManyLines;
  const line: CartItem = {
    key: `c:${cart.nextId}`,
    kind: "custom",
    name: item.name.trim(),
    unitPrice: item.unitPrice.trim(),
    qty: clampQty(item.qty ?? 1),
  };
  return {
    ok: true,
    cart: {
      currency: cart.currency ?? currency,
      lines: [...cart.lines, line],
      nextId: cart.nextId + 1,
    },
  };
}

/** Set a line's quantity, kept within 1…SALE_LIMITS.qty (use removeLine to drop it). */
export function setQty(cart: Cart, key: string, qty: number): Cart {
  if (!Number.isFinite(qty)) return cart;
  return withLines(
    cart,
    cart.lines.map((l) => (l.key === key ? { ...l, qty: clampQty(qty) } : l)),
  );
}

export function removeLine(cart: Cart, key: string): Cart {
  return withLines(
    cart,
    cart.lines.filter((l) => l.key !== key),
  );
}

/** Refresh product lines' names and prices from a fresh catalogue page (others stay as they are). */
export function syncProducts(cart: Cart, products: readonly CartProduct[]): Cart {
  let changed = false;
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = cart.lines.map((l) => {
    if (l.kind !== "product") return l;
    const p = byId.get(l.productId);
    if (!p || !cart.currency || !sameCurrency(p.currency, cart.currency)) return l;
    // Choices the product no longer has stay as they were; the server says what to fix.
    const priced = pricedPick(p, l.options);
    if (!priced || (priced.name === l.name && priced.unitPrice === l.unitPrice)) return l;
    changed = true;
    return { ...l, ...priced };
  });
  return changed ? { ...cart, lines } : cart;
}

export const cartUnits = (cart: Cart): number => cart.lines.reduce((n, l) => n + l.qty, 0);

/** Qty × unit price as a Decimal (display only). */
export function lineTotal(line: CartItem): Decimal {
  return parseDecimal(line.unitPrice).times(line.qty);
}

/** Sum of the lines as a fiat string at the currency's minor units ("12.50", "1500"). */
export function cartTotal(cart: Cart): string {
  const sum = cart.lines.reduce((acc, l) => acc.plus(lineTotal(l)), new Decimal(0));
  if (!cart.currency) return sum.toFixed();
  try {
    return formatFiatAmount(sum, cart.currency);
  } catch {
    return sum.toFixed();
  }
}

export type CartTotals = { subtotal: string; tax: string; total: string };

/**
 * The cart's subtotal, tax and total under the store's tax (null = off), at the currency's minor
 * units. A preview only: the server works the tax out again from the saved settings.
 */
export function cartTotals(cart: Cart, rule: TaxRule | null): CartTotals {
  const sum = cart.lines.reduce((acc, l) => acc.plus(lineTotal(l)), new Decimal(0));
  try {
    if (!cart.currency) throw new RangeError("no currency yet");
    const t = applyTax(sum, rule, cart.currency);
    const fmt = (d: Decimal) => formatFiatAmount(d, cart.currency ?? "");
    return { subtotal: fmt(t.subtotal), tax: fmt(t.tax), total: fmt(t.total) };
  } catch {
    return { subtotal: sum.toFixed(), tax: "0", total: sum.toFixed() };
  }
}

/** Fiat string for one line at the currency's minor units. */
export function lineTotalString(line: CartItem, currency: string): string {
  try {
    return formatFiatAmount(lineTotal(line), currency);
  } catch {
    return lineTotal(line).toFixed();
  }
}

/** The lines as the API takes them: product lines by id (the server prices them), custom lines whole. */
export function toSaleLines(cart: Cart): CartLine[] {
  return cart.lines.map((l) =>
    l.kind === "product"
      ? { productId: l.productId, ...(l.options.length ? { options: l.options } : {}), qty: l.qty }
      : { name: l.name, unitPrice: l.unitPrice, qty: l.qty },
  );
}

const PRICE = /^\d{1,15}(\.\d{1,3})?$/;

/** Field errors for a custom item, or {} when it's fine. Mirrors the server's cartLine schema. */
export function customItemErrors(
  input: { name: string; unitPrice: string },
  currency: string | null,
): { name?: string; unitPrice?: string } {
  const errors: { name?: string; unitPrice?: string } = {};
  const name = input.name.trim();
  if (name === "") errors.name = "Name the item";
  else if (name.length > SALE_LIMITS.customName) {
    errors.name = `Keep it under ${SALE_LIMITS.customName} characters`;
  }
  const price = input.unitPrice.trim();
  if (!PRICE.test(price)) errors.unitPrice = "Enter a price like 12.50";
  else if (parseDecimal(price).lte(0)) errors.unitPrice = "Enter a price above zero";
  else if (currency) {
    try {
      const dp = fiatMinorUnits(currency);
      const frac = price.split(".")[1] ?? "";
      if (frac.replace(/0+$/, "").length > dp) {
        errors.unitPrice =
          dp === 0
            ? `${currency.toUpperCase()} has no decimals`
            : `${currency.toUpperCase()} has ${dp} decimals at most`;
      }
    } catch {
      // Unknown currency: the server decides.
    }
  }
  return errors;
}

/** Restore a cart saved to sessionStorage. Anything malformed gives null (start empty). */
export function parseStoredCart(raw: unknown): Cart | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!(r.currency === null || typeof r.currency === "string")) return null;
  if (!Array.isArray(r.lines) || typeof r.nextId !== "number" || !Number.isInteger(r.nextId)) {
    return null;
  }
  const lines: CartItem[] = [];
  for (const item of r.lines as unknown[]) {
    if (typeof item !== "object" || item === null) return null;
    const l = item as Record<string, unknown>;
    if (
      typeof l.key !== "string" ||
      typeof l.name !== "string" ||
      typeof l.unitPrice !== "string" ||
      !PRICE.test(l.unitPrice) ||
      typeof l.qty !== "number" ||
      !Number.isInteger(l.qty) ||
      l.qty < 1 ||
      l.qty > SALE_LIMITS.qty
    ) {
      return null;
    }
    const options = l.options ?? [];
    if (
      l.kind === "product" &&
      typeof l.productId === "string" &&
      Array.isArray(options) &&
      options.every((o) => typeof o === "string")
    ) {
      lines.push({
        key: l.key,
        kind: "product",
        productId: l.productId,
        options: options as string[],
        name: l.name,
        unitPrice: l.unitPrice,
        qty: l.qty,
      });
    } else if (l.kind === "custom") {
      lines.push({ key: l.key, kind: "custom", name: l.name, unitPrice: l.unitPrice, qty: l.qty });
    } else {
      return null;
    }
  }
  if (lines.length > SALE_LIMITS.lines) return null;
  if (lines.length > 0 && r.currency === null) return null;
  return { currency: lines.length === 0 ? null : (r.currency as string), lines, nextId: r.nextId };
}
