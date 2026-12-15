import { SALE_LIMITS } from "@shared/schemas/sale";
import { describe, expect, it } from "vitest";
import {
  addCustom,
  addProduct,
  type Cart,
  type CartResult,
  cartTotal,
  cartTotals,
  cartUnits,
  customItemErrors,
  emptyCart,
  parseStoredCart,
  removeLine,
  setQty,
  syncProducts,
  toSaleLines,
} from "./cart";

const coffee = { id: "p-coffee", name: "Coffee", unitPrice: "6.50", currency: "myr" };
const cake = { id: "p-cake", name: "Cake", unitPrice: "0.10", currency: "myr" };
const bagel = { id: "p-bagel", name: "Bagel", unitPrice: "3.00", currency: "usd" };

function ok(r: CartResult): Cart {
  if (!r.ok) throw new Error(`expected ok, got ${r.reason}`);
  return r.cart;
}

describe("cart", () => {
  it("adds a product, and a second tap adds to the same line", () => {
    let cart = ok(addProduct(emptyCart(), coffee));
    cart = ok(addProduct(cart, coffee));
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]?.qty).toBe(2);
    expect(cart.currency).toBe("myr");
    expect(cartUnits(cart)).toBe(2);
    expect(cartTotal(cart)).toBe("13.00");
  });

  it("blocks a product in another currency", () => {
    const cart = ok(addProduct(emptyCart(), coffee));
    const r = addProduct(cart, bagel);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("currency");
  });

  it("matches currencies case-insensitively", () => {
    const cart = ok(addProduct(emptyCart(), coffee));
    expect(addProduct(cart, { ...cake, currency: "MYR" }).ok).toBe(true);
  });

  it("sums with decimal math, not floats", () => {
    let cart = ok(addProduct(emptyCart(), cake));
    cart = ok(addProduct(cart, { ...cake, id: "p-cake-2", unitPrice: "0.20" }));
    expect(cartTotal(cart)).toBe("0.30");
  });

  it("previews the store's tax on the whole cart", () => {
    let cart = ok(addProduct(emptyCart(), coffee));
    cart = ok(addProduct(cart, coffee));
    expect(cartTotals(cart, null)).toEqual({ subtotal: "13.00", tax: "0.00", total: "13.00" });
    expect(cartTotals(cart, { rate: "6", inclusive: false })).toEqual({
      subtotal: "13.00",
      tax: "0.78",
      total: "13.78",
    });
    expect(cartTotals(cart, { rate: "9", inclusive: true })).toEqual({
      subtotal: "11.93",
      tax: "1.07",
      total: "13.00",
    });
    expect(cartTotals(emptyCart(), { rate: "6", inclusive: false }).total).toBe("0");
  });

  it("rounds the total to the currency's minor units", () => {
    const jpy = ok(addCustom(emptyCart(), { name: "Ramen", unitPrice: "980" }, "jpy"));
    expect(cartTotal(setQty(jpy, jpy.lines[0]?.key ?? "", 3))).toBe("2940");
    const kwd = ok(addCustom(emptyCart(), { name: "Tea", unitPrice: "0.125" }, "kwd"));
    expect(cartTotal(kwd)).toBe("0.125");
  });

  it("adds custom lines with their own keys and the cart's currency", () => {
    let cart = ok(addProduct(emptyCart(), coffee));
    cart = ok(addCustom(cart, { name: " Tip ", unitPrice: "2" }, "MYR"));
    cart = ok(addCustom(cart, { name: "Tip", unitPrice: "1" }, "myr"));
    expect(cart.lines.map((l) => l.key)).toEqual(["p:p-coffee", "c:1", "c:2"]);
    expect(cart.lines[1]?.name).toBe("Tip");
    expect(addCustom(cart, { name: "X", unitPrice: "1" }, "usd").ok).toBe(false);
  });

  it("keeps quantities within 1 and the line limit", () => {
    const cart = ok(addProduct(emptyCart(), coffee));
    const key = cart.lines[0]?.key ?? "";
    expect(setQty(cart, key, 0).lines[0]?.qty).toBe(1);
    expect(setQty(cart, key, SALE_LIMITS.qty + 5).lines[0]?.qty).toBe(SALE_LIMITS.qty);
    expect(setQty(cart, key, Number.NaN)).toBe(cart);
    const full = setQty(cart, key, SALE_LIMITS.qty);
    expect(addProduct(full, coffee).ok).toBe(false);
  });

  it("caps the number of lines", () => {
    let cart = emptyCart();
    for (let i = 0; i < SALE_LIMITS.lines; i++) {
      cart = ok(addProduct(cart, { ...coffee, id: `p-${i}` }));
    }
    const r = addProduct(cart, { ...coffee, id: "one-more" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("lines");
  });

  it("forgets the currency once the last line is removed", () => {
    const cart = ok(addProduct(emptyCart(), coffee));
    const empty = removeLine(cart, "p:p-coffee");
    expect(empty.lines).toHaveLength(0);
    expect(empty.currency).toBeNull();
    expect(addProduct(empty, bagel).ok).toBe(true);
  });

  it("sends product lines by id and custom lines whole", () => {
    let cart = ok(addProduct(emptyCart(), coffee));
    cart = ok(addCustom(cart, { name: "Tip", unitPrice: "2.00" }, "myr"));
    expect(toSaleLines(cart)).toEqual([
      { productId: "p-coffee", qty: 1 },
      { name: "Tip", unitPrice: "2.00", qty: 1 },
    ]);
  });

  it("refreshes product names and prices from the catalogue", () => {
    const cart = ok(addProduct(emptyCart(), coffee));
    expect(syncProducts(cart, [coffee])).toBe(cart);
    const synced = syncProducts(cart, [{ ...coffee, name: "Latte", unitPrice: "7.00" }]);
    expect(synced.lines[0]).toMatchObject({ name: "Latte", unitPrice: "7.00" });
    expect(cartTotal(synced)).toBe("7.00");
  });
});

