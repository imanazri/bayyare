// Devnet only. Lookalike swap tokens and Orca Whirlpools, so customers can pay with JUP, PUMP, BONK,
// WIF or ZEC on Devnet (docs/decisions.md, 2026-12-15 "Pay with Solana tokens"). Jupiter isn't on
// Devnet and the real tokens don't exist there, so each token gets a same-decimals lookalike mint
// and an Orca pool against the app's Devnet USDC, priced from the REAL token's live CoinGecko
// price. Run locally, never in the Worker:
//
//   bun run devnet:swap create [usdcPerPool=10] [SYMBOL…]  new mints + pools (default: all tokens
//                                                           not configured yet); prints the JSON
//   bun run devnet:swap status                             pool price vs CoinGecko, USDC depth
//   bun run devnet:swap sync                               swap each pool back to the live price
//   bun run devnet:swap fund <SYMBOL|all> <usdc>           add USDC depth (a new position)
//   bun run devnet:swap mint <SYMBOL> <wallet> <amount>    give a test customer lookalike tokens
//
// Env (.dev.vars): DEVNET_TOKEN_AUTHORITY_SECRET (mint authority + fee payer; Devnet SOL from
// https://faucet.solana.com and Devnet USDC from https://faucet.circle.com), COINGECKO_API_KEY,
// DEVNET_SWAP_TOKENS (after `create`). COINGECKO_API_TIER and USDC_MINT default to wrangler.jsonc's.
// After `create`, put the printed JSON in DEVNET_SWAP_TOKENS (wrangler.jsonc vars and .dev.vars).
import {
  getFeeTierAddress,
  getIncreaseLiquidityV2Instruction,
  getInitializePoolV2Instruction,
  getInitializeTickArrayInstruction,
  getOpenPositionInstruction,
  getOracleAddress,
  getPositionAddress,
  getSwapV2Instruction,
  getTickArrayAddress,
  getTokenBadgeAddress,
  getWhirlpoolAddress,
  getWhirlpoolDecoder,
  type Whirlpool,
  WhirlpoolDeployment,
} from "@orca-so/whirlpools-client";
import {
  type Address,
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase58Encoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  type Instruction,
  type KeyPairSigner,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getInitializeMint2Instruction,
  getMintSize,
  getMintToInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { Decimal, parseDecimal } from "../src/shared/money/decimal";
import {
  alignTick,
  amountsForLiquidity,
  deviationBps,
  liquidityForAmountA,
  liquidityForAmountB,
  sqrtPriceAtTick,
  tickAtSqrtPrice,
  tokenBaseUnitsToDecimalString,
  whirlpoolPrice,
  whirlpoolSqrtPrice,
} from "../src/shared/money/swap";
import { MAINNET_USDC_MINT, SWAP_TOKENS, SwapToken } from "../src/shared/swap-tokens";
import {
  coinGeckoConfigFromEnv,
  createCoinGeckoClient,
} from "../src/worker/adapters/coingecko/client";

const RPC_URL = "https://api.devnet.solana.com";
const DEPLOYMENT = WhirlpoolDeployment.devnet;
/** Orca's 0.3 % fee tier (tick spacing 64), which exists on Devnet. */
const TICK_SPACING = 64;
const TICK_ARRAY_TICKS = TICK_SPACING * 88;
/**
 * Each position is concentrated on the USDC side: from just across the price to 3 % into the
 * direction customers' sales push it (the Worker refuses pools more than 3 % off CoinGecko).
 */
const RANGE_TICKS = 300; // ≈ 3 %
/** Lookalike tokens minted to the authority per pool, in USD at the live price (free test tokens). */
const LOOKALIKE_STOCK_USD = "50000";
const USDC_DECIMALS = 6;
/**
 * Rent + fees one new pool costs the authority, rounded up: the mint, the pool and its vaults, up to
 * three tick arrays (≈ 0.07 SOL each, most of it) and the position.
 */
const LAMPORTS_PER_POOL = 250_000_000n;

type PoolEntry = { mint: string; pool: string };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function authority(): Promise<KeyPairSigner> {
  const raw = process.env.DEVNET_TOKEN_AUTHORITY_SECRET?.trim();
  if (!raw) fail("Set DEVNET_TOKEN_AUTHORITY_SECRET in .dev.vars (a Devnet-only keypair).");
  const bytes = raw.startsWith("[")
    ? Uint8Array.from(JSON.parse(raw) as number[])
    : Uint8Array.from(getBase58Encoder().encode(raw));
  if (bytes.length !== 64) fail("DEVNET_TOKEN_AUTHORITY_SECRET must be a 64-byte keypair.");
  return createKeyPairSignerFromBytes(bytes);
}

const rpc = createSolanaRpc(RPC_URL);
const usdcMint = address(
  process.env.USDC_MINT?.trim() || "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
);

async function send(payer: KeyPairSigner, instructions: Instruction[]): Promise<string> {
  const { value: blockhash } = await withRetry(() =>
    rpc.getLatestBlockhash({ commitment: "confirmed" }).send(),
  );
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const tx = await signTransactionMessageWithSigners(message);
  const signature = getSignatureFromTransaction(tx);
  // HTTP only, polling for confirmation: the public Devnet WebSocket often refuses connections.
  // Resending the same signed transaction is safe (the cluster drops duplicates).
  await withRetry(() =>
    rpc
      .sendTransaction(getBase64EncodedWireTransaction(tx), {
        encoding: "base64",
        preflightCommitment: "confirmed",
      })
      .send(),
  );
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const {
      value: [status],
    } = await withRetry(() => rpc.getSignatureStatuses([signature]).send());
    if (status?.err)
      fail(
        `Transaction ${explorer(signature)} failed: ${JSON.stringify(status.err, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`,
      );
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") {
      return signature;
    }
    const height = await withRetry(() => rpc.getBlockHeight({ commitment: "confirmed" }).send());
    if (height > blockhash.lastValidBlockHeight) {
      fail(`Transaction ${explorer(signature)} expired before it landed. Run the command again.`);
    }
  }
}

