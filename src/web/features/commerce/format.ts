// Display helpers for asset amounts and indicative fiat. Strings in, strings out: no JS numbers
// for money.
import type { PayAsset } from "@shared/domain";
import { assetToIndicativeFiat, Decimal, parseDecimal } from "@shared/money";
import { SWAP_TOKENS, type SwapToken } from "@shared/swap-tokens";
import { PAY_TOKENS } from "@shared/tokens";
import type { TokenSymbol } from "@web/components/ui/AssetIcon";
import { formatFiatSymbol } from "@web/components/ui/format";

/**
 * A crypto amount for display, rounded up so it never understates what's asked: at most 2
 * decimals ("4.152689" → "4.16"); under 1, 2 significant digits so small amounts stay meaningful
 * ("0.054321" → "0.055"). Grouped, trailing zeros trimmed, then padded to `minDp`. The exact
 * amount is still what the QR carries and what records store.
 */
function displayAmount(amount: string, minDp: number): string {
  let d: Decimal;
  try {
    d = parseDecimal(amount);
  } catch {
    return amount;
  }
  const shown = d.isZero()
    ? d
    : d.abs().gte(1)
      ? d.toDecimalPlaces(2, Decimal.ROUND_UP)
      : d.toSignificantDigits(2, Decimal.ROUND_UP);
  const [whole = "0", frac = ""] = shown.toFixed().split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const digits = frac.replace(/0+$/, "").padEnd(minDp, "0");
  return digits ? `${grouped}.${digits}` : grouped;
}

/** "25.000000" USDC → "25.00"; "0.012500000" SOL → "0.013"; "1.23456" SOL → "1.24". */
export function formatAssetAmount(amount: string, asset: PayAsset): string {
  return displayAmount(amount, PAY_TOKENS[asset].pegCurrency ? 2 : 0);
}

/** "25.00 USDC", "0.0125 SOL", "10.00 MYRC". */
export function assetLabel(amount: string, asset: PayAsset): string {
  return `${formatAssetAmount(amount, asset)} ${PAY_TOKENS[asset].symbol}`;
}

export const tokenIcon = (asset: PayAsset): TokenSymbol =>
  asset === "SOL" ? "sol" : (asset.toLowerCase() as TokenSymbol);

export const swapTokenIcon = (token: SwapToken): TokenSymbol => token.toLowerCase() as TokenSymbol;

/** "4.152689" JUP → "4.16 JUP"; "1234.50000" BONK → "1,234.5 BONK". */
export function swapTokenLabel(amount: string, token: SwapToken): string {
  return `${displayAmount(amount, 0)} ${SWAP_TOKENS[token].symbol}`;
}

/** "≈ RM 110.00" for an asset amount at `price` (1 unit in `currency`), or null if it can't. */
export function indicativeFiat(
  amount: string,
  price: string | null | undefined,
  currency: string,
): string | null {
  if (!price) return null;
  try {
    return `≈ ${formatFiatSymbol(assetToIndicativeFiat(amount, price, currency), currency)}`;
  } catch {
    return null;
  }
}

/** "RM 12.50" for a stored fiat amount (sale totals, product prices). */
export function money(amount: string, currency: string): string {
  try {
    return formatFiatSymbol(amount, currency);
  } catch {
    return `${amount} ${currency.toUpperCase()}`;
  }
}

/** "4m 05s", "45s"; null once `iso` has passed. */
export function countdown(iso: string, now = Date.now()): string | null {
  const ms = new Date(iso).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}
