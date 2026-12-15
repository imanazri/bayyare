// Fakes for swap payments (services/swap.ts): the Devnet lookalike JUP and its Orca pool from
// vitest.config.ts (DEVNET_SWAP_TOKENS), a Whirlpool account encoded with Orca's own codec, a
// Solana JSON-RPC handler for the calls a pay transaction makes, and a decoder for the result.
import { getWhirlpoolEncoder } from "@orca-so/whirlpools-client";
import { parseDecimal } from "@shared/money/decimal";
import { whirlpoolSqrtPrice } from "@shared/money/swap";
import {
  type Address,
  address,
  getBase64Decoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
} from "@solana/kit";
import { fakeWallet, REFERENCE, requestRow, USDC_MINT } from "./rows";

/** Made-up accounts (never real on any network). */
export const JUP_DEVNET_MINT = "6NuVr3ywXFuWK9gdwQVfsV2qbY4fuW4A3QUwE4PevL56";
export const JUP_POOL = "99PvQmNPYN85mfiHgAD5xV88oZugyTAtnnq9cnM1BJzU";
export const VAULT_A = "Ah6yj3uaPMETDc7dXnAeU4QnfgkU9XXmWnGSNZNZW1Gu";
export const VAULT_B = "8R9JNRFGP9DaYDkDs9YNyVLRiza4FygvRUYefMvLjqge";
export const CUSTOMER = "5uDgWv5TfV5XsrHKeJFotS1mZiSvyBNWxKdiDr61ysLv";
export const BLOCKHASH = fakeWallet(9);
export const ORCA_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SYSTEM = "11111111111111111111111111111111";

/** A JUP/USDC Whirlpool (A = JUP lookalike, B = Devnet USDC), base64 like getAccountInfo. */
export function whirlpoolAccount(over: { price?: string; liquidity?: bigint } = {}): string {
  const reward = {
    mint: address(SYSTEM),
    vault: address(SYSTEM),
    extension: new Uint8Array(32),
    emissionsPerSecondX64: 0n,
    growthGlobalX64: 0n,
  };
  const bytes = getWhirlpoolEncoder().encode({
    whirlpoolsConfig: address("FcrweFY1G9HJAHG5inkGB6pKg1HZ6x9UC2WioAfWrGkR"),
    whirlpoolBump: new Uint8Array([255]),
    tickSpacing: 64,
    feeTierIndexSeed: new Uint8Array([64, 0]),
    feeRate: 3000,
    protocolFeeRate: 300,
    liquidity: over.liquidity ?? 10n ** 12n,
    sqrtPrice: whirlpoolSqrtPrice(parseDecimal(over.price ?? "0.5"), 6, 6),
    tickCurrentIndex: -6932,
    protocolFeeOwedA: 0n,
    protocolFeeOwedB: 0n,
    tokenMintA: address(JUP_DEVNET_MINT),
    tokenVaultA: address(VAULT_A),
    feeGrowthGlobalA: 0n,
    tokenMintB: address(USDC_MINT),
    tokenVaultB: address(VAULT_B),
    feeGrowthGlobalB: 0n,
    rewardLastUpdatedTimestamp: 0n,
    rewardInfos: [reward, reward, reward],
  });
  return getBase64Decoder().decode(bytes);
}

/** Answers the RPC calls of a pay transaction: the pool, its USDC vault, a blockhash. */
export function swapRpc(opts: { pool?: string | null; usdcVault?: bigint } = {}) {
  const pool = opts.pool === undefined ? whirlpoolAccount() : opts.pool;
  const ctx = { slot: 1 };
  return (method: string, params: unknown[]): unknown => {
    if (method === "getAccountInfo") {
      if (params[0] !== JUP_POOL || !pool) return { context: ctx, value: null };
      return {
        context: ctx,
        value: {
          data: [pool, "base64"],
          executable: false,
          lamports: 5_000_000,
          owner: ORCA_PROGRAM,
          rentEpoch: 0,
          space: 653,
        },
      };
    }
    if (method === "getTokenAccountBalance") {
      const amount = params[0] === VAULT_B ? (opts.usdcVault ?? 500_000_000n) : 10n ** 15n;
      return {
        context: ctx,
        value: { amount: String(amount), decimals: 6, uiAmount: null, uiAmountString: "0" },
      };
    }
    if (method === "getLatestBlockhash") {
      return { context: ctx, value: { blockhash: BLOCKHASH, lastValidBlockHeight: 100 } };
    }
    throw new Error(`unexpected RPC ${method}`);
  };
}

/** An active swap request for the JUP lookalike, as Hasura returns it by reference. */
export function payRequestRow(
  over: Record<string, unknown> = {},
  sale: { status?: string; business_name?: string | null } = {},
) {
  return {
    ...requestRow({
      pay_token: "JUP",
      pay_mint: JUP_DEVNET_MINT,
      pay_decimals: 6,
      pay_estimate_base_units: "4152689",
      pay_price_usd: "0.5",
      pay_price_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      ...over,
    }),
    sale: {
      seq: 42,
      status: sale.status ?? "awaiting_payment",
      currency: "myr",
      total: "9.00",
      owner: {
        business_name: sale.business_name === undefined ? "Kedai Kopi" : sale.business_name,
      },
    },
  };
}

export type DecodedIx = { program: Address; accounts: Address[]; data: Uint8Array };

/** Decode a base64 wire transaction into what tests assert on. */
export function decodePayTransaction(base64: string) {
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
  const decoded = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  if (decoded.version !== 0) throw new Error(`expected a v0 message, got ${decoded.version}`);
  const msg = decoded;
  const keys = msg.staticAccounts;
  const readonlyNonSignerFrom = keys.length - msg.header.numReadonlyNonSignerAccounts;
  const instructions: DecodedIx[] = msg.instructions.map((ix) => ({
    program: keys[ix.programAddressIndex] as Address,
    accounts: (ix.accountIndices ?? []).map((i) => keys[i] as Address),
    data: new Uint8Array(ix.data ?? []),
  }));
  return {
    signers: keys.slice(0, msg.header.numSignerAccounts),
    feePayer: keys[0],
    lookups: msg.addressTableLookups ?? [],
    staticAccounts: keys,
    /** A static key that is neither a signer nor writable. */
    isReadonlyStatic: (a: string) => {
      const i = keys.indexOf(a as Address);
      return i >= readonlyNonSignerFrom;
    },
    instructions,
    reference: REFERENCE,
  };
}

/** u64 little-endian at `offset`. */
export const u64At = (data: Uint8Array, offset: number) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(offset, true);