const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

// ── Config and prices ────────────────────────────────────────────────────────────────────────

function configured(): Partial<Record<SwapToken, PoolEntry>> {
  const raw = process.env.DEVNET_SWAP_TOKENS?.trim() || "{}";
  try {
    return JSON.parse(raw) as Partial<Record<SwapToken, PoolEntry>>;
  } catch {
    fail("DEVNET_SWAP_TOKENS isn't valid JSON.");
  }
}

function symbolArg(s: string): SwapToken {
  const sym = s.toUpperCase();
  if (!(SwapToken as readonly string[]).includes(sym))
    fail(`Unknown token ${s}. Use one of ${SwapToken.join(", ")}.`);
  return sym as SwapToken;
}

/** Live USD prices of the REAL tokens and USDC (CoinGecko on-chain, same as the Worker's guard). */
async function livePrices(): Promise<{ usdc: Decimal; token: Record<SwapToken, Decimal> }> {
  const tier = process.env.COINGECKO_API_TIER?.trim() || "pro"; // wrangler.jsonc's tier
  const client = createCoinGeckoClient(
    coinGeckoConfigFromEnv({
      COINGECKO_API_KEY: process.env.COINGECKO_API_KEY ?? "",
      COINGECKO_API_TIER: tier,
    } as unknown as Env),
  );
  const mints = [MAINNET_USDC_MINT, ...SwapToken.map((t) => SWAP_TOKENS[t].mainnetMint)];
  const prices = await client.onchainTokenPrices("solana", mints);
  const price = (mint: string, label: string) => {
    const p = prices[mint]?.priceUsd;
    if (!p || !parseDecimal(p).gt(0)) fail(`No CoinGecko price for ${label}.`);
    return parseDecimal(p);
  };
  return {
    usdc: price(MAINNET_USDC_MINT, "USDC"),
    token: Object.fromEntries(
      SwapToken.map((t) => [t, price(SWAP_TOKENS[t].mainnetMint, t)]),
    ) as Record<SwapToken, Decimal>,
  };
}

// ── Pool geometry ────────────────────────────────────────────────────────────────────────────

