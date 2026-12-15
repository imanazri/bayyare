// Dev-only fake API data for the ?data= modes (demo, worst, empty, one, huge, error). Every caller
// guards on import.meta.env.DEV, so production builds tree-shake this out. The merchant data
// (products, sales, balances) is FAKE and the dev toggle labels it so; nothing in this file ever
// reaches a real user.
//
// Prices are LIVE from CoinGecko, through the Worker's public /api/prices/assets (the same route
// and the same CoinGecko client the real app uses), except in "worst", which stress-tests extreme
// made-up prices. QR amounts are quoted from those live prices with the real rules (round up,
// at par, stale and depeg refusals). A fixture QR sale never turns paid, except under the dev-only
// ?record=1 used to film the landing's till video (`settleForRecording`).
import { getFiatCurrency } from "@shared/currencies";
import type { ManualChannel, PayAsset, SaleChannel, SaleStatus } from "@shared/domain";
import {
  baseUnitsToDecimalString,
  type Decimal,
  fiatToAssetBaseUnits,
  formatFiatAmount,
  parseDecimal,
} from "@shared/money";
import { tokenBaseUnitsToDecimalString, tokenInForUsdc } from "@shared/money/swap";
import { applyTax } from "@shared/money/tax";
import { optionLineName, optionsExtra } from "@shared/product-options";
import type { AnalyticsResponse } from "@shared/schemas/analytics";
import type { AssetPricesResponse, CurrenciesResponse } from "@shared/schemas/market";
import type { MeResponse } from "@shared/schemas/me";
import type {
  ProductDto,
  ProductImagesResponse,
  ProductListResponse,
} from "@shared/schemas/product";
import { type ProfileDto, type TaxSettings, updateProfileInput } from "@shared/schemas/profile";
import type {
  PaymentDto,
  PaymentRequestDto,
  SaleDto,
  SaleItemDto,
  SaleListItem,
  SaleListResponse,
  SaleSyncResponse,
} from "@shared/schemas/sale";
import { SWAP_TOKENS, SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import { ApiRequestError } from "../lib/api";
import { type DataMode, devRecording } from "./mode";

type Mode = Exclude<DataMode, "live">;

const MY_WALLET = "7mqxzxxEtQAZfFurwkP8x4rj1aSBragSaFGTwkAVkM4p";
const DAY = 86_400_000;
const ts = (offsetMinutes: number) => new Date(Date.now() + offsetMinutes * 60_000).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** A fake base58 string `len` long per seed (wallets 44, signatures 88). */
const b58 = (n: number, len: number) => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789";
  let out = "";
  let x = n * 7919 + 17;
  while (out.length < len) {
    out += abc[x % abc.length];
    x = (x * 48271 + 11) % 2147483647;
  }
  return out;
};
const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

/** Deterministic pseudo-random numbers so a mode looks the same on every reload. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ---------- prices (fake, labelled by the dev toggle) ----------
const FAKE_USDC: Record<string, string> = {
  usd: "1.0001",
  myr: "4.0812",
  eur: "0.9196",
  gbp: "0.7673",
  jpy: "150.42",
  sgd: "1.2907",
  inr: "92.72",
  idr: "16420.5",
  kwd: "0.30712",
};
const SOL_USD = "142.5";
/** 1 MYRC in USD (MYRC is pegged to the ringgit). */
const MYRC_USD = "0.2449";
/** Swap tokens in USD (fake; the live modes use CoinGecko's). */
const SWAP_USD: Record<SwapToken, string> = {
  JUP: "0.52",
  PUMP: "0.0058",
  BONK: "0.000021",
  WIF: "1.12",
  ZEC: "48.5",
};

function assetPrices(currency: string, huge: boolean): AssetPricesResponse {
  const usdc = parseDecimal(
    huge && currency === "inr" ? "12345678.9012" : (FAKE_USDC[currency] ?? "1"),
  );
  return {
    currency,
    prices: {
      USDC: usdc.toFixed(),
      SOL: parseDecimal(SOL_USD).mul(usdc).toDecimalPlaces(6).toFixed(),
      MYRC:
        currency === "myr"
          ? "0.998"
          : parseDecimal(MYRC_USD).mul(usdc).toDecimalPlaces(6).toFixed(),
    },
    swapPrices: Object.fromEntries(
      SwapToken.map((t) => [
        t,
        parseDecimal(SWAP_USD[t]).mul(usdc).toSignificantDigits(8).toFixed(),
      ]),
    ),
    sourceUpdatedAt: new Date().toISOString(),
    stale: false,
  };
}

// ---------- live prices (CoinGecko via /api/prices/assets) ----------
const LIVE_TTL_MS = 60_000; // the route is rate-limited per IP; one fetch per currency a minute
const live = new Map<string, { res: AssetPricesResponse; at: number }>();
const liveFailed = new Map<string, string>();

/** Fetches live prices for each currency (memoised a minute); a failure is remembered, not thrown. */
async function loadLivePrices(currencies: Iterable<string>): Promise<void> {
  await Promise.all(
    [...new Set(currencies)].map(async (currency) => {
      const hit = live.get(currency);
      if (hit && Date.now() - hit.at < LIVE_TTL_MS) return;
      try {
        // Plain fetch, not api(): api() would route this back into the fixtures.
        const r = await fetch(`/api/prices/assets?currency=${encodeURIComponent(currency)}`);
        if (!r.ok) {
          const err = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(err?.error?.message ?? `HTTP ${r.status}`);
        }
        live.set(currency, { res: (await r.json()) as AssetPricesResponse, at: Date.now() });
        liveFailed.delete(currency);
      } catch (err) {
        liveFailed.set(currency, (err as Error).message);
      }
    }),
  );
}

/** Live price where we have one; the seeded history falls back to the fake table. */
const priceOf = (asset: PayAsset, currency: string) =>
  live.get(currency)?.res.prices[asset] ?? assetPrices(currency, false).prices[asset] ?? "1";

/** 1 swap token in `currency`: live where we have it, else the fake table. */
const swapPriceOf = (token: SwapToken, currency: string) =>
  live.get(currency)?.res.swapPrices?.[token] ??
  assetPrices(currency, false).swapPrices[token] ??
  "1";

/** Like the Worker: paying with another coin needs the store to accept them. */
function assertSwapAccepted(p: ProfileDto) {
  if (!p.acceptSwapTokens) {
    throw new ApiRequestError(409, {
      code: "swap_disabled",
      message: "This store doesn't take other coins. Turn them on in Profile.",
    });
  }
}

