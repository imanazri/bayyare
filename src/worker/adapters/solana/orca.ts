// Orca Whirlpools adapter (Devnet swap route). Provider I/O only: read a pool, build a swap_v2
// instruction with @orca-so/whirlpools-client (Codama client for @solana/kit, no WASM).
// Docs (checked 2026-12-15): https://docs.orca.so/developers/architecture (tick arrays of 88 ticks,
// sparse swaps allow uninitialised tick arrays), program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc
// on Mainnet and Devnet.
import {
  getOracleAddress,
  getSwapV2Instruction,
  getTickArrayAddress,
  getWhirlpoolDecoder,
  type Whirlpool,
} from "@orca-so/whirlpools-client";
import {
  type Address,
  address,
  getBase64Encoder,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import type { SolanaRpc } from "./rpc";
import { associatedTokenAddress } from "./transfer";

const TICK_ARRAY_SIZE = 88;
/** swap_v2's price bounds (Orca's MIN_SQRT_PRICE / MAX_SQRT_PRICE). */
const MIN_SQRT_PRICE = 4_295_048_016n;
const MAX_SQRT_PRICE = 79_226_673_515_401_279_992_447_579_055n;

export type WhirlpoolState = Pick<
  Whirlpool,
  | "tickSpacing"
  | "sqrtPrice"
  | "tickCurrentIndex"
  | "tokenMintA"
  | "tokenMintB"
  | "tokenVaultA"
  | "tokenVaultB"
  | "liquidity"
  | "feeRate"
>;

/** The pool's on-chain state, or null when the account doesn't exist. */
export async function fetchWhirlpool(rpc: SolanaRpc, pool: string): Promise<WhirlpoolState | null> {
  const res = await rpc
    .getAccountInfo(address(pool), { encoding: "base64", commitment: "confirmed" })
    .send();
  if (!res.value) return null;
  const bytes = getBase64Encoder().encode(res.value.data[0]);
  return getWhirlpoolDecoder().decode(bytes);
}

/** Raw token balance of a token account (base units), or 0 when it doesn't exist. */
export async function tokenAccountBalance(rpc: SolanaRpc, account: string): Promise<bigint> {
  try {
    const res = await rpc
      .getTokenAccountBalance(address(account), { commitment: "confirmed" })
      .send();
    return BigInt(res.value.amount);
  } catch {
    return 0n;
  }
}

function tickArrayStart(tick: number, tickSpacing: number, offset: number): number {
  const span = tickSpacing * TICK_ARRAY_SIZE;
  return (Math.floor(tick / span) + offset) * span;
}

/**
 * An exact-input swap of `amountIn` of `inputMint` through `pool`, refusing (on-chain) to return
 * less than `minOut`. Output lands in the authority's associated token account for the other
 * mint (which must exist by then). Classic SPL Token mints only (our Devnet lookalikes and USDC).
 */
export async function swapExactInInstruction(input: {
  pool: string;
  state: WhirlpoolState;
  authority: TransactionSigner;
  inputMint: string;
  amountIn: bigint;
  minOut: bigint;
}): Promise<Instruction> {
  const { state } = input;
  const whirlpool = address(input.pool);
  const aToB = state.tokenMintA === input.inputMint;
  const owner = input.authority.address;
  const [ownerA, ownerB, oracle] = await Promise.all([
    associatedTokenAddress(owner, state.tokenMintA),
    associatedTokenAddress(owner, state.tokenMintB),
    getOracleAddress(whirlpool).then(([a]) => a),
  ]);
  // Price falls when A is sold (a→b): the swap walks down through tick arrays; up otherwise.
  const step = aToB ? -1 : 1;
  const tickArrays = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const [a] = await getTickArrayAddress(
        whirlpool,
        tickArrayStart(state.tickCurrentIndex, state.tickSpacing, i * step),
      );
      return a;
    }),
  );
  const [tickArray0, tickArray1, tickArray2] = tickArrays as [Address, Address, Address];
  return getSwapV2Instruction({
    tokenProgramA: TOKEN_PROGRAM_ADDRESS,
    tokenProgramB: TOKEN_PROGRAM_ADDRESS,
    tokenAuthority: input.authority,
    whirlpool,
    tokenMintA: state.tokenMintA,
    tokenMintB: state.tokenMintB,
    tokenOwnerAccountA: ownerA,
    tokenVaultA: state.tokenVaultA,
    tokenOwnerAccountB: ownerB,
    tokenVaultB: state.tokenVaultB,
    tickArray0,
    tickArray1,
    tickArray2,
    oracle,
    amount: input.amountIn,
    otherAmountThreshold: input.minOut,
    sqrtPriceLimit: aToB ? MIN_SQRT_PRICE : MAX_SQRT_PRICE,
    amountSpecifiedIsInput: true,
    aToB,
    remainingAccountsInfo: null,
  }) as unknown as Instruction;
}
