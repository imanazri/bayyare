// Landing copy and data. Coin lists come from the two token registries, so the page can never
// advertise an asset the app doesn't take. The example sale runs through the real money code.
import { PayAsset } from "@shared/domain";
import {
  baseUnitsToDecimalString,
  Decimal,
  fiatToAssetBaseUnits,
  formatFiatAmount,
} from "@shared/money";
import { applyTax } from "@shared/money/tax";
import { SWAP_TOKENS, SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { assetLabel, money } from "@web/features/commerce/format";

export const COPY = {
  sub: "Turn your phone or tablet into a crypto-enabled point of sale. Get paid in USDC, Solana, crypto coins or cash.",
  start: "Start selling",
  tryMe: "Try me: the till below is an example you can tap",
  tillDemo: "Example sale cycling on the till: cart, QR, paid.",
  signIn: "Log in",
  featuresSub:
    "Everything the counter needs, from the first item you add to the records your accountant asks for.",
  coinsTitle: "Supported coins",
  coinsBody:
    "Charge in your own currency. Customers pay the exact amount in crypto from their own wallet, and it settles straight into yours.",
  settleTitle: "Get paid in",
  settleNote: "Straight to your own wallet. We never hold your funds or keys.",
  swapTitle: "Customers can also pay with",
  swapNote: "Their wallet swaps it to USDC in the same transaction. You receive USDC.",
  example: "Example",
  devnet: "Runs on Solana Devnet with test tokens. No real money moves.",
  indicative: "Fiat values are indicative.",
} as const;

export const FEATURES = [
  {
    key: "products",
    title: "Products",
    body: "Prices, photos and stock counts in one catalogue.",
    shot: "The Products page: revenue by product and the sales trend.",
  },
  {
    key: "sell",
    title: "Sell",
    body: "Ring up a cart. Take cash, or show a Solana QR for the exact amount.",
    shot: "The Shop till: product tiles and a cart paying by Solana QR in USDC.",
  },
  {
    key: "overview",
    title: "Overview",
    body: "Gross sales, orders, average order, top products and low stock.",
    shot: "The Overview: sales today, gross sales, orders and average order.",
  },
  {
    key: "export",
    title: "Export",
    body: "Sales, items, payments and products as CSV for your accountant.",
    shot: "The Export page: CSV records with the period picker open.",
  },
] as const;

/**
 * A coin on the landing. `logo` is the project's own logo (public/tokens/logos, from CoinGecko);
 * null for the local-stablecoin group, which the page draws as a generic currency mark.
 */
export type Coin = { symbol: string; name: string; logo: string | null; local?: boolean };

const logo = (symbol: string) => `/tokens/logos/${symbol.toLowerCase()}.png`;

/**
 * What the merchant's wallet receives: USDC and SOL from the settlement registry, then local
 * stablecoins as one group (user decision, 2026-12-15: name the category, not MYRC).
 */
export const SETTLE_COINS: readonly Coin[] = [
  ...PayAsset.filter((asset) => {
    const peg = PAY_TOKENS[asset].pegCurrency;
    return peg === null || peg === "usd";
  }).map((asset) => ({
    symbol: PAY_TOKENS[asset].symbol,
    name: PAY_TOKENS[asset].name,
    logo: logo(PAY_TOKENS[asset].symbol),
  })),
  { symbol: "Local", name: "Local stablecoins", logo: null, local: true },
];

/** What a customer may pay with; always swapped to USDC inside their own transaction. */
export const SWAP_COINS: readonly Coin[] = SwapToken.map((token) => ({
  symbol: SWAP_TOKENS[token].symbol,
  name: SWAP_TOKENS[token].name,
  logo: logo(SWAP_TOKENS[token].symbol),
}));

// ---------- The example sale (illustrative; labelled "Example" wherever it shows) ----------

const CURRENCY = "myr";
/** MYR per USDC, fixed for the example so the page never fakes a live price. */
export const EXAMPLE_USDC_PRICE = "4.1776";
const TAX = { rate: "6", inclusive: false };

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
        unit: formatFiatAmount(new Decimal(product.unit), CURRENCY),
        total: formatFiatAmount(total, CURRENCY),
        totalDec: total,
      },
    ];
  });
  const sum = lines.reduce((acc, l) => acc.add(l.totalDec), new Decimal(0));
  const { subtotal, tax, total } = applyTax(sum, TAX, CURRENCY);
  const usdcUnits = total.isZero()
    ? 0n
    : fiatToAssetBaseUnits(total, new Decimal(EXAMPLE_USDC_PRICE), "USDC");
  const usdc = baseUnitsToDecimalString(usdcUnits, "USDC");
  const totalStr = formatFiatAmount(total, CURRENCY);
  return {
    lines: lines.map(({ totalDec: _, ...l }) => l),
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: formatFiatAmount(subtotal, CURRENCY),
    tax: formatFiatAmount(tax, CURRENCY),
    taxLabel: `Tax ${TAX.rate}%`,
    total: totalStr,
    /** "MYR 32.33" */
    totalLabel: money(totalStr, CURRENCY),
    usdcUnits,
    /** "7.74 USDC" for display; the exact amount (usdcUnits) is what a real QR would ask. */
    usdcLabel: assetLabel(usdc, "USDC"),
  };
}
export type CartQuote = ReturnType<typeof quoteCart>;

/** The cart the hero's till opens with, and the sale the features section shows. */
export const EXAMPLE_CART: readonly CartLine[] = [
  { id: "latte", qty: 2 },
  { id: "croissant", qty: 1 },
];

export const EXAMPLE_SALE = { ...quoteCart(EXAMPLE_CART), number: "S-0042" };
