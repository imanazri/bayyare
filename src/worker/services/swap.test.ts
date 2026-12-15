import { env } from "cloudflare:workers";
import { MAINNET_USDC_MINT, SWAP_TOKENS } from "@shared/swap-tokens";
import { getBase64Decoder } from "@solana/kit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { JupiterBuild, JupiterClient, JupiterInstruction } from "../adapters/jupiter";
import type { PayRequestRecord } from "../adapters/nhost/sales";
import { createRpc } from "../adapters/solana/rpc";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { createHarness } from "../test/harness";
import { fakeWallet, MERCHANT_WALLET, REFERENCE } from "../test/rows";
import { CUSTOMER, decodePayTransaction, swapRpc, TOKEN_PROGRAM, u64At } from "../test/swap-fakes";
import { marketDepsFromEnv } from "./market";
import { buildPayTransaction, payWithEstimate, resetSwapPriceMemo, type SwapDeps } from "./swap";
import type { SwapConfig } from "./swap-config";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
  h.rpc(swapRpc());
});
afterEach(() => h.restore());

const JUP = SWAP_TOKENS.JUP.mainnetMint;
const JUPITER_PROGRAM = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const ROUTE_ACCOUNT = fakeWallet(31);
const TABLE = fakeWallet(32);
const N = 2_045_455n;

const mainnet: SwapConfig = {
  route: "jupiter",
  tokens: Object.fromEntries(
    Object.values(SWAP_TOKENS).map((t) => [
      t.symbol,
      { mint: t.mainnetMint, pool: null, tokenProgram: t.tokenProgram },
    ]),
  ),
  enabled: ["JUP", "PUMP", "BONK", "WIF", "ZEC"],
  slippageBps: 100,
  bufferBps: 50,
  minLiquidityUsd: "250000",
  maxPriceImpactBps: 100,
  maxDeviationBps: 300,
  maxTradeAgeSeconds: 900,
  publicAppUrl: null,
  jupiterApiKey: "",
};

const ix = (data: number[], accounts: JupiterInstruction["accounts"] = []) => ({
  programId: JUPITER_PROGRAM,
  accounts,
  data: getBase64Decoder().decode(new Uint8Array(data)),
});

/** A Jupiter build that swaps `inAmount` JUP for `outAmount` USDC (min out `min`). */
function build(inAmount: bigint, outAmount: bigint, min: bigint, impact = "0.0004"): JupiterBuild {
  return {
    inAmount,
    outAmount,
    otherAmountThreshold: min,
    priceImpactPct: impact,
    computeBudgetInstructions: [
      {
        programId: "ComputeBudget111111111111111111111111111111",
        accounts: [],
        data: getBase64Decoder().decode(new Uint8Array([3, 1, 0, 0, 0, 0, 0, 0, 0])),
      },
    ],
    setupInstructions: [],
    swapInstruction: ix(
      [9, 9, 9],
      [
        { pubkey: CUSTOMER, isSigner: true, isWritable: false },
        { pubkey: ROUTE_ACCOUNT, isSigner: false, isWritable: true },
      ],
    ),
    cleanupInstruction: null,
    otherInstructions: [],
    lookupTables: { [TABLE]: [ROUTE_ACCOUNT] },
  };
}

function fakeJupiter(replies: JupiterBuild[]) {
  const calls: Parameters<JupiterClient["build"]>[0][] = [];
  const jupiter: JupiterClient = {
    async build(input) {
      calls.push(input);
      const next = replies.shift();
      if (!next) throw new Error("no more builds");
      return next;
    },
  };
  return { jupiter, calls };
}

const deps = (jupiter: JupiterClient): SwapDeps => ({
  market: marketDepsFromEnv(env),
  swap: mainnet,
  rpc: createRpc("https://solana.test"),
  jupiter,
  now: Date.now,
});

const request = (): PayRequestRecord => ({
  id: "d0000000-0000-4000-8000-000000000001",
  saleId: "c0000000-0000-4000-8000-000000000001",
  asset: "USDC",
  mint: MAINNET_USDC_MINT,
  decimals: 6,
  amountBaseUnits: N,
  reference: REFERENCE,
  recipientWallet: MERCHANT_WALLET,
  network: "mainnet-beta",
  price: "4.4",
  priceAt: new Date().toISOString(),
  atPar: false,
  status: "active",
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  createdAt: new Date().toISOString(),
  payWith: {
    token: "JUP",
    mint: JUP,
    decimals: 6,
    estimateBaseUnits: 4_152_689n,
    priceUsd: "0.5",
    priceAt: new Date().toISOString(),
  },
  sale: {
    seq: 42,
    status: "awaiting_payment",
    currency: "myr",
    total: "9.00",
    businessName: "Kedai Kopi",
  },
});

