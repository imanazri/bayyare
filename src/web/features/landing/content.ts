import {
  Decimal,
  formatFiatAmount,
  quoteUsdcBaseUnits,
  roundFiat,
  usdcBaseUnitsToDecimalString,
} from "@shared/money";

const DEMO_CURRENCY = "myr";
export const EXAMPLE_USDC_PRICE = "4.1776";
const TAX_RATE = 6;

export function formatDemoMoney(amount: string) {
  return `MYR\u00a0${amount}`;
}

/** The example stall's menu: the till on the hero sells these. Prices in MYR. */
export const EXAMPLE_PRODUCTS = [
  { id: "latte", name: "Iced latte", unit: "9.00" },
  { id: "croissant", name: "Croissant", unit: "12.50" },
  { id: "flatWhite", name: "Flat white", unit: "4.50" },
  { id: "chocolate", name: "Choc donut", unit: "8.00" },
  { id: "berry", name: "Berry donut", unit: "5.00" },
  { id: "kopi", name: "Kopi O", unit: "3.50" },
] as const;
export type ExampleProductId = (typeof EXAMPLE_PRODUCTS)[number]["id"];
export type CartLine = { id: ExampleProductId; qty: number };

/**
 * Prices a cart of example products with the real money code: line totals, the store tax (6%,
 * added at checkout) and the USDC a QR would ask for at the fixed example rate, rounded up to
 * the base unit. An empty cart quotes zero and asks for nothing.
 */
export function quoteCart(cart: readonly CartLine[]) {
  const lines = cart.flatMap((line) => {
    const product = EXAMPLE_PRODUCTS.find((p) => p.id === line.id);
    if (!product || line.qty <= 0) return [];
    const total = new Decimal(product.unit).mul(line.qty);
    return [
      {
        id: product.id,
        name: product.name,
        qty: line.qty,
        unit: formatFiatAmount(new Decimal(product.unit), DEMO_CURRENCY),
        total: formatFiatAmount(total, DEMO_CURRENCY),
        totalDec: total,
      },
    ];
  });
  const sum = lines.reduce((acc, l) => acc.add(l.totalDec), new Decimal(0));
  const subtotal = roundFiat(sum, DEMO_CURRENCY);
  const tax = roundFiat(subtotal.mul(TAX_RATE).div(100), DEMO_CURRENCY);
  const total = subtotal.add(tax);
  const usdcUnits = total.isZero()
    ? 0n
    : quoteUsdcBaseUnits(total, new Decimal(EXAMPLE_USDC_PRICE));
  const usdc = usdcBaseUnitsToDecimalString(usdcUnits);
  const totalStr = formatFiatAmount(total, DEMO_CURRENCY);
  return {
    lines: lines.map(({ totalDec: _, ...l }) => l),
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: formatFiatAmount(subtotal, DEMO_CURRENCY),
    tax: formatFiatAmount(tax, DEMO_CURRENCY),
    taxLabel: `Tax ${TAX_RATE}%`,
    total: totalStr,
    /** "MYR 32.33" */
    totalLabel: formatDemoMoney(totalStr),
    usdcUnits,
    /** "7.74 USDC" for display; the exact amount (usdcUnits) is what a real QR would ask. */
    usdcLabel: `${new Decimal(usdc).toFixed(2)} USDC`,
  };
}
export type CartQuote = ReturnType<typeof quoteCart>;

/** The cart the hero's till opens with on the signed-out landing page. */
export const EXAMPLE_CART: readonly CartLine[] = [
  { id: "latte", qty: 2 },
  { id: "croissant", qty: 1 },
];
