// The assets a sale can be paid in. Adding a local stablecoin = one entry here, its mint in
// wrangler.jsonc (`mintVar`), and a depeg band. Pure data: no env, no I/O.
import { type PayAsset, SOL_DECIMALS, USDC_DECIMALS } from "./domain";

export type PayToken = {
  asset: PayAsset;
  /** Ticker shown in the UI. */
  symbol: string;
  name: string;
  decimals: number;
  /** CoinGecko coin id for prices. */
  coingeckoId: string;
  /** Fiat the token is pegged to (lowercase ISO 4217), or null for a floating asset (SOL). */
  pegCurrency: string | null;
  /** native: SOL lamports. spl: an SPL Token (classic program) mint from config. */
  kind: "native" | "spl";
  /** wrangler var holding the mint for spl tokens. */
  mintVar: "USDC_MINT" | "MYRC_MINT" | null;
  /** wrangler vars for the peg band (price in pegCurrency), stablecoins only. */
  pegBandVars: { min: string; max: string } | null;
  /** Local icon under public/tokens. */
  icon: string;
};

export const PAY_TOKENS: Readonly<Record<PayAsset, PayToken>> = {
  USDC: {
    asset: "USDC",
    symbol: "USDC",
    name: "USD Coin",
    decimals: USDC_DECIMALS,
    coingeckoId: "usd-coin",
    pegCurrency: "usd",
    kind: "spl",
    mintVar: "USDC_MINT",
    pegBandVars: { min: "USDC_DEPEG_MIN", max: "USDC_DEPEG_MAX" },
    icon: "/tokens/usdc.svg",
  },
  SOL: {
    asset: "SOL",
    symbol: "SOL",
    name: "Solana",
    decimals: SOL_DECIMALS,
    coingeckoId: "solana",
    pegCurrency: null,
    kind: "native",
    mintVar: null,
    pegBandVars: null,
    icon: "/tokens/solana.svg",
  },
  // Malaysian ringgit stablecoin by BLOX. Mainnet mint myrcAs6bpP2g5oGHZ3qpgrfZQAFkbo9KUHdqYDXMjGv
  // (classic SPL Token, 6 decimals). On Devnet the mint is our own test token (scripts/).
  MYRC: {
    asset: "MYRC",
    symbol: "MYRC",
    name: "MYR Coin",
    decimals: 6,
    coingeckoId: "blox-myrc",
    pegCurrency: "myr",
    kind: "spl",
    mintVar: "MYRC_MINT",
    pegBandVars: { min: "MYRC_DEPEG_MIN", max: "MYRC_DEPEG_MAX" },
    icon: "/tokens/myrc.svg",
  },
};

export const payToken = (asset: PayAsset): PayToken => PAY_TOKENS[asset];
