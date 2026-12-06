// CoinGecko adapter — docs/PLAN.md §9. Provider I/O only: no business rules, no caching.
// Docs (checked 2026-12-06): https://docs.coingecko.com/demo/reference/simple-price
//   demo  → https://api.coingecko.com/api/v3      header x-cg-demo-api-key  (100 calls/min)
//   pro   → https://pro-api.coingecko.com/api/v3  header x-cg-pro-api-key
//   no key → keyless (api.coingecko.com, IP rate-limited) — dev convenience only.
import { decimalFromApiNumber, toDecimalString } from "@shared/money/decimal";
import { z } from "zod";

export type CoinGeckoTier = "demo" | "pro";
export type CoinGeckoConfig = { apiKey: string; tier: CoinGeckoTier };
type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8_000;

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    /** HTTP status from CoinGecko, or 0 for network/timeout/parse failures. */
    public readonly status: number,
    /** CoinGecko error_code (e.g. 10002 missing key, 10010/10011 wrong key type), when present. */
    public readonly errorCode?: number,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

export function coinGeckoConfigFromEnv(env: Pick<Env, "COINGECKO_API_KEY" | "COINGECKO_API_TIER">) {
  // Typed as a literal by cf-typegen; widen so "pro" is accepted when wrangler.jsonc changes.
  const tier: CoinGeckoTier = (env.COINGECKO_API_TIER as string) === "pro" ? "pro" : "demo";
  return { apiKey: (env.COINGECKO_API_KEY ?? "").trim(), tier } satisfies CoinGeckoConfig;
}

const supportedVsCurrenciesSchema = z.array(z.string());
const simplePriceSchema = z.record(z.string(), z.record(z.string(), z.number().nullable()));
const errorBodySchema = z
  .object({
    status: z.object({ error_code: z.number().optional(), error_message: z.string().optional() }),
  })
  .partial()
  .loose();

export type SimplePriceEntry = {
  /** vs_currency code → price as a plain decimal string. Missing/null prices are omitted. */
  prices: Record<string, string>;
  /** Unix seconds, or null if CoinGecko didn't return it. */
  lastUpdatedAt: number | null;
};

export function createCoinGeckoClient(config: CoinGeckoConfig, fetchFn: FetchFn = fetch) {
  const baseUrl =
    config.apiKey && config.tier === "pro"
      ? "https://pro-api.coingecko.com/api/v3"
      : "https://api.coingecko.com/api/v3";
  // CoinGecko rejects requests without a descriptive User-Agent (403), and Workers fetch sends none.
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "gecko-payments/0.1 (Cloudflare Worker)",
  };
  if (config.apiKey) {
    headers[config.tier === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = config.apiKey;
  }

  async function get(path: string, params?: Record<string, string>): Promise<unknown> {
    const url = `${baseUrl}${path}${params ? `?${new URLSearchParams(params)}` : ""}`;
    let res: Response;
    try {
      res = await fetchFn(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new CoinGeckoError(`CoinGecko request failed: ${(err as Error).message}`, 0);
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const parsed = errorBodySchema.safeParse(body);
      const status = parsed.success ? parsed.data.status : undefined;
      throw new CoinGeckoError(
        `CoinGecko ${res.status}${status?.error_message ? `: ${status.error_message}` : ""}`,
        res.status,
        status?.error_code,
      );
    }
    return body;
  }

  return {
    /** Raw /simple/supported_vs_currencies — includes crypto, metals and non-fiat units. */
    async supportedVsCurrencies(): Promise<string[]> {
      const parsed = supportedVsCurrenciesSchema.safeParse(
        await get("/simple/supported_vs_currencies"),
      );
      if (!parsed.success) throw new CoinGeckoError("Unexpected supported_vs_currencies shape", 0);
      return parsed.data.map((c) => c.toLowerCase());
    },

    /** /simple/price with full precision and last_updated_at. Keyed by coin id. */
    async simplePrice(
      ids: string[],
      vsCurrencies: string[],
    ): Promise<Record<string, SimplePriceEntry>> {
      const raw = await get("/simple/price", {
        ids: ids.join(","),
        vs_currencies: vsCurrencies.join(","),
        include_last_updated_at: "true",
        precision: "full",
      });
      const parsed = simplePriceSchema.safeParse(raw);
      if (!parsed.success) throw new CoinGeckoError("Unexpected simple/price shape", 0);

      const out: Record<string, SimplePriceEntry> = {};
      for (const [coinId, fields] of Object.entries(parsed.data)) {
        const prices: Record<string, string> = {};
        let lastUpdatedAt: number | null = null;
        for (const [key, value] of Object.entries(fields)) {
          if (value === null) continue;
          if (key === "last_updated_at") lastUpdatedAt = value;
          else prices[key] = toDecimalString(decimalFromApiNumber(value));
        }
        out[coinId] = { prices, lastUpdatedAt };
      }
      return out;
    },
  };
}

export type CoinGeckoClient = ReturnType<typeof createCoinGeckoClient>;