const addressBytes = (a: Address) => getAddressEncoder().encode(a);
/** Orca orders a pool's mints by their bytes (A < B). */
function tokenIsA(mint: Address): boolean {
  const a = addressBytes(mint);
  const b = addressBytes(usdcMint);
  for (let i = 0; i < 32; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  fail("The lookalike mint can't be the USDC mint.");
}

/** sqrt price (Q64.64) of the pool at `tokenUsd` per token and `usdcUsd` per USDC. */
function targetSqrtPrice(token: SwapToken, isA: boolean, tokenUsd: Decimal, usdcUsd: Decimal) {
  const d = SWAP_TOKENS[token].decimals;
  return isA
    ? whirlpoolSqrtPrice(tokenUsd.div(usdcUsd), d, USDC_DECIMALS)
    : whirlpoolSqrtPrice(usdcUsd.div(tokenUsd), USDC_DECIMALS, d);
}

/** USD per token the pool currently implies. */
function poolTokenUsd(token: SwapToken, isA: boolean, sqrtPrice: bigint, usdcUsd: Decimal) {
  const d = SWAP_TOKENS[token].decimals;
  const perUsdc = isA
    ? whirlpoolPrice(sqrtPrice, d, USDC_DECIMALS)
    : new Decimal(1).div(whirlpoolPrice(sqrtPrice, USDC_DECIMALS, d));
  return perUsdc.mul(usdcUsd);
}

const tickArrayStart = (tick: number) => Math.floor(tick / TICK_ARRAY_TICKS) * TICK_ARRAY_TICKS;

async function readPool(pool: Address): Promise<Whirlpool> {
  const res = await withRetry(() =>
    rpc.getAccountInfo(pool, { encoding: "base64", commitment: "confirmed" }).send(),
  );
  if (!res.value) fail(`Pool ${pool} doesn't exist on Devnet.`);
  return getWhirlpoolDecoder().decode(getBase64Encoder().encode(res.value.data[0]));
}

async function exists(a: Address): Promise<boolean> {
  return (
    (await withRetry(() => rpc.getAccountInfo(a, { encoding: "base64" }).send())).value !== null
  );
}

/** Retries a read the public Devnet RPC turned away (it rate-limits bursts with 429s). */
async function withRetry<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (err) {
      if (attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

/** Only a missing account is a zero balance; any other RPC error is retried, then thrown. */
async function tokenBalance(owner: Address, mint: Address): Promise<bigint> {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const account = await withRetry(() =>
    rpc.getAccountInfo(ata, { encoding: "base64", commitment: "confirmed" }).send(),
  );
  if (!account.value) return 0n;
  const res = await withRetry(() =>
    rpc.getTokenAccountBalance(ata, { commitment: "confirmed" }).send(),
  );
  return BigInt(res.value.amount);
}

async function ensureLookalikes(
  payer: KeyPairSigner,
  token: SwapToken,
  mint: Address,
  atLeast: bigint,
) {
  const have = await tokenBalance(payer.address, mint);
  if (have >= atLeast) return;
  const [ata] = await findAssociatedTokenPda({
    owner: payer.address,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  await send(payer, [
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer, owner: payer.address, mint }),
    getMintToInstruction({ mint, token: ata, mintAuthority: payer, amount: atLeast - have }),
  ]);
  console.log(
    `  minted ${tokenBaseUnitsToDecimalString(atLeast - have, SWAP_TOKENS[token].decimals)} test ${token} to the authority`,
  );
}

/** Open a position holding `usdc` base units of USDC around the pool's current price. */
async function addLiquidity(
  payer: KeyPairSigner,
  token: SwapToken,
  entry: PoolEntry,
  usdc: bigint,
) {
  const pool = address(entry.pool);
  const mint = address(entry.mint);
  const state = await readPool(pool);
  const isA = state.tokenMintA === mint;
  const tick = tickAtSqrtPrice(state.sqrtPrice);
  // Customers sell the token for USDC: the price of A falls when A is the token, rises otherwise.
  // Hold USDC on that side, plus one spacing across the price so the current price is in range.
  const lowerTick = isA
    ? alignTick(tick - RANGE_TICKS, TICK_SPACING)
    : alignTick(tick, TICK_SPACING);
  const upperTick = isA
    ? alignTick(tick, TICK_SPACING, true) + TICK_SPACING
    : alignTick(tick + RANGE_TICKS, TICK_SPACING, true);
  const sqrtLower = sqrtPriceAtTick(lowerTick);
  const sqrtUpper = sqrtPriceAtTick(upperTick);
  const raw = isA
    ? liquidityForAmountB(usdc, sqrtLower, state.sqrtPrice)
    : liquidityForAmountA(usdc, state.sqrtPrice, sqrtUpper);
  const liquidity = (raw * 995n) / 1000n; // stay inside the USDC budget after rounding
  const need = amountsForLiquidity(liquidity, sqrtLower, state.sqrtPrice, sqrtUpper);
  const needToken = isA ? need.a : need.b;
  const needUsdc = isA ? need.b : need.a;

  const haveUsdc = await tokenBalance(payer.address, usdcMint);
  if (haveUsdc < needUsdc) {
    fail(
      `The authority has ${tokenBaseUnitsToDecimalString(haveUsdc, 6)} Devnet USDC; ${token} needs ${tokenBaseUnitsToDecimalString(needUsdc, 6)}. Get more at https://faucet.circle.com (Solana Devnet).`,
    );
  }
  await ensureLookalikes(payer, token, mint, needToken + needToken / 50n + 1n);

  // Tick arrays the position touches (classic arrays; swaps beyond them use sparse arrays).
  const starts = [
    ...new Set([tickArrayStart(lowerTick), tickArrayStart(tick), tickArrayStart(upperTick)]),
  ];
  const arrays: Instruction[] = [];
  for (const start of starts) {
    const [tickArray] = await getTickArrayAddress(pool, start, DEPLOYMENT.programId);
    if (!(await exists(tickArray))) {
      arrays.push(
        getInitializeTickArrayInstruction({
          whirlpool: pool,
          funder: payer,
          tickArray,
          startTickIndex: start,
        }),
      );
    }
  }
  if (arrays.length > 0) await send(payer, arrays);

  const positionMint = await generateKeyPairSigner();
  const [position, positionBump] = await getPositionAddress(
    positionMint.address,
    DEPLOYMENT.programId,
  );
  const [positionTokenAccount] = await findAssociatedTokenPda({
    owner: payer.address,
    mint: positionMint.address,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const [ownerA] = await findAssociatedTokenPda({
    owner: payer.address,
    mint: state.tokenMintA,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const [ownerB] = await findAssociatedTokenPda({
    owner: payer.address,
    mint: state.tokenMintB,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const [tickArrayLower] = await getTickArrayAddress(
    pool,
    tickArrayStart(lowerTick),
    DEPLOYMENT.programId,
  );
  const [tickArrayUpper] = await getTickArrayAddress(
    pool,
    tickArrayStart(upperTick),
    DEPLOYMENT.programId,
  );
  const margin = (v: bigint) => v + v / 100n + 1n;
  const sig = await send(payer, [
    getOpenPositionInstruction({
      funder: payer,
      owner: payer.address,
      position,
      positionMint,
      positionTokenAccount,
      whirlpool: pool,
      positionBump,
      tickLowerIndex: lowerTick,
      tickUpperIndex: upperTick,
    }),
    getIncreaseLiquidityV2Instruction({
      whirlpool: pool,
      tokenProgramA: TOKEN_PROGRAM_ADDRESS,
      tokenProgramB: TOKEN_PROGRAM_ADDRESS,
      positionAuthority: payer,
      position,
      positionTokenAccount,
      tokenMintA: state.tokenMintA,
      tokenMintB: state.tokenMintB,
      tokenOwnerAccountA: ownerA,
      tokenOwnerAccountB: ownerB,
      tokenVaultA: state.tokenVaultA,
      tokenVaultB: state.tokenVaultB,
      tickArrayLower,
      tickArrayUpper,
      liquidityAmount: liquidity,
      tokenMaxA: isA ? margin(needToken) : needUsdc,
      tokenMaxB: isA ? needUsdc : margin(needToken),
      remainingAccountsInfo: null,
    }),
  ]);
  console.log(
    `  ${token}: +${tokenBaseUnitsToDecimalString(needUsdc, 6)} USDC depth (ticks ${lowerTick}…${upperTick}) ${explorer(sig)}`,
  );
}

// ── Commands ─────────────────────────────────────────────────────────────────────────────────

async function create(usdcPerPool: string, symbols: SwapToken[]) {
  if (!/^\d+(\.\d+)?$/.test(usdcPerPool)) fail("USDC per pool must be a decimal, e.g. 10.");
  const usdc = BigInt(parseDecimal(usdcPerPool).mul(1_000_000).toFixed(0));
  const payer = await authority();
  const prices = await livePrices();
  const done = configured();
  const todo = symbols.length > 0 ? symbols : SwapToken.filter((t) => !done[t]);
  if (todo.length === 0) fail("Every token already has a pool. Name one to replace it.");
  // Check the funds first, so a short wallet fails here rather than halfway through a pool.
  const count = BigInt(todo.length);
  const { value: lamports } = await rpc
    .getBalance(payer.address, { commitment: "confirmed" })
    .send();
  const haveUsdc = await tokenBalance(payer.address, usdcMint);
  const trim = (units: bigint, decimals: number) =>
    tokenBaseUnitsToDecimalString(units, decimals).replace(/\.?0+$/, "");
  const short: string[] = [];
  if (lamports < LAMPORTS_PER_POOL * count) {
    short.push(
      `${trim(lamports, 9)} SOL of the ≈ ${trim(LAMPORTS_PER_POOL * count, 9)} SOL needed (https://faucet.solana.com)`,
    );
  }
  if (haveUsdc < usdc * count) {
    short.push(
      `${trim(haveUsdc, 6)} Devnet USDC of the ${trim(usdc * count, 6)} needed (https://faucet.circle.com, Solana Devnet)`,
    );
  }
  if (short.length > 0) {
    fail(
      `The authority ${payer.address} has ${short.join(", and ")} for ${todo.length} pool(s) of ${usdcPerPool} USDC.`,
    );
  }
  const [feeTier] = await getFeeTierAddress(TICK_SPACING, DEPLOYMENT);
  if (!(await exists(feeTier)))
    fail(`Orca's tick-spacing-${TICK_SPACING} fee tier isn't on Devnet.`);

  for (const token of todo) {
    const info = SWAP_TOKENS[token];
    const tokenUsd = prices.token[token];
    console.log(
      `${token}: live $${tokenUsd.toSignificantDigits(6).toFixed()} (CoinGecko, ${info.name})`,
    );

    // 1. The lookalike mint (same decimals, classic SPL Token, authority = us) and a stock of it.
    const mint = await generateKeyPairSigner();
    const space = BigInt(getMintSize());
    const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
    const stock = BigInt(
      parseDecimal(LOOKALIKE_STOCK_USD)
        .div(tokenUsd)
        .mul(new Decimal(10).pow(info.decimals))
        .toFixed(0),
    );
    const [ata] = await findAssociatedTokenPda({
      owner: payer.address,
      mint: mint.address,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });
    await send(payer, [
      getCreateAccountInstruction({
        payer,
        newAccount: mint,
        lamports: rent,
        space,
        programAddress: TOKEN_PROGRAM_ADDRESS,
      }),
      getInitializeMint2Instruction({
        mint: mint.address,
        decimals: info.decimals,
        mintAuthority: payer.address,
        freezeAuthority: null,
      }),
      await getCreateAssociatedTokenIdempotentInstructionAsync({
        payer,
        owner: payer.address,
        mint: mint.address,
      }),
      getMintToInstruction({ mint: mint.address, token: ata, mintAuthority: payer, amount: stock }),
    ]);
    console.log(`  lookalike mint ${mint.address} (${info.decimals} decimals)`);

    // 2. The pool at the live price.
    const isA = tokenIsA(mint.address);
    const [mintA, mintB] = isA ? [mint.address, usdcMint] : [usdcMint, mint.address];
    const [whirlpool] = await getWhirlpoolAddress(mintA, mintB, TICK_SPACING, DEPLOYMENT);
    const [badgeA] = await getTokenBadgeAddress(mintA, DEPLOYMENT);
    const [badgeB] = await getTokenBadgeAddress(mintB, DEPLOYMENT);
    const sig = await send(payer, [
      getInitializePoolV2Instruction({
        whirlpoolsConfig: DEPLOYMENT.configAddress,
        tokenMintA: mintA,
        tokenMintB: mintB,
        tokenBadgeA: badgeA,
        tokenBadgeB: badgeB,
        funder: payer,
        whirlpool,
        tokenVaultA: await generateKeyPairSigner(),
        tokenVaultB: await generateKeyPairSigner(),
        feeTier,
        tokenProgramA: TOKEN_PROGRAM_ADDRESS,
        tokenProgramB: TOKEN_PROGRAM_ADDRESS,
        tickSpacing: TICK_SPACING,
        initialSqrtPrice: targetSqrtPrice(token, isA, tokenUsd, prices.usdc),
      }),
    ]);
    console.log(`  pool ${whirlpool} ${explorer(sig)}`);
    done[token] = { mint: mint.address, pool: whirlpool };

    // 3. USDC depth.
    await addLiquidity(payer, token, done[token] as PoolEntry, usdc);
  }
  printConfig(done);
}

function printConfig(entries: Partial<Record<SwapToken, PoolEntry>>) {
  console.log("\nDEVNET_SWAP_TOKENS (wrangler.jsonc vars and .dev.vars):");
  console.log(JSON.stringify(entries));
}

async function status() {
  const prices = await livePrices();
  const entries = configured();
  for (const token of SwapToken) {
    const entry = entries[token];
    if (!entry) {
      console.log(`${token}: no pool`);
      continue;
    }
    const state = await readPool(address(entry.pool));
    const isA = state.tokenMintA === address(entry.mint);
    const pool = poolTokenUsd(token, isA, state.sqrtPrice, prices.usdc);
    const usdcVault = isA ? state.tokenVaultB : state.tokenVaultA;
    const vault = await rpc.getTokenAccountBalance(usdcVault, { commitment: "confirmed" }).send();
    console.log(
      `${token}: pool $${pool.toSignificantDigits(6).toFixed()} · CoinGecko $${prices.token[token].toSignificantDigits(6).toFixed()} · off by ${deviationBps(pool, prices.token[token])} bps · ${vault.value.uiAmountString ?? "0"} USDC in the pool`,
    );
  }
}

/** Swap each pool to the live price (price limit = target), buying or selling lookalikes. */
async function sync() {
  const payer = await authority();
  const prices = await livePrices();
  const entries = configured();
  for (const token of SwapToken) {
    const entry = entries[token];
    if (!entry) continue;
    const pool = address(entry.pool);
    const mint = address(entry.mint);
    const state = await readPool(pool);
    const isA = state.tokenMintA === mint;
    const target = targetSqrtPrice(token, isA, prices.token[token], prices.usdc);
    const off = deviationBps(
      poolTokenUsd(token, isA, state.sqrtPrice, prices.usdc),
      prices.token[token],
    );
    if (off <= 30) {
      console.log(`${token}: within ${off} bps, left alone`);
      continue;
    }
    // Lower the sqrt price → sell A; raise it → sell B.
    const aToB = target < state.sqrtPrice;
    const inputMint = aToB ? state.tokenMintA : state.tokenMintB;
    if (inputMint === mint) {
      await ensureLookalikes(
        payer,
        token,
        mint,
        BigInt(
          parseDecimal(LOOKALIKE_STOCK_USD)
            .div(prices.token[token])
            .mul(new Decimal(10).pow(SWAP_TOKENS[token].decimals))
            .toFixed(0),
        ),
      );
    }
    const amount = await tokenBalance(payer.address, inputMint);
    if (amount === 0n) {
      console.log(
        `${token}: ${off} bps off, but the authority has no ${inputMint === mint ? token : "USDC"} to swap`,
      );
      continue;
    }
    const tick = state.tickCurrentIndex;
    const step = aToB ? -1 : 1;
    const arrays = await Promise.all(
      [0, 1, 2].map(
        async (i) =>
          (
            await getTickArrayAddress(
              pool,
              tickArrayStart(tick) + i * step * TICK_ARRAY_TICKS,
              DEPLOYMENT.programId,
            )
          )[0],
      ),
    );
    const [ownerA] = await findAssociatedTokenPda({
      owner: payer.address,
      mint: state.tokenMintA,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });
    const [ownerB] = await findAssociatedTokenPda({
      owner: payer.address,
      mint: state.tokenMintB,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });
    const [oracle] = await getOracleAddress(pool, DEPLOYMENT.programId);
    const sig = await send(payer, [
      await getCreateAssociatedTokenIdempotentInstructionAsync({
        payer,
        owner: payer.address,
        mint: state.tokenMintA,
      }),
      await getCreateAssociatedTokenIdempotentInstructionAsync({
        payer,
        owner: payer.address,
        mint: state.tokenMintB,
      }),
      getSwapV2Instruction({
        tokenProgramA: TOKEN_PROGRAM_ADDRESS,
        tokenProgramB: TOKEN_PROGRAM_ADDRESS,
        tokenAuthority: payer,
        whirlpool: pool,
        tokenMintA: state.tokenMintA,
        tokenMintB: state.tokenMintB,
        tokenOwnerAccountA: ownerA,
        tokenVaultA: state.tokenVaultA,
        tokenOwnerAccountB: ownerB,
        tokenVaultB: state.tokenVaultB,
        tickArray0: arrays[0] as Address,
        tickArray1: arrays[1] as Address,
        tickArray2: arrays[2] as Address,
        oracle,
        amount,
        otherAmountThreshold: 0n,
        sqrtPriceLimit: target,
        amountSpecifiedIsInput: true,
        aToB,
        remainingAccountsInfo: null,
      }),
    ]);
    const after = await readPool(pool);
    console.log(
      `${token}: was ${off} bps off, now ${deviationBps(poolTokenUsd(token, isA, after.sqrtPrice, prices.usdc), prices.token[token])} bps ${explorer(sig)}`,
    );
  }
}

async function fund(which: string, usdcArg: string) {
  if (!/^\d+(\.\d+)?$/.test(usdcArg)) fail("The USDC amount must be a decimal, e.g. 10.");
  const usdc = BigInt(parseDecimal(usdcArg).mul(1_000_000).toFixed(0));
  const payer = await authority();
  const entries = configured();
  const tokens =
    which.toLowerCase() === "all" ? SwapToken.filter((t) => entries[t]) : [symbolArg(which)];
  for (const token of tokens) {
    const entry = entries[token];
    if (!entry) fail(`${token} has no pool. Run create first.`);
    await addLiquidity(payer, token, entry, usdc);
  }
}

async function mintTo(symbol: string, walletArg: string, amountArg: string) {
  const token = symbolArg(symbol);
  const entry = configured()[token];
  if (!entry) fail(`${token} has no lookalike yet. Run create first.`);
  let owner: Address;
  try {
    owner = address(walletArg);
  } catch {
    fail("The wallet must be a Solana address.");
  }
  if (!/^\d+(\.\d+)?$/.test(amountArg)) fail("The amount must be a positive decimal, e.g. 100.");
  const decimals = SWAP_TOKENS[token].decimals;
  const amount = BigInt(parseDecimal(amountArg).mul(new Decimal(10).pow(decimals)).toFixed(0));
  if (amount <= 0n) fail("The amount must be positive.");
  const payer = await authority();
  const mint = address(entry.mint);
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const sig = await send(payer, [
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer, owner, mint }),
    getMintToInstruction({ mint, token: ata, mintAuthority: payer, amount }),
  ]);
  console.log(`Minted ${amountArg} test ${token} to ${owner}. ${explorer(sig)}`);
}

const USAGE =
  "Usage: bun run devnet:swap create [usdcPerPool] [SYMBOL…] | status | sync | fund <SYMBOL|all> <usdc> | mint <SYMBOL> <wallet> <amount>";
const [cmd, ...args] = process.argv.slice(2);
if (cmd === "create") {
  // `create`, `create 20`, `create JUP BONK` or `create 20 JUP`.
  const amountFirst = /^\d/.test(args[0] ?? "");
  await create(
    amountFirst ? (args[0] ?? "10") : "10",
    (amountFirst ? args.slice(1) : args).map(symbolArg),
  );
} else if (cmd === "status") await status();
else if (cmd === "sync") await sync();
else if (cmd === "fund" && args.length === 2) await fund(args[0] ?? "", args[1] ?? "");
else if (cmd === "mint" && args.length === 3)
  await mintTo(args[0] ?? "", args[1] ?? "", args[2] ?? "");
else fail(USAGE);
process.exit(0);
