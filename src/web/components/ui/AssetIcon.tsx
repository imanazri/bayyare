import { COUNTRY_CODES } from "@shared/countries";
import { CoinIcon } from "./icons";

// Country codes plus "EU" (not a country, but circle-flags ships it and EUR maps to it).
const COUNTRIES = new Set<string>([...COUNTRY_CODES, "EU"]);

// Round SVGs served from /public. Decorative: the code or name is always shown next to them.
const imgClass = "shrink-0 rounded-full ring-1 ring-black/5";

/** Circular country flag (circle-flags, MIT). `code` is ISO 3166-1 alpha-2, any case. */
export function Flag({ code, size = 20 }: { code: string; size?: number }) {
  const cc = code.toLowerCase();
  if (!COUNTRIES.has(cc.toUpperCase())) return <Placeholder size={size} />;
  return (
    <img
      src={`/flags/${cc}.svg`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={imgClass}
    />
  );
}

/** Flag for an ISO 4217 code (`usd` → US, `eur` → EU). Supranational X-codes get a coin glyph. */
export function CurrencyIcon({ code, size = 20 }: { code: string; size?: number }) {
  const c = code.toLowerCase();
  if (c === "eur") return <Flag code="eu" size={size} />;
  const country = c.slice(0, 2);
  if (c.length !== 3 || c.startsWith("x") || !COUNTRIES.has(country.toUpperCase())) {
    return <Placeholder size={size} />;
  }
  return <Flag code={country} size={size} />;
}

export type TokenSymbol =
  | "usdc"
  | "usdt"
  | "pyusd"
  | "sol"
  | "myrc"
  | "jup"
  | "pump"
  | "bonk"
  | "wif"
  | "zec";
const TOKEN_FILE: Record<TokenSymbol, string> = {
  usdc: "usdc",
  usdt: "usdt",
  pyusd: "pyusd",
  sol: "solana",
  myrc: "myrc",
  // Swap tokens: JUP and ZEC from web3icons; PUMP, BONK and WIF from CoinGecko's coin images
  // (web3icons has none). public/tokens/ATTRIBUTION.txt.
  jup: "jup",
  pump: "pump",
  bonk: "bonk",
  wif: "wif",
  zec: "zec",
};

/** Stablecoin / chain logo (web3icons, MIT). */
/** The token's logo file, e.g. for the middle of a QR code. */
export const tokenIconSrc = (symbol: TokenSymbol) => `/tokens/${TOKEN_FILE[symbol]}.svg`;

export function TokenIcon({ symbol, size = 20 }: { symbol: TokenSymbol; size?: number }) {
  return (
    <img
      src={tokenIconSrc(symbol)}
      alt=""
      width={size}
      height={size}
      decoding="async"
      className="shrink-0 rounded-full"
    />
  );
}

function Placeholder({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500"
    >
      <CoinIcon size={Math.round(size * 0.7)} />
    </span>
  );
}
