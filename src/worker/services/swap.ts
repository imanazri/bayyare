// Paying with a swap token (docs/decisions.md, 2026-12-15 "Pay with Solana tokens"). The merchant
// always receives an EXACT USDC amount (the request's normal USDC quote). The customer's own
// wallet signs one transaction we build when it scans the QR (a Solana Pay transaction request):
//   1. compute budget            2. create the customer's and the merchant's USDC accounts (idempotent)
//   3. swap ExactIn: X of the token → the customer's own USDC account, at least N out
//   4. transferChecked exactly N USDC → the merchant, carrying the request's reference
// If the swap returns less than N the transfer fails and nothing happens; any surplus USDC stays
// with the customer. We hold no keys and no funds and sign nothing.
//
// Every quote is guarded by live CoinGecko on-chain data for the REAL Mainnet token (also on
// Devnet): a fresh price, enough pool reserves, and a route price close to the market price.

import { baseUnitsToDecimalString } from "@shared/money/asset";
import { Decimal, parseDecimal } from "@shared/money/decimal";
import {
  deviationBps,
  impliedTokenUsd,
  tokenBaseUnitsToDecimalString,
  tokenInForUsdc,
  whirlpoolPrice,
  whirlpoolSwapOut,
} from "@shared/money/swap";
import {
  MAINNET_USDC_MINT,
  SwapToken as SWAP_TOKEN_LIST,
  SWAP_TOKENS,
  type SwapToken,
} from "@shared/swap-tokens";
import {
  AccountRole,
  type Address,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  type Instruction,
  isAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import {
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import type { OnchainTokenPrice } from "../adapters/coingecko/client";
import type { JupiterClient, JupiterInstruction } from "../adapters/jupiter";
import type { PayRequestRecord, PayWithRecord } from "../adapters/nhost/sales";
import {
  fetchWhirlpool,
  swapExactInInstruction,
  tokenAccountBalance,
} from "../adapters/solana/orca";
import type { SolanaRpc } from "../adapters/solana/rpc";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { AppError } from "../middleware/errors";
import type { MarketDeps } from "./market";
import { orderLine } from "./sale-number";
import type { SwapConfig } from "./swap-config";

export type SwapQuoteDeps = { market: MarketDeps; swap: SwapConfig };
export type SwapDeps = SwapQuoteDeps & {
  rpc: SolanaRpc;
  jupiter: JupiterClient;
  now: () => number;
};

const PRICE_CACHE_MS = 30 * 1000; // CoinGecko caches on-chain prices for 60 s on Demo
const COMPUTE_BUDGET_PROGRAM = address("ComputeBudget111111111111111111111111111111");
/** Max serialized transaction size. */
const PACKET_BYTES = 1232;
/** Byte budget we leave Jupiter for the bare swap: the rest is our ATAs, transfer and signature. */
const JUPITER_MAX_BYTES = 880;
const JUPITER_MAX_ACCOUNTS = 40;

// ── Market data ──────────────────────────────────────────────────────────────────────────────

let priceMemo: { value: Record<string, OnchainTokenPrice>; expiresAt: number } | null = null;

/** CoinGecko on-chain prices for every curated token and USDC, by Mainnet mint (one call). */
async function onchainPrices(market: MarketDeps): Promise<Record<string, OnchainTokenPrice>> {
  const now = market.now();
  if (priceMemo && priceMemo.expiresAt > now) return priceMemo.value;
  const mints = [MAINNET_USDC_MINT, ...SWAP_TOKEN_LIST.map((t) => SWAP_TOKENS[t].mainnetMint)];
  try {
    const value = await market.coingecko.onchainTokenPrices("solana", mints);
    priceMemo = { value, expiresAt: now + PRICE_CACHE_MS };
    return value;
  } catch (err) {
    console.warn("CoinGecko on-chain price request failed:", (err as Error).message);
    throw new AppError(503, "price_unavailable", "Token prices are temporarily unavailable");
  }
}

/** Test hook: forget memoised prices. */
export function resetSwapPriceMemo() {
  priceMemo = null;
}

const positive = (v: string | null): Decimal | null => {
  if (v === null) return null;
  const d = parseDecimal(v);
  return d.gt(0) ? d : null;
};

export type SwapMarket = { tokenUsd: Decimal; usdcUsd: Decimal; priceAt: string };

/**
 * The live market for paying with `token`: fresh USD prices for it and for USDC, and enough pool
 * reserves. Refuses (never substitutes) when anything is missing, stale or thin.
 */
export async function swapMarket(deps: SwapQuoteDeps, token: SwapToken): Promise<SwapMarket> {
  const info = SWAP_TOKENS[token];
  if (!deps.swap.enabled.includes(token)) {
    throw new AppError(400, "asset_unavailable", `${info.symbol} isn't accepted here`);
  }
  const prices = await onchainPrices(deps.market);
  const t = prices[info.mainnetMint];
  const tokenUsd = positive(t?.priceUsd ?? null);
  const usdcUsd = positive(prices[MAINNET_USDC_MINT]?.priceUsd ?? null);
  if (!t || !tokenUsd || !usdcUsd) {
    throw new AppError(503, "price_unavailable", `There's no ${info.symbol} price right now.`);
  }
  const now = deps.market.now();
  const ageSeconds = t.lastTradeAt === null ? Number.POSITIVE_INFINITY : now / 1000 - t.lastTradeAt;
  if (ageSeconds > deps.swap.maxTradeAgeSeconds) {
    throw new AppError(
      503,
      "price_stale",
      `${info.symbol} hasn't traded recently. Try another token.`,
    );
  }
  const reserve = positive(t.reserveUsd);
  if (!reserve || reserve.lt(parseDecimal(deps.swap.minLiquidityUsd))) {
    throw new AppError(
      409,
      "swap_unavailable",
      `Not enough ${info.symbol} liquidity right now. Try another token.`,
    );
  }
  const band = deps.market.pegBands?.USDC ?? deps.market.pegBand;
  if (band && (usdcUsd.lt(band.min) || usdcUsd.gt(band.max))) {
    throw new AppError(409, "stablecoin_depegged", "USDC is off its peg right now.");
  }
  const priceAt =
    t.lastTradeAt === null ? new Date(now) : new Date(Math.min(now, t.lastTradeAt * 1000));
  return { tokenUsd, usdcUsd, priceAt: priceAt.toISOString() };
}

const quoteBufferBps = (swap: SwapConfig) => swap.slippageBps + swap.bufferBps;

/** What the till shows next to the QR: about how much of `token` covers `usdcBaseUnits`. */
export async function payWithEstimate(
  deps: SwapQuoteDeps,
  token: SwapToken,
  usdcBaseUnits: bigint,
): Promise<PayWithRecord> {
  const m = await swapMarket(deps, token);
  const route = deps.swap.tokens[token];
  if (!route) throw new AppError(400, "asset_unavailable", `${token} isn't accepted here`);
  const info = SWAP_TOKENS[token];
  return {
    token,
    mint: route.mint,
    decimals: info.decimals,
    estimateBaseUnits: tokenInForUsdc({
      usdcBaseUnits,
      usdcUsd: m.usdcUsd,
      tokenUsd: m.tokenUsd,
      tokenDecimals: info.decimals,
      bufferBps: quoteBufferBps(deps.swap),
    }),
    priceUsd: m.tokenUsd.toFixed(),
    priceAt: m.priceAt,
  };
}

// ── The customer's transaction ───────────────────────────────────────────────────────────────

type Route = {
  /** Compute-budget instructions other than the unit limit (e.g. Jupiter's priority fee). */
  computeBudget: Instruction[];
  computeUnitLimit: number;
  /** Before the swap (ATA creation). */
  setup: Instruction[];
  swap: Instruction;
  /** After our transfer. */
  cleanup: Instruction[];
  lookupTables: Record<string, string[]>;
  tokenIn: bigint;
};

function fromJupiter(ix: JupiterInstruction): Instruction {
  return {
    programAddress: address(ix.programId),
    accounts: ix.accounts.map((a) => ({
      address: address(a.pubkey),
      role: a.isSigner
        ? a.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : a.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: getBase64Encoder().encode(ix.data),
  };
}

function setComputeUnitLimit(units: number): Instruction {
  const data = new Uint8Array(5);
  data[0] = 2; // SetComputeUnitLimit
  new DataView(data.buffer).setUint32(1, units, true);
  return { programAddress: COMPUTE_BUDGET_PROGRAM, accounts: [], data };
}

const unavailable = (symbol: string, why = "right now") =>
  new AppError(409, "swap_unavailable", `${symbol} can't be swapped ${why}. Try another token.`);

/** Devnet: our own Orca pool of the lookalike token against the Devnet USDC. */
async function orcaRoute(
  deps: SwapDeps,
  token: SwapToken,
  m: SwapMarket,
  customer: ReturnType<typeof createNoopSigner>,
  usdcMint: string,
  amountOut: bigint,
): Promise<Route> {
  const info = SWAP_TOKENS[token];
  const route = deps.swap.tokens[token];
  if (!route?.pool) throw unavailable(info.symbol);
  const state = await fetchWhirlpool(deps.rpc, route.pool);
  const mints = [state?.tokenMintA, state?.tokenMintB];
  if (!state || !mints.includes(address(route.mint)) || !mints.includes(address(usdcMint))) {
    console.warn(`swap: Devnet pool for ${token} is missing or holds other mints`);
    throw unavailable(info.symbol);
  }
  const tokenIsA = state.tokenMintA === route.mint;
  const usdcVault = tokenIsA ? state.tokenVaultB : state.tokenVaultA;
  if ((await tokenAccountBalance(deps.rpc, usdcVault)) < amountOut || state.liquidity === 0n) {
    throw new AppError(
      409,
      "swap_unavailable",
      `Not enough ${info.symbol} liquidity for this amount. Try another token or a smaller sale.`,
    );
  }
  // The pool's spot price must match the live market (our Devnet pools are seeded from CoinGecko
  // and drift as they trade: `bun run devnet:swap sync` re-centres them).
  const spot = tokenIsA
    ? whirlpoolPrice(state.sqrtPrice, info.decimals, 6)
    : parseDecimal("1").div(whirlpoolPrice(state.sqrtPrice, 6, info.decimals));
  if (deviationBps(spot.mul(m.usdcUsd), m.tokenUsd) > deps.swap.maxDeviationBps) {
    throw unavailable(info.symbol, "at a fair price right now (the Devnet pool needs a re-sync)");
  }
  const tokenIn = tokenInForUsdc({
    usdcBaseUnits: amountOut,
    usdcUsd: m.usdcUsd,
    tokenUsd: m.tokenUsd,
    tokenDecimals: info.decimals,
    bufferBps: quoteBufferBps(deps.swap),
  });
  // Enough depth: the pool must turn `tokenIn` into at least the amount at its current liquidity
  // (after its fee). Otherwise the swap would move the price too far and the payment would fail.
  const out = whirlpoolSwapOut({
    liquidity: state.liquidity,
    sqrtPrice: state.sqrtPrice,
    amountIn: tokenIn,
    aToB: tokenIsA,
    feeRate: state.feeRate,
  });
  if (out < amountOut) {
    throw new AppError(
      409,
      "swap_unavailable",
      `Not enough ${info.symbol} liquidity for this amount. Try another token or a smaller sale.`,
    );
  }
  const swap = await swapExactInInstruction({
    pool: route.pool,
    state,
    authority: customer,
    inputMint: route.mint,
    amountIn: tokenIn,
    minOut: amountOut,
  });
  return {
    computeBudget: [],
    computeUnitLimit: 300_000,
    setup: [],
    swap,
    cleanup: [],
    lookupTables: {},
    tokenIn,
  };
}

/** Mainnet: Jupiter Swap V2 /build (ExactIn), sized so its minimum output covers the amount. */
async function jupiterRoute(
  deps: SwapDeps,
  token: SwapToken,
  m: SwapMarket,
  account: string,
  usdcMint: string,
  amountOut: bigint,
): Promise<Route> {
  const info = SWAP_TOKENS[token];
  let tokenIn = tokenInForUsdc({
    usdcBaseUnits: amountOut,
    usdcUsd: m.usdcUsd,
    tokenUsd: m.tokenUsd,
    tokenDecimals: info.decimals,
    bufferBps: quoteBufferBps(deps.swap),
  });
  let build: Awaited<ReturnType<JupiterClient["build"]>> | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      build = await deps.jupiter.build({
        inputMint: SWAP_TOKENS[token].mainnetMint,
        outputMint: usdcMint,
        amount: tokenIn,
        taker: account,
        slippageBps: deps.swap.slippageBps,
        maxBytes: JUPITER_MAX_BYTES,
        maxAccounts: JUPITER_MAX_ACCOUNTS,
      });
    } catch (err) {
      console.warn(`swap: Jupiter build failed for ${token}:`, (err as Error).message);
      throw unavailable(info.symbol);
    }
    if (build.otherAmountThreshold >= amountOut) break;
    // Short: scale the input up to cover the gap (plus 0.2 %) and ask once more.
    tokenIn = BigInt(
      parseDecimal(tokenIn.toString())
        .mul(amountOut.toString())
        .div(build.otherAmountThreshold > 0n ? build.otherAmountThreshold.toString() : "1")
        .mul("1.002")
        .toDecimalPlaces(0, Decimal.ROUND_CEIL)
        .toFixed(0),
    );
    build = null;
  }
  if (!build) throw unavailable(info.symbol, "for this amount");
  const impact = build.priceImpactPct ? parseDecimal(build.priceImpactPct).abs().mul(10_000) : null;
  if (impact?.gt(deps.swap.maxPriceImpactBps)) {
    throw unavailable(info.symbol, "without moving its price too much");
  }
  const implied = impliedTokenUsd({
    tokenIn: build.inAmount,
    tokenDecimals: info.decimals,
    usdcOut: build.outAmount,
    usdcUsd: m.usdcUsd,
  });
  if (deviationBps(implied, m.tokenUsd) > deps.swap.maxDeviationBps) {
    throw unavailable(info.symbol, "at a fair price right now");
  }
  return {
    computeBudget: build.computeBudgetInstructions.map(fromJupiter),
    computeUnitLimit: 600_000,
    setup: build.setupInstructions.map(fromJupiter),
    swap: fromJupiter(build.swapInstruction),
    cleanup: [
      ...(build.cleanupInstruction ? [fromJupiter(build.cleanupInstruction)] : []),
      ...build.otherInstructions.map(fromJupiter),
    ],
    lookupTables: build.lookupTables,
    tokenIn: build.inAmount,
  };
}

export type PayTransaction = { transaction: string; message: string };

/**
 * The unsigned transaction a customer's wallet signs to pay `req` with its swap token (Solana Pay
 * transaction request, POST). Fresh prices and a fresh route every time; nothing is stored.
 */
export async function buildPayTransaction(
  deps: SwapDeps,
  req: PayRequestRecord,
  account: string,
): Promise<PayTransaction> {
  const pay = req.payWith;
  if (!pay || req.asset !== "USDC" || !req.mint) {
    throw new AppError(404, "not_found", "Payment request not found");
  }
  if (!isAddress(account))
    throw new AppError(400, "invalid_request", "That isn't a Solana account");
  if (account === req.recipientWallet) {
    throw new AppError(400, "invalid_request", "Pay from a different wallet than the shop's");
  }
  const token = pay.token;
  const info = SWAP_TOKENS[token];
  const route = deps.swap.tokens[token];
  if (!route || route.mint !== pay.mint) throw unavailable(info.symbol);
  const m = await swapMarket(deps, token);

  const customer = createNoopSigner(address(account));
  const usdcMint = address(req.mint);
  const amountOut = req.amountBaseUnits;
  const r =
    deps.swap.route === "jupiter"
      ? await jupiterRoute(deps, token, m, account, req.mint, amountOut)
      : deps.swap.route === "orca"
        ? await orcaRoute(deps, token, m, customer, req.mint, amountOut)
        : null;
  if (!r) throw unavailable(info.symbol);

  const [customerUsdc, merchantUsdc] = await Promise.all([
    associatedTokenAddress(account, req.mint),
    associatedTokenAddress(req.recipientWallet, req.mint),
  ]);
  const transfer = getTransferCheckedInstruction({
    source: customerUsdc,
    mint: usdcMint,
    destination: merchantUsdc,
    authority: customer,
    amount: amountOut,
    decimals: 6,
  });
  // The Solana Pay reference: a read-only, non-signer key on the payment instruction, so
  // getSignaturesForAddress(reference) finds the transaction. Never in a lookup table.
  const reference = address(req.reference);
  const payMerchant: Instruction = {
    ...transfer,
    accounts: [...transfer.accounts, { address: reference, role: AccountRole.READONLY }],
  };
  const createAta = (owner: Address, ata: Address) =>
    getCreateAssociatedTokenIdempotentInstruction({
      payer: customer,
      ata,
      owner,
      mint: usdcMint,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });

  const instructions: Instruction[] = [
    setComputeUnitLimit(r.computeUnitLimit),
    ...r.computeBudget,
    createAta(address(account), customerUsdc),
    createAta(address(req.recipientWallet), merchantUsdc),
    ...r.setup,
    r.swap,
    payMerchant,
    ...r.cleanup,
  ];

  const { value: blockhash } = await deps.rpc
    .getLatestBlockhash({ commitment: "confirmed" })
    .send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayer(address(account), tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
  );
  const tables = Object.fromEntries(
    Object.entries(r.lookupTables).map(([k, v]) => [address(k), v.map((a) => address(a))]),
  );
  const compiled = compileTransaction(
    Object.keys(tables).length > 0
      ? compressTransactionMessageUsingAddressLookupTables(message, tables)
      : message,
  );
  const transaction = getBase64EncodedWireTransaction(compiled);
  if (Math.floor((transaction.length * 3) / 4) > PACKET_BYTES) {
    console.warn(`swap: ${token} transaction too large`);
    throw unavailable(info.symbol, "in one transaction right now");
  }

  const tokenAmount = tokenBaseUnitsToDecimalString(r.tokenIn, info.decimals);
  const usdc = baseUnitsToDecimalString(amountOut, "USDC");
  const shop = req.sale.businessName?.trim() || "Shop";
  return {
    transaction,
    message: `${orderLine(req.sale)} · pay ${trimZeros(tokenAmount)} ${info.symbol} → ${trimZeros(usdc)} USDC to ${shop}`,
  };
}

const trimZeros = (v: string) => (v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v);

/** Indicative token estimate at full scale, for DTOs. */
export const estimateString = (p: PayWithRecord) =>
  tokenBaseUnitsToDecimalString(p.estimateBaseUnits, p.decimals);
