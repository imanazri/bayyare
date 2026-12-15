// Jupiter Swap API V2 adapter (Mainnet only; Jupiter isn't deployed on Devnet). Provider I/O only.
// Docs (checked 2026-12-15): https://developers.jup.ag/docs/api-reference/swap/build.md
//   GET https://api.jup.ag/swap/v2/build?inputMint&outputMint&amount&taker&slippageBps&maxBytes…
//   ExactIn only. Returns the swap as instructions (base64 data) plus lookup tables, so we can add
//   our own instructions (the exact USDC transfer to the merchant) and hand the customer's wallet
//   one transaction to sign. Header x-api-key (optional; keyless is 0.5 RPS).
import { z } from "zod";

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const BASE_URL = "https://api.jup.ag/swap/v2";
const TIMEOUT_MS = 8_000;

export class JupiterError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 for network/timeout/parse failures. */
    public readonly status: number,
  ) {
    super(message);
    this.name = "JupiterError";
  }
}

const instructionSchema = z.object({
  programId: z.string(),
  accounts: z.array(
    z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() }),
  ),
  data: z.string(),
});
export type JupiterInstruction = z.infer<typeof instructionSchema>;

const buildSchema = z
  .object({
    inAmount: z.string().regex(/^\d+$/),
    outAmount: z.string().regex(/^\d+$/),
    otherAmountThreshold: z.string().regex(/^\d+$/),
    priceImpactPct: z.string().nullish(),
    computeBudgetInstructions: z.array(instructionSchema).default([]),
    setupInstructions: z.array(instructionSchema).default([]),
    swapInstruction: instructionSchema,
    cleanupInstruction: instructionSchema.nullish(),
    otherInstructions: z.array(instructionSchema).default([]),
    addressesByLookupTableAddress: z.record(z.string(), z.array(z.string())).nullish(),
  })
  .loose();

export type JupiterBuild = {
  inAmount: bigint;
  outAmount: bigint;
  /** Minimum output after slippage. */
  otherAmountThreshold: bigint;
  /** Decimal ratio string ("0.001" = 0.1 %), or null. */
  priceImpactPct: string | null;
  computeBudgetInstructions: JupiterInstruction[];
  setupInstructions: JupiterInstruction[];
  swapInstruction: JupiterInstruction;
  cleanupInstruction: JupiterInstruction | null;
  otherInstructions: JupiterInstruction[];
  lookupTables: Record<string, string[]>;
};

export function createJupiterClient(apiKey: string, fetchFn: FetchFn = fetch) {
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": "merchant-pos/0.1 (Cloudflare Worker)",
  };
  if (apiKey) headers["x-api-key"] = apiKey;

  return {
    async build(input: {
      inputMint: string;
      outputMint: string;
      amount: bigint;
      taker: string;
      slippageBps: number;
      /** Byte budget for the bare swap, leaving room for our instructions. */
      maxBytes: number;
      maxAccounts: number;
    }): Promise<JupiterBuild> {
      const params = new URLSearchParams({
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        amount: input.amount.toString(),
        taker: input.taker,
        slippageBps: String(input.slippageBps),
        maxBytes: String(input.maxBytes),
        maxAccounts: String(input.maxAccounts),
        computeUnitPricePercentile: "medium",
        wrapAndUnwrapSol: "false",
      });
      let res: Response;
      try {
        res = await fetchFn(`${BASE_URL}/build?${params}`, {
          headers,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        throw new JupiterError(`Jupiter request failed: ${(err as Error).message}`, 0);
      }
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = z.object({ error: z.string() }).safeParse(body);
        throw new JupiterError(
          `Jupiter ${res.status}${msg.success ? `: ${msg.data.error}` : ""}`,
          res.status,
        );
      }
      const parsed = buildSchema.safeParse(body);
      if (!parsed.success) throw new JupiterError("Unexpected Jupiter build shape", 0);
      const b = parsed.data;
      return {
        inAmount: BigInt(b.inAmount),
        outAmount: BigInt(b.outAmount),
        otherAmountThreshold: BigInt(b.otherAmountThreshold),
        priceImpactPct: b.priceImpactPct ?? null,
        computeBudgetInstructions: b.computeBudgetInstructions,
        setupInstructions: b.setupInstructions,
        swapInstruction: b.swapInstruction,
        cleanupInstruction: b.cleanupInstruction ?? null,
        otherInstructions: b.otherInstructions,
        lookupTables: b.addressesByLookupTableAddress ?? {},
      };
    },
  };
}

export type JupiterClient = ReturnType<typeof createJupiterClient>;
