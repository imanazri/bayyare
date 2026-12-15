// Which assets this deployment accepts, and their mints, from wrangler vars. An SPL token without a
// configured mint isn't offered (MYRC_MINT empty = no MYRC).
import { PayAsset } from "@shared/domain";
import { PAY_TOKENS } from "@shared/tokens";
import { AppError } from "../middleware/errors";

export type PayConfig = {
  network: string;
  /** Mint per enabled SPL asset. SOL has none. */
  mints: Partial<Record<PayAsset, string>>;
  /** In registry order. */
  enabled: PayAsset[];
  requestTtlSeconds: number;
};

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function payConfigFromEnv(env: Env): PayConfig {
  const vars = env as unknown as Record<string, string | undefined>;
  const mints: Partial<Record<PayAsset, string>> = {};
  const enabled: PayAsset[] = [];
  for (const asset of PayAsset) {
    const token = PAY_TOKENS[asset];
    if (token.kind === "native") {
      enabled.push(asset);
      continue;
    }
    const mint = token.mintVar ? (vars[token.mintVar] ?? "").trim() : "";
    if (!MINT_RE.test(mint)) continue;
    mints[asset] = mint;
    enabled.push(asset);
  }
  return {
    network: env.SOLANA_NETWORK,
    mints,
    enabled,
    requestTtlSeconds: Number(env.PAY_REQUEST_TTL_SECONDS) || 120,
  };
}

/** The mint for an SPL asset (null for SOL). Throws when the asset isn't offered here. */
export function mintFor(config: PayConfig, asset: PayAsset): string | null {
  if (!config.enabled.includes(asset)) {
    throw new AppError(400, "asset_unavailable", `${PAY_TOKENS[asset].symbol} isn't accepted here`);
  }
  return PAY_TOKENS[asset].kind === "native" ? null : (config.mints[asset] ?? null);
}