describe("customItemErrors", () => {
  it("accepts a plain price", () => {
    expect(customItemErrors({ name: "Tip", unitPrice: "12.50" }, "myr")).toEqual({});
    expect(customItemErrors({ name: "Tip", unitPrice: "12.500" }, "myr")).toEqual({});
  });

  it("rejects bad names and prices", () => {
    expect(customItemErrors({ name: " ", unitPrice: "1" }, "myr").name).toBeDefined();
    expect(customItemErrors({ name: "x".repeat(81), unitPrice: "1" }, "myr").name).toBeDefined();
    for (const p of ["", "abc", "1e3", "-1", "1.2345", "1,50", "0", "0.00"]) {
      expect(customItemErrors({ name: "Tip", unitPrice: p }, "myr").unitPrice).toBeDefined();
    }
  });

  it("checks the currency's minor units", () => {
    expect(customItemErrors({ name: "Tip", unitPrice: "1.005" }, "myr").unitPrice).toBeDefined();
    expect(customItemErrors({ name: "Tip", unitPrice: "100.5" }, "jpy").unitPrice).toBeDefined();
    expect(customItemErrors({ name: "Tip", unitPrice: "1.005" }, "kwd")).toEqual({});
  });
});

describe("parseStoredCart", () => {
  it("round-trips a cart through JSON", () => {
    let cart = ok(addProduct(emptyCart(), coffee));
    cart = ok(addCustom(cart, { name: "Tip", unitPrice: "2" }, "myr"));
    expect(parseStoredCart(JSON.parse(JSON.stringify(cart)))).toEqual(cart);
  });

  it("rejects anything malformed", () => {
    expect(parseStoredCart(null)).toBeNull();
    expect(parseStoredCart("cart")).toBeNull();
    expect(parseStoredCart({ currency: "myr", lines: "x", nextId: 1 })).toBeNull();
    expect(
      parseStoredCart({
        currency: "myr",
        lines: [{ key: "c:1", kind: "custom", name: "Tip", unitPrice: "1e9", qty: 1 }],
        nextId: 2,
      }),
    ).toBeNull();
    expect(
      parseStoredCart({
        currency: null,
        lines: [{ key: "c:1", kind: "custom", name: "Tip", unitPrice: "1", qty: 1 }],
        nextId: 2,
      }),
    ).toBeNull();
  });
});

describe("cart options", () => {
  const shirt = {
    id: "p-shirt",
    name: "T-shirt",
    unitPrice: "39.00",
    currency: "myr",
    options: [
      {
        name: "Size",
        choices: [
          { name: "M", priceDelta: "0.00" },
          { name: "XL", priceDelta: "5.00" },
        ],
      },
    ],
  };

  it("gives each choice its own line, priced with its extra, and sends the choices", () => {
    let cart = ok(addProduct(emptyCart(), shirt, ["XL"]));
    cart = ok(addProduct(cart, shirt, ["M"]));
    cart = ok(addProduct(cart, shirt, ["XL"]));
    expect(cart.lines.map((l) => [l.key, l.name, l.unitPrice, l.qty])).toEqual([
      ["p:p-shirt:XL", "T-shirt · XL", "44.00", 2],
      ["p:p-shirt:M", "T-shirt · M", "39.00", 1],
    ]);
    expect(cartTotal(cart)).toBe("127.00");
    expect(toSaleLines(cart)).toEqual([
      { productId: "p-shirt", options: ["XL"], qty: 2 },
      { productId: "p-shirt", options: ["M"], qty: 1 },
    ]);
  });

  it("needs a choice for every option", () => {
    const r = addProduct(emptyCart(), shirt);
    expect(r.ok).toBe(false);
    expect(r.ok ? null : r.reason).toBe("options");
    expect(addProduct(emptyCart(), shirt, ["S"]).ok).toBe(false);
  });

  it("re-prices a line when its choice's extra changes, and survives a reload", () => {
    const cart = ok(addProduct(emptyCart(), shirt, ["XL"]));
    const dearer = {
      ...shirt,
      options: [{ name: "Size", choices: [{ name: "XL", priceDelta: "7.00" }] }],
    };
    expect(syncProducts(cart, [dearer]).lines[0]?.unitPrice).toBe("46.00");
    expect(parseStoredCart(JSON.parse(JSON.stringify(cart)))).toEqual(cart);
    // A cart saved before options existed still loads.
    const old = JSON.parse(JSON.stringify(ok(addProduct(emptyCart(), coffee))));
    delete old.lines[0].options;
    expect(parseStoredCart(old)?.lines[0]).toMatchObject({ options: [] });
  });
});