describe("payWithEstimate", () => {
  it("prices the real token live and rounds up, with slippage and buffer", async () => {
    const est = await payWithEstimate(deps(fakeJupiter([]).jupiter), "JUP", N);
    // 2.045455 × 1.0001 / 0.5 × 1.015 = 4.152688877… → 4.152689
    expect(est).toMatchObject({
      token: "JUP",
      mint: JUP,
      decimals: 6,
      estimateBaseUnits: 4_152_689n,
      priceUsd: "0.5",
    });
  });

  it("refuses a token this deployment doesn't accept", async () => {
    const d = { ...deps(fakeJupiter([]).jupiter), swap: { ...mainnet, enabled: [] } };
    await expect(payWithEstimate(d, "JUP", N)).rejects.toMatchObject({
      code: "asset_unavailable",
    });
  });

  it("accepts a last trade 10 minutes old (CoinGecko's last-trade time lags), not 16", async () => {
    const jup = h.market.onchain?.[JUP];
    if (!jup) throw new Error("fixture");
    jup.lastTradeAgo = 600;
    await expect(payWithEstimate(deps(fakeJupiter([]).jupiter), "JUP", N)).resolves.toMatchObject({
      estimateBaseUnits: 4_152_689n,
    });
    resetSwapPriceMemo();
    jup.lastTradeAgo = 960;
    await expect(payWithEstimate(deps(fakeJupiter([]).jupiter), "JUP", N)).rejects.toMatchObject({
      code: "price_stale",
    });
  });

  it("refuses USDC off its peg", async () => {
    const usdc = h.market.onchain?.[MAINNET_USDC_MINT];
    if (usdc) usdc.price = "0.97";
    await expect(payWithEstimate(deps(fakeJupiter([]).jupiter), "JUP", N)).rejects.toMatchObject({
      code: "stablecoin_depegged",
    });
  });
});

describe("buildPayTransaction via Jupiter (Mainnet)", () => {
  it("adds the exact USDC payment, carrying the reference, after Jupiter's swap", async () => {
    const { jupiter, calls } = fakeJupiter([build(4_152_689n, 2_090_000n, 2_069_100n)]);
    const out = await buildPayTransaction(deps(jupiter), request(), CUSTOMER);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      inputMint: JUP,
      outputMint: MAINNET_USDC_MINT,
      amount: 4_152_689n,
      taker: CUSTOMER,
      slippageBps: 100,
    });
    expect(out.message).toBe(
      "Order S-0042 · 9.00 MYR · pay 4.152689 JUP → 2.045455 USDC to Kedai Kopi",
    );

    const tx = decodePayTransaction(out.transaction);
    expect(tx.signers).toEqual([CUSTOMER]);
    expect(tx.lookups).toHaveLength(1); // Jupiter's table, for its own accounts only
    expect(tx.staticAccounts).toContain(REFERENCE);
    expect(tx.isReadonlyStatic(REFERENCE)).toBe(true);
    const swapAt = tx.instructions.findIndex((i) => i.program === JUPITER_PROGRAM);
    const payAt = tx.instructions.findIndex((i) => i.program === TOKEN_PROGRAM && i.data[0] === 12);
    expect(swapAt).toBeGreaterThan(-1);
    expect(payAt).toBeGreaterThan(swapAt);
    const pay = tx.instructions[payAt];
    expect(u64At(pay?.data ?? new Uint8Array(), 1)).toBe(N);
    expect(pay?.accounts[2]).toBe(await associatedTokenAddress(MERCHANT_WALLET, MAINNET_USDC_MINT));
    expect(pay?.accounts.at(-1)).toBe(REFERENCE);
  });

  it("asks once more with a bigger input when the minimum out is short of N", async () => {
    const { jupiter, calls } = fakeJupiter([
      build(4_152_689n, 2_030_000n, 2_000_000n),
      build(4_255_000n, 2_090_000n, 2_069_100n),
    ]);
    const out = await buildPayTransaction(deps(jupiter), request(), CUSTOMER);
    expect(calls).toHaveLength(2);
    // 4152689 × 2045455 / 2000000 × 1.002 = 4255563.37… → 4255564
    expect(calls[1]?.amount).toBe(4_255_564n);
    expect(out.message).toMatch(/ · pay 4\.255 JUP/);
  });

  it("gives up when the second build is still short", async () => {
    const { jupiter } = fakeJupiter([
      build(4_152_689n, 2_030_000n, 2_000_000n),
      build(4_255_372n, 2_030_000n, 2_000_000n),
    ]);
    await expect(buildPayTransaction(deps(jupiter), request(), CUSTOMER)).rejects.toMatchObject({
      code: "swap_unavailable",
    });
  });

  it("refuses too much price impact and a route far from the market price", async () => {
    const impact = fakeJupiter([build(4_152_689n, 2_090_000n, 2_069_100n, "0.02")]);
    await expect(
      buildPayTransaction(deps(impact.jupiter), request(), CUSTOMER),
    ).rejects.toMatchObject({ code: "swap_unavailable" });
    // 4.152689 JUP → 2.3 USDC implies $0.554 per JUP, 10.8 % over CoinGecko's $0.50
    const off = fakeJupiter([build(4_152_689n, 2_300_000n, 2_277_000n)]);
    await expect(buildPayTransaction(deps(off.jupiter), request(), CUSTOMER)).rejects.toMatchObject(
      { code: "swap_unavailable" },
    );
  });

  it("refuses a request that isn't a swap, without asking Jupiter", async () => {
    const { jupiter, calls } = fakeJupiter([]);
    await expect(
      buildPayTransaction(deps(jupiter), { ...request(), payWith: null }, CUSTOMER),
    ).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(0);
  });
});