/** The real swap checkout refuses when there's no live price for the token. */
function assertSwapQuotable(token: SwapToken, currency: string) {
  if (!live.get(currency)?.res.swapPrices?.[token]) {
    throw new ApiRequestError(503, {
      code: "price_unavailable",
      message: `There's no ${token} price right now. Try another token.`,
    });
  }
}

/** Whether the current mode quotes QR sales on live prices (every mode but "worst"). */
let quoteLive = false;

/** Peg bands as in wrangler.jsonc (USDC_DEPEG_*, MYRC_DEPEG_*). */
const PEG_BANDS: Partial<Record<PayAsset, [string, string]>> = {
  USDC: ["0.99", "1.01"],
  MYRC: ["0.97", "1.03"],
};

/**
 * The real checkout's price rules, on live prices: a price must exist and be fresh, and a
 * stablecoin's price in its peg currency must sit inside its band. Throws the real error shapes.
 */
function assertQuotable(asset: PayAsset, currency: string) {
  const token = PAY_TOKENS[asset];
  const res = live.get(currency)?.res;
  const price = res?.prices[asset];
  if (!res || !price) {
    throw new ApiRequestError(503, {
      code: "price_unavailable",
      message: liveFailed.get(currency)
        ? `CoinGecko prices are unavailable (${liveFailed.get(currency)}).`
        : `There's no ${token.symbol} price right now. Try another asset.`,
    });
  }
  if (res.stale) {
    throw new ApiRequestError(503, {
      code: "price_stale",
      message: "Prices are out of date. Try again in a minute.",
    });
  }
  const band = PEG_BANDS[asset];
  if (token.pegCurrency && band) {
    const peg = live.get(token.pegCurrency)?.res.prices[asset];
    if (!peg) {
      throw new ApiRequestError(503, {
        code: "price_unavailable",
        message: `There's no ${token.symbol} peg price right now.`,
      });
    }
    const p = parseDecimal(peg);
    if (p.lt(band[0]) || p.gt(band[1])) {
      throw new ApiRequestError(409, {
        code: "stablecoin_depegged",
        message: `${token.symbol} is at ${p.toFixed(4)} ${token.pegCurrency.toUpperCase()}, outside its ${band[0]}–${band[1]} band. Try another asset.`,
      });
    }
  }
}

// ---------- products ----------
type ProductSpec = [name: string, price: string, stock?: number | null, low?: number | null];

const CAFE: ProductSpec[] = [
  ["Iced latte", "9.00", 42, 10],
  ["Kopi O", "4.50", null],
  ["Teh tarik", "4.50", null],
  ["Kaya toast set", "12.50", 6, 8],
  ["Nasi lemak", "11.90", 18, 5],
  ["Croissant", "7.80", 0, 4],
  ["Matcha latte", "12.00", 25, 5],
  ["Cold brew bottle", "16.00", -2, 3],
  ["Banana cake slice", "6.50", 12, 4],
  ["Mineral water", "2.50", 80, 20],
  ["House blend beans 250 g", "48.00", 9, 3],
  ["Tote bag", "35.00", 14, 2],
];

const WORST_PRODUCTS: ProductSpec[] = [
  [
    "Kopi Luwak Single-Origin Pour-Over, Extra-Large, Oat Milk, No Sugar, Less Ice ✨".slice(0, 80),
    "999999.99",
    -12345,
    10,
  ],
  ["a".repeat(80), "0.01", 0, 0],
  ["拿铁咖啡（大杯）", "18.00", 3, 5],
  ["قهوة عربية", "7.00", null],
  ["Bánh mì thịt nướng đặc biệt", "15.00", 99999, 10],
  ["☕", "1.00", 1, 1],
];

/** Options on a few café products, to show the till's option picker. Extra prices in MYR terms. */
const OPTIONS: Record<string, [group: string, choices: [name: string, extra: string][]][]> = {
  "Iced latte": [
    [
      "Size",
      [
        ["Regular", "0"],
        ["Large", "2.00"],
      ],
    ],
    [
      "Milk",
      [
        ["Dairy", "0"],
        ["Oat", "1.50"],
        ["Soy", "1.00"],
      ],
    ],
  ],
  "Kopi O": [
    [
      "Type",
      [
        ["Hot", "0"],
        ["Iced", "0.50"],
      ],
    ],
  ],
  "Tote bag": [
    [
      "Colour",
      [
        ["Natural", "0"],
        ["Black", "0"],
      ],
    ],
  ],
};

/**
 * FAKE product photos: an emoji on a tint, drawn as SVG. Only the dev fixtures use SVG; the real
 * API accepts JPEG, PNG and WebP only. The tote bag has none, to show the no-photo tile.
 */
const PHOTOS: Record<string, [emoji: string, from: string, to: string]> = {
  "Iced latte": ["🧋", "#f6ebdd", "#dcbc9c"],
  "Kopi O": ["☕", "#f1e4d6", "#bf9168"],
  "Teh tarik": ["🫖", "#f8ecda", "#e2bb8c"],
  "Kaya toast set": ["🍞", "#fdf1d2", "#efc46e"],
  "Nasi lemak": ["🍛", "#e9f5e5", "#a6d29b"],
  Croissant: ["🥐", "#fdf2de", "#eec17c"],
  "Matcha latte": ["🍵", "#ecf6e1", "#9fc97d"],
  "Cold brew bottle": ["🧊", "#e5f0f8", "#93b8d9"],
  "Banana cake slice": ["🍌", "#fff7d1", "#f3d35a"],
  "Mineral water": ["💧", "#e6f4fb", "#8ac6e7"],
  "House blend beans 250 g": ["🫘", "#f0e6dc", "#a17b5f"],
  "拿铁咖啡（大杯）": ["🥤", "#f3e8ff", "#c9a6f2"],
  "☕": ["☕", "#f1e4d6", "#bf9168"],
};

