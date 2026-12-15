// Tokens a customer can pay with that are swapped into USDC for the merchant (docs/decisions.md,
// 2026-12-15 "Pay with Solana tokens"). Curated: nothing outside this list is ever quoted. The
// merchant always receives an exact USDC amount; the customer's own wallet signs one transaction
// that swaps their token and pays it. Pure data: no env, no I/O.
//
// Prices and liquidity always come from the REAL Mainnet token (CoinGecko on-chain, by mint), also
// on Devnet, where the token is a same-decimals lookalike traded in our own Orca pool.

export const SwapToken = ["JUP", "PUMP", "BONK", "WIF", "ZEC"] as const;
export type SwapToken = (typeof SwapToken)[number];

export type SwapTokenInfo = {
  symbol: SwapToken;
  name: string;
  /** Same on Mainnet and for the Devnet lookalike. */
  decimals: number;
  /** The real token on Mainnet: what we price and liquidity-check. */
  mainnetMint: string;
  /** Mainnet token program. Devnet lookalikes are always the classic SPL Token program. */
  tokenProgram: "spl" | "token2022";
  coingeckoId: string;
};

export const SWAP_TOKENS: Readonly<Record<SwapToken, SwapTokenInfo>> = {
  JUP: {
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    mainnetMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    tokenProgram: "spl",
    coingeckoId: "jupiter-exchange-solana",
  },
  PUMP: {
    symbol: "PUMP",
    name: "Pump",
    decimals: 6,
    mainnetMint: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn",
    tokenProgram: "token2022",
    coingeckoId: "pump-fun",
  },
  BONK: {
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
    mainnetMint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    tokenProgram: "spl",
    coingeckoId: "bonk",
  },
  WIF: {
    symbol: "WIF",
    name: "dogwifhat",
    decimals: 6,
    mainnetMint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    tokenProgram: "spl",
    coingeckoId: "dogwifcoin",
  },
  // Zcash bridged to Solana through NEAR's Omni Bridge: the only liquid ZEC on Solana (zenZEC had
  // about $2k of reserves on 2026-12-15 and would fail the liquidity check).
  ZEC: {
    symbol: "ZEC",
    name: "Zcash",
    decimals: 8,
    mainnetMint: "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS",
    tokenProgram: "spl",
    coingeckoId: "zcash",
  },
};

/** Mainnet USDC: priced alongside the tokens (on Devnet too, where USDC is Circle's test mint). */
export const MAINNET_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const isSwapToken = (v: string): v is SwapToken =>
  (SwapToken as readonly string[]).includes(v);
