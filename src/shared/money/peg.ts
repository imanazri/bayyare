// Stablecoin peg cross-check (a warning only). It compares USDC/USD with the median USD price of
// other dollar stablecoins from the same CoinGecko response. It never changes the USDC price used
// for quotes and never picks a "best" price. The hard stop is still USDC_DEPEG_MIN/MAX.
// The coins can share price sources, so agreement doesn't prove accuracy.
import { Decimal, parseDecimal } from "./decimal";

/** CoinGecko coin ids, checked against the live API on 2026-12-07. Reference only, never settled. */
export const PEG_REFERENCE_COINS = ["tether", "paypal-usd", "usds"] as const;
/** At least this many fresh peers are needed for a meaningful median. */
export const PEG_MIN_PEERS = 2;

export type PegPeer = { coinId: string; usd: string | undefined; lastUpdatedAt: number | null };

export type PegCheck = {
  /** ok: USDC agrees with peers within tolerance. warn: it doesn't. unavailable: too few peers. */
  status: "ok" | "warn" | "unavailable";
  usdcUsd: string;
  /** Median USD price of the fresh peers (decimal string), null when unavailable. */
  medianUsd: string | null;
  /** |USDC − median| / median as a decimal string (0.004 = 0.4%), null when unavailable. */
  deviation: string | null;
  peersUsed: number;
};

export function median(values: Decimal[]): Decimal {
  if (values.length === 0) throw new Error("median of an empty list");
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid] as Decimal;
  return sorted.length % 2 === 1 ? hi : (sorted[mid - 1] as Decimal).plus(hi).div(2);
}

export function stablecoinPegCheck(input: {
  usdcUsd: string;
  peers: PegPeer[];
  nowSeconds: number;
  maxAgeSeconds: number;
  tolerance: Decimal;
}): PegCheck {
  const usable: Decimal[] = [];
  for (const peer of input.peers) {
    if (peer.usd === undefined || peer.lastUpdatedAt === null) continue;
    if (input.nowSeconds - peer.lastUpdatedAt > input.maxAgeSeconds) continue; // stale
    let price: Decimal;
    try {
      price = parseDecimal(peer.usd);
    } catch {
      continue;
    }
    if (price.gt(0)) usable.push(price);
  }
  if (usable.length < PEG_MIN_PEERS) {
    return {
      status: "unavailable",
      usdcUsd: input.usdcUsd,
      medianUsd: null,
      deviation: null,
      peersUsed: usable.length,
    };
  }
  const mid = median(usable);
  const deviation = parseDecimal(input.usdcUsd).minus(mid).abs().div(mid);
  return {
    status: deviation.gt(input.tolerance) ? "warn" : "ok",
    usdcUsd: input.usdcUsd,
    medianUsd: mid.toFixed(),
    deviation: deviation.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(),
    peersUsed: usable.length,
  };
}