function fixturePhoto([emoji, from, to]: [string, string, string]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 384"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="384" height="384" fill="url(#g)"/><text x="192" y="206" font-size="176" text-anchor="middle" dominant-baseline="middle">${emoji}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Fixture photos by product id (the in-memory stand-in for products.image_data). */
const photoStore = new Map<string, string>();

function product(
  n: number,
  [name, price, stock = null, low = null]: ProductSpec,
  currency: string,
) {
  const tracked = stock !== null;
  const pid = id(1000 + n);
  const look = PHOTOS[name] ?? PHOTOS[name.replace(/ #\d+$/, "")];
  // The huge set: every third product without a photo.
  const photo = look && !(/ #\d+$/.test(name) && n % 3 === 2) ? fixturePhoto(look) : null;
  if (photo) photoStore.set(pid, photo);
  else photoStore.delete(pid);
  return {
    id: pid,
    name,
    sku:
      n % 3 === 0
        ? null
        : `${(name.split(" ")[0] ?? "ITEM").slice(0, 6).toUpperCase()}-${String(n + 1).padStart(2, "0")}`,
    unitPrice: formatFiatAmount(parseDecimal(price), currency),
    currency,
    stockQty: stock,
    lowStockAt: tracked ? low : null,
    lowStock: tracked && (stock < 0 || (low !== null && stock <= low)),
    archived: false,
    imageVersion: photo ? ts(-60 * 24 * 40 + n) : null,
    options: (OPTIONS[name] ?? []).map(([group, choices]) => ({
      name: group,
      choices: choices.map(([choice, extra]) => ({
        name: choice,
        priceDelta: formatFiatAmount(parseDecimal(extra), currency),
      })),
    })),
    createdAt: ts(-60 * 24 * 40 + n),
    updatedAt: ts(-60 * 24 * 2 + n),
  } satisfies ProductDto;
}

// ---------- sales ----------
const CHANNEL_MIX: SaleChannel[] = ["solana_qr", "solana_qr", "cash", "cash", "cash", "other"];
const ASSET_MIX: PayAsset[] = ["USDC", "USDC", "SOL", "MYRC"];

type SaleSeed = {
  n: number;
  channel: SaleChannel;
  status: SaleStatus;
  asset: PayAsset | null;
  occurredAt: string;
  items: SaleItemDto[];
  currency: string;
  note?: string | null;
  reviewReason?: string | null;
  /** The store's tax settings at the sale (the dataset profile's). */
  tax?: TaxSettings;
  /** The customer pays with this swap token (asset is then USDC). */
  payToken?: SwapToken | null;
};

/** The tax rule a sale charges under these settings, as the Worker's priceCart works it out. */
const taxRule = (t: TaxSettings | undefined) =>
  t?.enabled && t.name && t.rate
    ? { name: t.name, rate: t.rate, inclusive: t.inclusive, registrationNo: t.registrationNo }
    : null;

/** A product line, priced like the Worker's priceCart: base price plus the picked choices. */
function line(
  p: ProductDto,
  qty: number,
  // Seeded sales take each group's first choice.
  picks: string[] = p.options.map((g) => g.choices[0]?.name ?? ""),
): SaleItemDto {
  const extra = optionsExtra(p.options, picks);
  if (!extra) {
    throw new ApiRequestError(400, {
      code: "invalid_option",
      message: `Choose the ${p.options.map((g) => g.name.toLowerCase()).join(" and ")} for ${p.name}`,
    });
  }
  const unitPrice = parseDecimal(p.unitPrice).add(extra);
  return {
    productId: p.id,
    name: optionLineName(p.name, picks),
    sku: p.sku,
    unitPrice: formatFiatAmount(unitPrice, p.currency),
    qty,
    lineTotal: formatFiatAmount(unitPrice.mul(qty), p.currency),
  };
}

function customLine(name: string, unitPrice: string, qty: number, currency: string): SaleItemDto {
  return {
    productId: null,
    name,
    sku: null,
    unitPrice,
    qty,
    lineTotal: formatFiatAmount(parseDecimal(unitPrice).mul(qty), currency),
  };
}

function requestFor(
  saleId: string,
  n: number,
  asset: PayAsset,
  total: Decimal,
  currency: string,
  status: PaymentRequestDto["status"],
  createdAt: string,
  payToken: SwapToken | null = null,
): PaymentRequestDto {
  const atPar = PAY_TOKENS[asset].pegCurrency === currency;
  const price = atPar ? "1" : priceOf(asset, currency);
  const baseUnits = fiatToAssetBaseUnits(total, parseDecimal(price), asset);
  const amount = baseUnitsToDecimalString(baseUnits, asset);
  const reference = b58(n + 500, 44);
  const token = asset === "SOL" ? "" : `&spl-token=${b58(asset === "USDC" ? 1 : 2, 44)}`;
  return {
    id: `${saleId}-r`,
    asset,
    amount,
    amountBaseUnits: baseUnits.toString(),
    recipient: MY_WALLET,
    reference,
    // Filming the landing video: the QR on screen encodes only the site, never a payable request.
    solanaPayUrl: devRecording()
      ? `${location.origin}/`
      : payToken && asset === "USDC"
        ? `solana:${location.origin}/api/pay/${reference}`
        : `solana:${MY_WALLET}?amount=${amount.replace(/\.?0+$/, "")}${token}&reference=${reference}&label=Kedai%20Kopi&message=S-${String(n).padStart(4, "0")}`,
    network: "devnet",
    status,
    expiresAt: new Date(Date.parse(createdAt) + 120_000).toISOString(),
    price,
    priceAt: createdAt,
    atPar,
    payWith:
      payToken && asset === "USDC"
        ? swapEstimate(payToken, baseUnits, currency, n, createdAt)
        : null,
  };
}

/** What the till shows for a swap token: the real estimate rule (slippage + buffer, rounded up). */
function swapEstimate(
  token: SwapToken,
  usdcBaseUnits: bigint,
  currency: string,
  n: number,
  at: string,
): NonNullable<PaymentRequestDto["payWith"]> {
  const usdc = parseDecimal(priceOf("USDC", currency));
  const price = parseDecimal(swapPriceOf(token, currency));
  const decimals = SWAP_TOKENS[token].decimals;
  const units = tokenInForUsdc({
    usdcBaseUnits,
    usdcUsd: usdc,
    tokenUsd: price,
    tokenDecimals: decimals,
    bufferBps: 150,
  });
  return {
    token,
    mint: b58(n + 700, 44),
    estimate: tokenBaseUnitsToDecimalString(units, decimals),
    priceUsd: price.div(usdc).toSignificantDigits(8).toFixed(),
    priceAt: at,
  };
}

function paymentFor(
  saleId: string,
  n: number,
  request: PaymentRequestDto,
  currency: string,
  settledAt: string,
  review = false,
): PaymentDto {
  return {
    id: `${saleId}-p`,
    asset: request.asset,
    amount: request.amount,
    signature: b58(n, 88),
    explorerUrl: explorer(b58(n, 88)),
    payer: b58(n + 9000, 44),
    status: review ? "review" : "finalized",
    settledAt,
    // The chain's figure; a fixture uses the estimate less a little unspent buffer.
    paidWith: request.payWith && {
      token: request.payWith.token,
      amount: parseDecimal(request.payWith.estimate)
        .mul("0.988")
        .toDecimalPlaces(SWAP_TOKENS[request.payWith.token].decimals)
        .toFixed(SWAP_TOKENS[request.payWith.token].decimals),
    },
    value: {
      currency,
      amount: formatFiatAmount(
        parseDecimal(request.amount).mul(parseDecimal(request.price)),
        currency,
      ),
      price: request.price,
      at: settledAt,
    },
  };
}

/** How long a filmed QR sale waits before the fixture settles it (dev-only ?record=1). */
export const RECORD_SETTLE_MS = 2500;

/**
 * Dev-only, for filming the landing video (?record=1): an open QR sale whose request is at least
 * RECORD_SETTLE_MS old turns paid, with a FAKE finalized payment for the exact amount asked.
 * Returns whether it settled. Never called outside record mode.
 */
export function settleForRecording(sale: SaleDto, now = Date.now()): boolean {
  const request = sale.request;
  if (sale.channel !== "solana_qr" || sale.status !== "awaiting_payment") return false;
  if (request?.status !== "active") return false;
  if (now - Date.parse(request.priceAt) < RECORD_SETTLE_MS) return false;
  const settledAt = new Date(now).toISOString();
  request.status = "paid";
  sale.status = "paid";
  sale.paidAt = settledAt;
  sale.payments = [
    paymentFor(sale.id, Number(sale.number.slice(2)), request, sale.currency, settledAt),
  ];
  return true;
}

function buildSale(s: SaleSeed): SaleDto {
  const saleId = id(5000 + s.n);
  const lines = s.items.reduce((sum, i) => sum.plus(parseDecimal(i.lineTotal)), parseDecimal("0"));
  const rule = taxRule(s.tax);
  const taxed = applyTax(lines, rule, s.currency);
  const total = taxed.total;
  const paid = s.status === "paid" || s.status === "review";
  const request =
    s.channel === "solana_qr" && s.asset
      ? requestFor(
          saleId,
          s.n,
          s.asset,
          total,
          s.currency,
          paid ? "paid" : s.status === "awaiting_payment" ? "active" : "expired",
          s.occurredAt,
          s.payToken ?? null,
        )
      : null;
  const settledAt = new Date(Date.parse(s.occurredAt) + 40_000).toISOString();
  const payments: PaymentDto[] =
    request && paid
      ? [paymentFor(saleId, s.n, request, s.currency, settledAt, s.status === "review")]
      : [];
  return {
    id: saleId,
    number: `S-${String(s.n).padStart(4, "0")}`,
    channel: s.channel,
    status: s.status,
    reviewReason: s.reviewReason ?? null,
    currency: s.currency,
    subtotal: formatFiatAmount(taxed.subtotal, s.currency),
    tax: rule && {
      name: rule.name,
      rate: rule.rate,
      inclusive: rule.inclusive,
      amount: formatFiatAmount(taxed.tax, s.currency),
      registrationNo: rule.registrationNo,
    },
    total: formatFiatAmount(total, s.currency),
    note: s.note ?? null,
    occurredAt: s.occurredAt,
    paidAt: s.status === "paid" ? (s.channel === "solana_qr" ? settledAt : s.occurredAt) : null,
    createdAt: s.occurredAt,
    items: s.items,
    request,
    payments,
    lowStock: [],
  };
}

/** `count` sales spread over the last `days` days, newest last. */
function salesFor(
  products: ProductDto[],
  count: number,
  days: number,
  seed: number,
  currency: string,
  tax?: TaxSettings,
): SaleDto[] {
  const rnd = seeded(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
  const out: SaleDto[] = [];
  for (let n = 1; n <= count; n++) {
    const channel = pick(CHANNEL_MIX);
    const lines = 1 + Math.floor(rnd() * 3);
    const items =
      products.length === 0
        ? [customLine("Custom amount", "10.00", 1, currency)]
        : Array.from({ length: lines }, () => line(pick(products), 1 + Math.floor(rnd() * 3)));
    // Older sales first; the newest few are today.
    const age = Math.floor(((count - n) / count) * days * DAY + rnd() * 3_600_000);
    const asset = channel === "solana_qr" ? pick(ASSET_MIX) : null;
    out.push(
      buildSale({
        n,
        channel,
        status: "paid",
        asset,
        payToken: asset === "USDC" && n % 4 === 0 ? SwapToken[n % SwapToken.length] : null,
        occurredAt: new Date(Date.now() - age).toISOString(),
        items,
        currency,
        tax,
      }),
    );
  }
  return out;
}

// ---------- datasets ----------
type Dataset = {
  me: MeResponse;
  profile: ProfileDto;
  products: ProductDto[];
  sales: SaleDto[];
};

const me = (balances: MeResponse["balances"], payAssets: PayAsset[]): MeResponse => ({
  privyUserId: "did:privy:dev-fixture",
  email: "you@example.com",
  wallet: { address: MY_WALLET, network: "devnet", kind: "embedded", client: "privy" },
  balances,
  payAssets,
  swapTokens: payAssets.includes("USDC") ? [...SwapToken] : [],
});

const NO_TAX: TaxSettings = {
  enabled: false,
  name: null,
  rate: null,
  inclusive: false,
  registrationNo: null,
};

/** Malaysia's service tax on food and drink, added at checkout (the demo café). */
const SST: TaxSettings = {
  enabled: true,
  name: "SST",
  rate: "6",
  inclusive: false,
  registrationNo: "W10-1808-32000123",
};

const profile = (over: Partial<ProfileDto> = {}): ProfileDto => ({
  businessName: "Kedai Kopi Iman",
  baseCurrency: "myr",
  country: "MY",
  tax: NO_TAX,
  storeIcon: "loops-30",
  acceptSwapTokens: true,
  walletAddress: MY_WALLET,
  email: "you@example.com",
  ...over,
});

const ALL_ASSETS: PayAsset[] = ["USDC", "SOL", "MYRC"];

function demo(): Dataset {
  const products = CAFE.map((p, i) => product(i, p, "myr"));
  const sales = salesFor(products, 46, 30, 7, "myr", SST);
  // A few paid sales earlier today (UTC), so the Overview's "Sales today" card has numbers.
  const midnight = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const today: [ManualChannel | "solana_qr", PayAsset | null, number][] = [
    ["cash", null, 4],
    ["solana_qr", "USDC", 3],
    ["cash", null, 2],
  ];
  for (const [channel, asset, k] of today) {
    const i = sales.length - k;
    const p = products[(k * 3) % products.length];
    if (i < 0 || !p) continue;
    sales[i] = buildSale({
      n: i + 1,
      channel,
      status: "paid",
      asset,
      occurredAt: new Date(Math.max(midnight + 60_000, Date.now() - k * 17 * 60_000)).toISOString(),
      items: [line(p, k - 1)],
      currency: "myr",
      tax: SST,
    });
  }
  // The newest sale is waiting on a QR payment, so the Sell/Sale screens have one to show.
  const last = sales.at(-1);
  if (last && products[0]) {
    sales[sales.length - 1] = buildSale({
      n: sales.length,
      channel: "solana_qr",
      status: "awaiting_payment",
      asset: "USDC",
      occurredAt: ts(-2),
      items: [line(products[0], 2)],
      currency: "myr",
      tax: SST,
    });
  }
  return {
    me: me({ USDC: "1284.500000", SOL: "3.250000000", MYRC: "420.000000" }, ALL_ASSETS),
    profile: profile({ tax: SST }),
    products,
    sales,
  };
}

function worst(): Dataset {
  const products = [
    ...WORST_PRODUCTS.map((p, i) => product(i, p, "idr")),
    ...CAFE.map((p, i) => product(100 + i, p, "idr")),
  ];
  // Prices include the tax, with the longest name and registration number allowed.
  const worstTax: TaxSettings = {
    enabled: true,
    name: "Pajak Pertambahan Ni",
    rate: "11.125",
    inclusive: true,
    registrationNo: "01.234.567.8-901.000-0000000000000000000",
  };
  const sales = salesFor(products, 60, 30, 3, "idr", worstTax);
  const n0 = sales.length;
  const worstProduct = products[0];
  sales.push(
    buildSale({
      n: n0 + 1,
      channel: "solana_qr",
      status: "review",
      reviewReason: "overpaid",
      asset: "SOL",
      occurredAt: ts(-30),
      items: worstProduct ? [line(worstProduct, 999)] : [],
      currency: "idr",
      note: "Customer said they'd pay the rest next week; check with the owner before refunding anything. ✨".slice(
        0,
        200,
      ),
    }),
    buildSale({
      n: n0 + 2,
      channel: "solana_qr",
      status: "expired",
      asset: "MYRC",
      occurredAt: ts(-90),
      items: [customLine("Custom amount", "12345.00", 1, "idr")],
      currency: "idr",
    }),
    buildSale({
      n: n0 + 3,
      channel: "cash",
      status: "void",
      asset: null,
      occurredAt: ts(-120),
      items: [customLine("a".repeat(80), "0.01", 1, "idr")],
      currency: "idr",
    }),
    // A sale in another currency the fixtures can't convert: the Overview leaves it out and says so.
    buildSale({
      n: n0 + 4,
      channel: "cash",
      status: "paid",
      asset: null,
      occurredAt: ts(-200),
      items: [customLine("Imported tea", "9.999", 1, "kwd")],
      currency: "kwd",
    }),
  );
  return {
    me: me({ USDC: "98765432.123456", SOL: "0.000000001", MYRC: "0.000000" }, ALL_ASSETS),
    profile: profile({
      businessName: "Kopi Luwak & Bánh Mì Emporium (Pasar Seni Branch, Kuala Lumpur) ✨".slice(
        0,
        60,
      ),
      baseCurrency: "idr",
      country: "ID",
      tax: worstTax,
      email: `${"a".repeat(54)}@example-very-long-domain.com`,
    }),
    products,
    sales,
  };
}

function empty(): Dataset {
  return {
    me: me({ USDC: "0.000000", SOL: "0.000000000" }, ["USDC", "SOL"]),
    profile: profile(),
    products: [],
    sales: [],
  };
}

/** A new account: no store name yet, so onboarding shows. Its PATCHes stick for the tab. */
function firstRun(): Dataset {
  return {
    me: me({ USDC: "0.000000", SOL: "0.000000000", MYRC: "0.000000" }, ALL_ASSETS),
    profile: profile({ businessName: null, baseCurrency: "usd", country: null, storeIcon: null }),
    products: [],
    sales: [],
  };
}

function one(): Dataset {
  const products = [product(0, ["Iced latte", "9.00", 1, 2], "myr")];
  return {
    me: me({ USDC: "9.000000", SOL: "0.010000000", MYRC: "0.000000" }, ALL_ASSETS),
    profile: profile(),
    products,
    sales: salesFor(products, 1, 1, 11, "myr"),
  };
}

function huge(): Dataset {
  const products = Array.from({ length: 240 }, (_, i) =>
    product(
      i,
      [
        `${CAFE[i % CAFE.length]?.[0] ?? "Item"} #${i + 1}`,
        `${(i % 50) * 1000 + 99}.99`,
        i % 4 === 0 ? null : (i % 37) - 3,
        5,
      ],
      "jpy",
    ),
  );
  const jpTax: TaxSettings = {
    enabled: true,
    name: "Tax",
    rate: "10",
    inclusive: true,
    registrationNo: "T1234567890123",
  };
  return {
    me: me({ USDC: "1234567.890000", SOL: "98765.123456789", MYRC: "500000.000000" }, ALL_ASSETS),
    profile: profile({ baseCurrency: "jpy", country: "JP", tax: jpTax }),
    products,
    sales: salesFor(products, 600, 400, 5, "jpy", jpTax),
  };
}

const BUILDERS: Record<Exclude<Mode, "error">, () => Dataset> = {
  demo,
  worst,
  empty,
  one,
  huge,
  "first-run": firstRun,
};
/** Each mode's base currency, needed before its dataset is built (to fetch live prices). */
const MODE_CURRENCY: Record<Exclude<Mode, "error">, string> = {
  demo: "myr",
  worst: "idr",
  empty: "myr",
  one: "myr",
  huge: "jpy",
  "first-run": "usd",
};
let cache: { mode: Mode; data: Dataset } | null = null;

// ---------- endpoint helpers ----------
const notFound = (what = "Not found") =>
  new ApiRequestError(404, { code: "not_found", message: what });
const disabled = () =>
  new ApiRequestError(400, {
    code: "dev_fixture",
    message: "Dev data mode: this action is disabled. Switch the toggle to Live to try it.",
  });

const CURRENCY_CODES = ["usd", "eur", "jpy", "gbp", "myr", "sgd", "inr", "idr", "kwd"];

function page<T>(items: T[], url: URL, defaultSize: number) {
  const pageNo = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const size = Math.max(1, Number(url.searchParams.get("pageSize") ?? defaultSize));
  return {
    items: items.slice((pageNo - 1) * size, pageNo * size),
    total: items.length,
    page: pageNo,
    pageSize: size,
  };
}

function listItem(s: SaleDto): SaleListItem {
  return {
    id: s.id,
    number: s.number,
    channel: s.channel,
    status: s.status,
    currency: s.currency,
    total: s.total,
    units: s.items.reduce((n, i) => n + i.qty, 0),
    asset: s.payments[0]?.asset ?? s.request?.asset ?? null,
    payToken: s.payments[0]?.paidWith?.token ?? s.request?.payWith?.token ?? null,
    occurredAt: s.occurredAt,
  };
}

const dayOf = (iso: string) => iso.slice(0, 10);
const zero = () => parseDecimal("0");

function analytics(d: Dataset, from: string, to: string): AnalyticsResponse {
  const c = d.profile.baseCurrency;
  const inRange = (s: SaleDto, a: string, b: string) =>
    s.status === "paid" &&
    dayOf(s.paidAt ?? s.occurredAt) >= a &&
    dayOf(s.paidAt ?? s.occurredAt) <= b;
  const span = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  const prevTo = dayOf(new Date(Date.parse(from) - DAY).toISOString());
  const prevFrom = dayOf(new Date(Date.parse(from) - span * DAY).toISOString());

  const paid = d.sales.filter((s) => inRange(s, from, to));
  const mine = paid.filter((s) => s.currency === c);
  const prev = d.sales.filter((s) => inRange(s, prevFrom, prevTo) && s.currency === c);
  // Like the Worker: revenue before tax, except the payment breakdowns (what customers paid).
  const sum = (xs: SaleDto[]) => xs.reduce((t, s) => t.plus(parseDecimal(s.total)), zero());
  const net = (xs: SaleDto[]) => xs.reduce((t, s) => t.plus(parseDecimal(s.subtotal)), zero());
  const taxOf = (xs: SaleDto[]) =>
    xs.reduce((t, s) => t.plus(parseDecimal(s.tax?.amount ?? "0")), zero());
  const gross = net(mine);

  const units = (xs: SaleDto[]) =>
    xs.reduce((n, s) => n + s.items.reduce((m, i) => m + i.qty, 0), 0);
  const dayStats = (xs: SaleDto[], start: string) =>
    Array.from({ length: span }, (_, i) => {
      const date = dayOf(new Date(Date.parse(start) + i * DAY).toISOString());
      const day = xs.filter((s) => dayOf(s.paidAt ?? s.occurredAt) === date);
      return { date, gross: formatFiatAmount(net(day), c), orders: day.length, units: units(day) };
    });
  const daily = dayStats(mine, from);
  const previousDaily = dayStats(prev, prevFrom);

  const byChannel = new Map<SaleChannel, SaleDto[]>();
  for (const s of mine) byChannel.set(s.channel, [...(byChannel.get(s.channel) ?? []), s]);

  const byAsset = new Map<PayAsset, { amount: Decimal; gross: Decimal; orders: number }>();
  for (const s of mine) {
    const p = s.payments[0];
    if (!p) continue;
    const cur = byAsset.get(p.asset) ?? { amount: zero(), gross: zero(), orders: 0 };
    byAsset.set(p.asset, {
      amount: cur.amount.plus(parseDecimal(p.amount)),
      gross: cur.gross.plus(parseDecimal(s.total)),
      orders: cur.orders + 1,
    });
  }

  const top = new Map<
    string,
    { productId: string | null; name: string; units: number; gross: Decimal }
  >();
  for (const s of mine) {
    const total = parseDecimal(s.total);
    const share = s.tax?.inclusive && total.gt(0) ? parseDecimal(s.subtotal).div(total) : null;
    for (const i of s.items) {
      const key = i.productId ?? `custom:${i.name}`;
      const cur = top.get(key) ?? { productId: i.productId, name: i.name, units: 0, gross: zero() };
      const lineTotal = parseDecimal(i.lineTotal);
      top.set(key, {
        ...cur,
        units: cur.units + i.qty,
        gross: cur.gross.plus(share ? lineTotal.mul(share) : lineTotal),
      });
    }
  }

  return {
    currency: c,
    from,
    to,
    totals: {
      gross: formatFiatAmount(gross, c),
      tax: formatFiatAmount(taxOf(mine), c),
      orders: mine.length,
      averageOrder: mine.length ? formatFiatAmount(gross.div(mine.length), c) : "0",
      units: mine.reduce((n, s) => n + s.items.reduce((m, i) => m + i.qty, 0), 0),
    },
    previous: { gross: formatFiatAmount(net(prev), c), orders: prev.length },
    daily,
    previousDaily,
    byChannel: [...byChannel].map(([channel, xs]) => ({
      channel,
      gross: formatFiatAmount(sum(xs), c),
      orders: xs.length,
    })),
    byAsset: [...byAsset].map(([asset, v]) => ({
      asset,
      amount: v.amount.toFixed(PAY_TOKENS[asset].decimals),
      gross: formatFiatAmount(v.gross, c),
      orders: v.orders,
    })),
    topProducts: [...top.values()]
      .sort((a, b) => b.gross.cmp(a.gross))
      .slice(0, 5)
      .map((t) => ({ ...t, gross: formatFiatAmount(t.gross, c) })),
    productSales: [...top.values()].flatMap((t) =>
      t.productId
        ? [{ productId: t.productId, units: t.units, gross: formatFiatAmount(t.gross, c) }]
        : [],
    ),
    lowStock: d.products
      .filter((p) => p.lowStock && p.stockQty !== null && !p.archived)
      .map((p) => ({
        id: p.id,
        name: p.name,
        stockQty: p.stockQty ?? 0,
        lowStockAt: p.lowStockAt,
      })),
    // The fixtures never convert: a sale in another currency shows as having no rate.
    converted: [],
    ratesAt: null,
    otherCurrencies: [...new Set(paid.filter((s) => s.currency !== c).map((s) => s.currency))],
    truncated: false,
  };
}

type CartLine = {
  productId?: string;
  name?: string;
  unitPrice?: string;
  options?: string[];
  qty: number;
};

function cartItems(d: Dataset, lines: CartLine[]): SaleItemDto[] {
  return lines.map((l) => {
    if (l.productId) {
      const p = d.products.find((x) => x.id === l.productId && !x.archived);
      if (!p) {
        throw new ApiRequestError(400, {
          code: "product_unavailable",
          message: "A product in the cart is no longer available",
        });
      }
      return line(p, l.qty, l.options ?? []);
    }
    return customLine(l.name ?? "Custom amount", l.unitPrice ?? "0", l.qty, d.profile.baseCurrency);
  });
}

function takeStock(d: Dataset, items: SaleItemDto[], sign: 1 | -1) {
  for (const i of items) {
    const p = d.products.find((x) => x.id === i.productId);
    if (!p || p.stockQty === null) continue;
    p.stockQty -= sign * i.qty;
    p.lowStock = p.stockQty < 0 || (p.lowStockAt !== null && p.stockQty <= p.lowStockAt);
  }
}

function withLowStock(d: Dataset, s: SaleDto): SaleDto {
  const ids = new Set(s.items.map((i) => i.productId));
  return {
    ...structuredClone(s),
    lowStock:
      s.status === "paid"
        ? d.products
            .filter((p) => ids.has(p.id) && p.lowStock && p.stockQty !== null)
            .map((p) => ({ id: p.id, name: p.name, stockQty: p.stockQty ?? 0 }))
        : [],
  };
}

const body = <T>(init: RequestInit) => JSON.parse(String(init.body ?? "{}")) as T;

/**
 * Sales and products can be rung up, edited and voided against the in-memory fixture, so the
 * screens can be exercised end to end. A QR sale never turns paid here (no payment is faked),
 * except under the dev-only ?record=1 that films the landing video.
 */
function mutate(
  d: Dataset,
  method: string,
  parts: string[],
): ((init: RequestInit) => unknown) | null {
  const [area, sub, action] = parts;
  if (area === "profile" && method === "PATCH" && !sub) {
    return (init) => {
      // The real schema, so the forms see the same validation errors as against the Worker.
      const parsed = updateProfileInput.safeParse(body<unknown>(init));
      if (!parsed.success) {
        throw new ApiRequestError(400, {
          code: "invalid_request",
          message: parsed.error.issues[0]?.message ?? "Invalid request",
        });
      }
      const { businessName, baseCurrency, country, tax, storeIcon, acceptSwapTokens } = parsed.data;
      if (businessName !== undefined) d.profile.businessName = businessName;
      if (storeIcon !== undefined) d.profile.storeIcon = storeIcon;
      if (acceptSwapTokens !== undefined) d.profile.acceptSwapTokens = acceptSwapTokens;
      if (baseCurrency !== undefined) d.profile.baseCurrency = baseCurrency;
      if (country !== undefined) d.profile.country = country;
      if (tax) d.profile.tax = { ...tax, registrationNo: tax.registrationNo ?? null };
      return structuredClone(d.profile);
    };
  }
  if (area === "products" && method === "POST" && !sub) {
    return (init) => {
      const b = body<Partial<ProductDto> & { name: string; unitPrice: string }>(init);
      const p = product(
        d.products.length + 300,
        [b.name, b.unitPrice, b.stockQty ?? null, b.lowStockAt ?? null],
        b.currency ?? d.profile.baseCurrency,
      );
      p.sku = b.sku ?? null;
      p.options = b.options ?? [];
      d.products.unshift(p);
      return structuredClone(p);
    };
  }
  if (
    area === "products" &&
    sub &&
    action === "image" &&
    (method === "PUT" || method === "DELETE")
  ) {
    return (init) => {
      const p = d.products.find((x) => x.id === sub);
      if (!p) throw notFound("Product not found");
      const image = method === "PUT" ? body<{ image: string }>(init).image : null;
      if (image) photoStore.set(p.id, image);
      else photoStore.delete(p.id);
      const now = new Date().toISOString();
      Object.assign(p, { imageVersion: image ? now : null, updatedAt: now });
      return structuredClone(p);
    };
  }
  if (area === "products" && method === "DELETE" && sub && !action) {
    return () => {
      const i = d.products.findIndex((x) => x.id === sub);
      if (i < 0) throw notFound("Product not found");
      d.products.splice(i, 1);
      photoStore.delete(sub);
      return null;
    };
  }
  if (area === "products" && method === "PATCH" && sub) {
    return (init) => {
      const p = d.products.find((x) => x.id === sub);
      if (!p) throw notFound("Product not found");
      Object.assign(p, body<Partial<ProductDto>>(init), { updatedAt: new Date().toISOString() });
      if (p.stockQty === null) p.lowStockAt = null;
      p.lowStock =
        p.stockQty !== null &&
        (p.stockQty < 0 || (p.lowStockAt !== null && p.stockQty <= p.lowStockAt));
      return structuredClone(p);
    };
  }
  if (area !== "sales" || method !== "POST") return null;
  const nextN = () => d.sales.length + 1;
  if (!sub) {
    return (init) => {
      const b = body<{
        channel: ManualChannel;
        lines: CartLine[];
        note?: string;
        occurredAt?: string;
      }>(init);
      const items = cartItems(d, b.lines);
      const sale = buildSale({
        n: nextN(),
        channel: b.channel,
        status: "paid",
        asset: null,
        occurredAt: b.occurredAt ?? new Date().toISOString(),
        items,
        currency: d.profile.baseCurrency,
        note: b.note ?? null,
        tax: d.profile.tax,
      });
      takeStock(d, items, 1);
      d.sales.push(sale);
      return withLowStock(d, sale);
    };
  }
  if (sub === "checkout") {
    return (init) => {
      const b = body<{ lines: CartLine[]; asset: PayAsset; payToken?: SwapToken; note?: string }>(
        init,
      );
      if (quoteLive) assertQuotable(b.asset, d.profile.baseCurrency);
      if (b.payToken) assertSwapAccepted(d.profile);
      if (quoteLive && b.payToken) assertSwapQuotable(b.payToken, d.profile.baseCurrency);
      const sale = buildSale({
        n: nextN(),
        channel: "solana_qr",
        status: "awaiting_payment",
        asset: b.asset,
        payToken: b.payToken ?? null,
        occurredAt: new Date().toISOString(),
        items: cartItems(d, b.lines),
        currency: d.profile.baseCurrency,
        note: b.note ?? null,
        tax: d.profile.tax,
      });
      d.sales.push(sale);
      return structuredClone(sale);
    };
  }
  const sale = d.sales.find((s) => s.id === sub);
  if (!sale) return () => Promise.reject(notFound("Sale not found"));
  if (action === "sync") {
    return () => {
      // Filming the landing video only: settle the QR sale, taking stock as a paid sale does.
      const settled = devRecording() && settleForRecording(sale);
      if (settled) takeStock(d, sale.items, 1);
      return {
        sale: withLowStock(d, sale),
        onChain: settled ? "finalized" : "none",
      } satisfies SaleSyncResponse;
    };
  }
  if (action === "request") {
    return (init) => {
      const { asset, payToken } = body<{ asset: PayAsset; payToken?: SwapToken }>(init);
      if (quoteLive) assertQuotable(asset, sale.currency);
      if (payToken) assertSwapAccepted(d.profile);
      if (quoteLive && payToken) assertSwapQuotable(payToken, sale.currency);
      const n = Number(sale.number.slice(2));
      const total = parseDecimal(sale.total);
      sale.request = requestFor(
        sale.id,
        n + 77,
        asset,
        total,
        sale.currency,
        "active",
        new Date().toISOString(),
        payToken ?? null,
      );
      return structuredClone(sale);
    };
  }
  if (action === "void") {
    return () => {
      if (sale.channel === "solana_qr" && sale.status === "paid") {
        throw new ApiRequestError(409, {
          code: "cannot_void",
          message: "A sale paid on Solana can't be voided",
        });
      }
      if (sale.status === "paid") takeStock(d, sale.items, -1);
      sale.status = "void";
      if (sale.request?.status === "active") sale.request.status = "superseded";
      return structuredClone(sale);
    };
  }
  return null;
}

export async function devFixture(mode: Mode, path: string, init: RequestInit): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 150)); // let loading states paint
  if (mode === "error") {
    throw new ApiRequestError(503, {
      code: "database_unavailable",
      message: "The database is temporarily unavailable. Please try again in a moment.",
    });
  }
  // Live prices first (all but "worst"), so the seeded history and new quotes use them too.
  const usesLive = mode !== "worst";
  quoteLive = usesLive;
  if (usesLive) {
    const base = cache?.mode === mode ? cache.data.profile.baseCurrency : MODE_CURRENCY[mode];
    const pegs = Object.values(PAY_TOKENS).flatMap((t) => (t.pegCurrency ? [t.pegCurrency] : []));
    await loadLivePrices([base, ...pegs]);
  }
  if (cache?.mode !== mode) cache = { mode, data: BUILDERS[mode]() };
  const d = cache.data;
  const url = new URL(path, "https://dev.local");
  const method = (init.method ?? "GET").toUpperCase();
  const parts = url.pathname.split("/").filter(Boolean);

  const write = mutate(d, method, parts);
  if (write) return write(init);
  if (method !== "GET") throw disabled();

  switch (parts[0]) {
    // Copies, like a real response: the PATCH above edits d.profile in place, and handing out the
    // object itself would change React Query's cached data under it (no re-render on save).
    case "me":
      return structuredClone(d.me);
    case "profile":
      return structuredClone(d.profile);
    case "currencies":
      if (usesLive) {
        // The real list: CoinGecko's supported_vs_currencies, filtered to ISO 4217 by the Worker.
        const r = await fetch("/api/currencies").catch(() => null);
        if (r?.ok) return (await r.json()) as CurrenciesResponse;
      }
      return {
        currencies: CURRENCY_CODES.flatMap((c) => {
          const f = getFiatCurrency(c);
          return f ? [{ code: c, name: f.name, minorUnits: f.minorUnits }] : [];
        }),
        source: "snapshot",
        asOf: null,
      } satisfies CurrenciesResponse;
    case "prices":
      if (parts[1] === "assets") {
        if (usesLive) {
          const currency = (url.searchParams.get("currency") ?? "usd").toLowerCase();
          await loadLivePrices([currency]);
          const hit = live.get(currency);
          if (hit) return structuredClone(hit.res);
          throw new ApiRequestError(503, {
            code: "price_unavailable",
            message: "Prices are temporarily unavailable",
          });
        }
        return assetPrices(
          (url.searchParams.get("currency") ?? "usd").toLowerCase(),
          mode === "worst",
        );
      }
      throw notFound();
    case "products": {
      if (parts[1] === "images") {
        const ids = (url.searchParams.get("ids") ?? "").split(",");
        return {
          images: Object.fromEntries(
            ids.flatMap((i) => {
              const img = photoStore.get(i);
              return img ? [[i, img]] : [];
            }),
          ),
        } satisfies ProductImagesResponse;
      }
      if (parts[1]) {
        const p = d.products.find((x) => x.id === parts[1]);
        if (!p) throw notFound("Product not found");
        return structuredClone(p);
      }
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const status = url.searchParams.get("status") ?? "active";
      const items = d.products.filter(
        (p) =>
          (status === "all" || p.archived === (status === "archived")) &&
          (!q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q)),
      );
      return structuredClone(page(items, url, 50)) satisfies ProductListResponse;
    }
    case "sales": {
      if (parts[1] === "next-number") {
        return { number: `S-${String(d.sales.length + 1).padStart(4, "0")}` };
      }
      if (parts[1]) {
        const s = d.sales.find((x) => x.id === parts[1]);
        if (!s) throw notFound("Sale not found");
        return withLowStock(d, s);
      }
      const p = url.searchParams;
      const q = (p.get("q") ?? "").replace(/^s-?/i, "").replace(/^0+/, "");
      const items = [...d.sales]
        .reverse()
        .filter(
          (s) =>
            (!p.get("channel") || s.channel === p.get("channel")) &&
            (!p.get("status") || s.status === p.get("status")) &&
            (!p.get("from") || dayOf(s.occurredAt) >= (p.get("from") ?? "")) &&
            (!p.get("to") || dayOf(s.occurredAt) <= (p.get("to") ?? "")) &&
            (!q || s.number.replace(/^S-0*/, "") === q),
        )
        .map(listItem);
      return page(items, url, 20) satisfies SaleListResponse;
    }
    case "analytics": {
      const today = dayOf(new Date().toISOString());
      return analytics(
        d,
        url.searchParams.get("from") ?? today,
        url.searchParams.get("to") ?? today,
      );
    }
    default:
      throw notFound();
  }
}

/** A tiny CSV per export file, clearly marked as fixture data. */
export async function devDownload(
  mode: Mode,
  path: string,
): Promise<{ blob: Blob; filename: string }> {
  await new Promise((r) => setTimeout(r, 150));
  if (mode === "error") {
    throw new ApiRequestError(503, {
      code: "database_unavailable",
      message: "The database is temporarily unavailable. Please try again in a moment.",
    });
  }
  const file = new URL(path, "https://dev.local").pathname.split("/").pop() ?? "export.csv";
  const csv = `﻿note\r\nDev fixture data (${mode}). Not real records.\r\n`;
  return { blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), filename: `fixture-${file}` };
}
