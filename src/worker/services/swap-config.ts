// Which swap tokens (src/shared/swap-tokens.ts) this deployment accepts, how they're routed, and
// the guards every quote must pass. From wrangler vars; nothing here does I/O.
//   Devnet  → our own Orca Whirlpools of same-decimals lookalike tokens against the Devnet USDC
//             (DEVNET_SWAP_TOKENS, written by scripts/devnet-swap-pools.ts).
//   Mainnet → Jupiter Swap API V2 (/build), the real tokens.
// A token is offered only when USDC is accepted here and CoinGecko has a key (on-chain prices
// need one), so a quote always has a live price and liquidity figure behind it.
import { SWAP_TOKENS, SwapToken } from "@shared/swap-tokens";
import { z } from "zod";
import type { PayConfig } from "./pay-config";

export type SwapRoute = "orca" | "jupiter";

export type SwapTokenRoute = {
  /** The mint the customer pays with on THIS network (a lookalike on Devnet). */
  mint: string;
  /** Orca Whirlpool (Devnet only). */
  pool: string | null;
  tokenProgram: "spl" | "token2022";
};

export type SwapConfig = {
  route: SwapRoute | null;
  tokens: Partial<Record<SwapToken, SwapTokenRoute>>;
  /** In registry order. */
  enabled: SwapToken[];
  /** Route slippage tolerance (bps). */
  slippageBps: number;
  /** Extra over the market-price estimate on top of slippage (fees, drift between quote and scan). */
  bufferBps: number;
  /** A token's total pool reserve (USD, CoinGecko on-chain) must be at least this. */
  minLiquidityUsd: string;
  maxPriceImpactBps: number;
  /** A route's (or pool's) price may differ from CoinGecko's by at most this. */
  maxDeviationBps: number;
  /**
   * The token must have traded on-chain within this many seconds. Looser than
   * PRICE_MAX_AGE_SECONDS: CoinGecko's last_trade_timestamp lags by minutes even for busy tokens.
   */
  maxTradeAgeSeconds: number;
  /** Absolute origin of this app for the transaction-request link, or null (use the request's). */
  publicAppUrl: string | null;
  jupiterApiKey: string;
};

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const devnetTokensSchema = z.record(
  z.string(),
  z.object({ mint: z.string().regex(MINT_RE), pool: z.string().regex(MINT_RE) }),
);

const int = (v: string | undefined, fallback: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
};

export function swapConfigFromEnv(env: Env, pay: PayConfig): SwapConfig {
  const vars = env as unknown as Record<string, string | undefined>;
  const network = pay.network;
  const route: SwapRoute | null =
    network === "devnet"
      ? "orca"
      : network === "mainnet" || network === "mainnet-beta"
        ? "jupiter"
        : null;
  const tokens: Partial<Record<SwapToken, SwapTokenRoute>> = {};

  if (route === "jupiter") {
    for (const t of SwapToken) {
      tokens[t] = {
        mint: SWAP_TOKENS[t].mainnetMint,
        pool: null,
        tokenProgram: SWAP_TOKENS[t].tokenProgram,
      };
    }
  } else if (route === "orca") {
    let raw: unknown = {};
    try {
      raw = JSON.parse(vars.DEVNET_SWAP_TOKENS?.trim() || "{}");
    } catch {
      console.warn("DEVNET_SWAP_TOKENS isn't valid JSON; no swap tokens offered");
    }
    const parsed = devnetTokensSchema.safeParse(raw);
    if (parsed.success) {
      for (const t of SwapToken) {
        const entry = parsed.data[t];
        if (entry) tokens[t] = { mint: entry.mint, pool: entry.pool, tokenProgram: "spl" };
      }
    } else {
      console.warn("DEVNET_SWAP_TOKENS has an unexpected shape; no swap tokens offered");
    }
  }

  const priced = (vars.COINGECKO_API_KEY ?? "").trim() !== "";
  const usdc = pay.enabled.includes("USDC");
  const url = (vars.PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  return {
    route,
    tokens,
    enabled: route && priced && usdc ? SwapToken.filter((t) => tokens[t]) : [],
    slippageBps: int(vars.SWAP_SLIPPAGE_BPS, 100, 1_000),
    bufferBps: int(vars.SWAP_BUFFER_BPS, 50, 1_000),
    minLiquidityUsd: /^\d+(\.\d+)?$/.test(vars.SWAP_MIN_LIQUIDITY_USD ?? "")
      ? (vars.SWAP_MIN_LIQUIDITY_USD as string)
      : "250000",
    maxPriceImpactBps: int(vars.SWAP_MAX_PRICE_IMPACT_BPS, 100, 1_000),
    maxDeviationBps: int(vars.SWAP_MAX_PRICE_DEVIATION_BPS, 300, 2_000),
    maxTradeAgeSeconds: int(vars.SWAP_MAX_TRADE_AGE_SECONDS, 900, 86_400),
    publicAppUrl: /^https:\/\/[^\s/]+$/.test(url) ? url : null,
    jupiterApiKey: (vars.JUPITER_API_KEY ?? "").trim(),
  };
}
