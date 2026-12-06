// Phase 0 spike: wallet-to-wallet USDC transfer, prepared and verified by the server.
// Flow: prepare (server builds unsigned tx + unique reference) → user signs in Privy →
// submit (server checks the signed bytes are exactly what it prepared, then broadcasts) →
// verify (server finds the tx by reference at `finalized` and checks it against the intent).
// Intents live in KV for this spike; Phase 2 moves them to the quotes/payments tables.
import { USDC_DECIMALS } from "@shared/domain";
import { usdcDecimalStringToBaseUnits } from "@shared/money/usdc";
import type {
  PrepareTransferInput,
  PrepareTransferResponse,
  TransferStatusResponse,
} from "@shared/schemas/transfer";
import {
  address,
  getAddressDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  isAddress,
  signature as toSignature,
} from "@solana/kit";
import { getPrivyUser, type PrivyCredentials } from "../adapters/privy/users";
import { createRpc, getWalletBalances, type SolanaRpc } from "../adapters/solana/rpc";
import { base64ToBytes, buildUsdcTransfer, bytesToBase64 } from "../adapters/solana/transfer";
import type { PrivySession } from "../env";
import { AppError } from "../middleware/errors";
import { type ParsedTransaction, verifyUsdcTransfer } from "./verify-transfer";

const INTENT_TTL_SECONDS = 60 * 60;
const FEE_BUFFER_LAMPORTS = 10_000n;
const TOKEN_ACCOUNT_SIZE = 165n;

type Intent = {
  privyUserId: string;
  sender: string;
  recipient: string;
  recipientAta: string;
  mint: string;
  amountBaseUnits: string;
  messageBase64: string;
  lastValidBlockHeight: string;
  network: string;
  createdAt: string;
  signature: string | null;
};

export type TransferDeps = {
  privy: PrivyCredentials;
  rpc: SolanaRpc;
  kv: Pick<KVNamespace, "get" | "put">;
  network: string;
  usdcMint: string;
  getUser?: typeof getPrivyUser;
};

export function transferDepsFromEnv(env: Env): TransferDeps {
  return {
    privy: { appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET },
    rpc: createRpc(env.SOLANA_RPC_URL),
    kv: env.CACHE,
    network: env.SOLANA_NETWORK,
    usdcMint: env.USDC_MINT,
  };
}

/**
 * Fresh payment reference: 32 random bytes as a Solana address. It is only ever a read-only,
 * non-signer account key (Solana Pay convention), so it needn't be a keypair or on-curve.
 */
export function newReference(): string {
  return getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)));
}

const intentKey = (reference: string) => `transfer-intent:v1:${reference}`;

export function explorerUrl(sig: string, network: string): string {
  const cluster = network === "mainnet" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${sig}${cluster}`;
}

async function senderWallet(deps: TransferDeps, session: PrivySession): Promise<string> {
  const user = await (deps.getUser ?? getPrivyUser)(session.privyUserId, deps.privy).catch(() => {
    throw new AppError(
      503,
      "identity_unavailable",
      "Could not load your wallet. Try again shortly.",
    );
  });
  if (!user.solanaWalletAddress)
    throw new AppError(409, "no_wallet", "Your wallet isn't ready yet.");
  return user.solanaWalletAddress;
}

async function loadOwnedIntent(deps: TransferDeps, session: PrivySession, reference: string) {
  const intent = await deps.kv.get<Intent>(intentKey(reference), "json");
  // Same 404 for "missing" and "someone else's" so references can't be probed.
  if (!intent || intent.privyUserId !== session.privyUserId) {
    throw new AppError(404, "not_found", "Transfer not found");
  }
  return intent;
}

export async function prepareTransfer(
  deps: TransferDeps,
  session: PrivySession,
  input: PrepareTransferInput,
): Promise<PrepareTransferResponse> {
  const sender = await senderWallet(deps, session);
  if (!isAddress(input.recipient))
    throw new AppError(400, "invalid_recipient", "Invalid Solana address");
  if (input.recipient === sender)
    throw new AppError(400, "invalid_recipient", "You can't send to yourself");

  const amountBaseUnits = usdcDecimalStringToBaseUnits(input.amount);
  if (amountBaseUnits <= 0n)
    throw new AppError(400, "invalid_amount", "Amount must be greater than 0");

  const reference = newReference();
  const built = await buildUsdcTransfer(deps.rpc, {
    sender,
    recipient: input.recipient,
    mint: deps.usdcMint,
    decimals: USDC_DECIMALS,
    amountBaseUnits,
    reference,
  });

  // Balance checks up front so we never hand the user a transaction that will fail.
  const [balances, recipientAtaInfo] = await Promise.all([
    getWalletBalances(deps.rpc, sender, deps.usdcMint),
    deps.rpc
      .getAccountInfo(built.recipientAta, { encoding: "base64", commitment: "confirmed" })
      .send(),
  ]);
  const createsRecipientAccount = recipientAtaInfo.value === null;
  const rent = createsRecipientAccount
    ? await deps.rpc.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SIZE).send()
    : 0n;
  if (balances.tokenBaseUnits < amountBaseUnits) {
    throw new AppError(400, "insufficient_usdc", "Not enough USDC for this transfer");
  }
  if (balances.lamports < FEE_BUFFER_LAMPORTS + rent) {
    throw new AppError(
      400,
      "insufficient_sol",
      createsRecipientAccount
        ? "Not enough SOL for the network fee and the recipient's new token account"
        : "Not enough SOL for the network fee",
    );
  }

  const createdAt = new Date();
  const intent: Intent = {
    privyUserId: session.privyUserId,
    sender,
    recipient: input.recipient,
    recipientAta: built.recipientAta,
    mint: deps.usdcMint,
    amountBaseUnits: amountBaseUnits.toString(),
    messageBase64: built.messageBase64,
    lastValidBlockHeight: built.lastValidBlockHeight.toString(),
    network: deps.network,
    createdAt: createdAt.toISOString(),
    signature: null,
  };
  await deps.kv.put(intentKey(reference), JSON.stringify(intent), {
    expirationTtl: INTENT_TTL_SECONDS,
  });

  return {
    reference,
    transaction: built.transactionBase64,
    amount: input.amount,
    amountBaseUnits: amountBaseUnits.toString(),
    recipient: input.recipient,
    createsRecipientAccount,
    network: deps.network,
    // A blockhash lives ~60–90 s; sign promptly or prepare again.
    expiresAt: new Date(createdAt.getTime() + 60_000).toISOString(),
  };
}

export async function submitTransfer(
  deps: TransferDeps,
  session: PrivySession,
  input: { reference: string; signedTransaction: string },
): Promise<TransferStatusResponse> {
  const intent = await loadOwnedIntent(deps, session, input.reference);
  if (intent.signature) return transferStatus(deps, session, input.reference);

  let wire: Uint8Array;
  let tx: ReturnType<ReturnType<typeof getTransactionDecoder>["decode"]>;
  try {
    wire = base64ToBytes(input.signedTransaction);
    tx = getTransactionDecoder().decode(wire);
  } catch {
    throw new AppError(400, "invalid_transaction", "Signed transaction could not be decoded");
  }
  // The user must have signed exactly the message we prepared — nothing swapped or added.
  if (bytesToBase64(tx.messageBytes) !== intent.messageBase64) {
    throw new AppError(
      400,
      "transaction_mismatch",
      "Signed transaction does not match the prepared transfer",
    );
  }
  const senderSig = tx.signatures[address(intent.sender)];
  if (!senderSig) throw new AppError(400, "unsigned", "Transaction is not signed by your wallet");

  const sig = getSignatureFromTransaction(tx);
  try {
    await deps.rpc
      .sendTransaction(input.signedTransaction as never, {
        encoding: "base64",
        preflightCommitment: "confirmed",
        maxRetries: 5n,
      })
      .send();
  } catch (err) {
    // Preflight failures carry the simulation logs; they're public chain data, safe to log.
    const e = err as Error & { context?: Record<string, unknown>; cause?: unknown };
    const cause = e.cause as (Error & { context?: Record<string, unknown> }) | undefined;
    console.warn("sendTransaction failed:", e.message, {
      cause: cause?.message,
      logs: e.context?.logs ?? cause?.context?.logs,
      err: e.context?.err ?? cause?.context?.err ?? cause?.context?.__code,
    });
    throw new AppError(
      502,
      "broadcast_failed",
      "The network rejected the transaction. Nothing was sent.",
    );
  }
  intent.signature = sig;
  await deps.kv.put(intentKey(input.reference), JSON.stringify(intent), {
    expirationTtl: INTENT_TTL_SECONDS,
  });
  return {
    reference: input.reference,
    status: "pending",
    signature: sig,
    explorerUrl: explorerUrl(sig, intent.network),
  };
}

export async function transferStatus(
  deps: TransferDeps,
  session: PrivySession,
  reference: string,
): Promise<TransferStatusResponse> {
  const intent = await loadOwnedIntent(deps, session, reference);
  const base = {
    reference,
    signature: intent.signature,
    explorerUrl: intent.signature ? explorerUrl(intent.signature, intent.network) : null,
  };

  // Find by reference at `finalized` — independent of whatever signature the client reported.
  const found = await deps.rpc
    .getSignaturesForAddress(address(reference), { commitment: "finalized", limit: 10 })
    .send();
  if (found.length > 1)
    return { ...base, status: "review", reason: "multiple_transactions_for_reference" };

  const first = found[0];
  if (!first) {
    if (intent.signature) {
      const { value } = await deps.rpc.getSignatureStatuses([toSignature(intent.signature)]).send();
      const st = value[0];
      if (st?.err) return { ...base, status: "failed", reason: "transaction_failed" };
      if (st) return { ...base, status: "pending" }; // processed/confirmed, not yet finalized
    }
    const height = await deps.rpc.getBlockHeight({ commitment: "finalized" }).send();
    if (height > BigInt(intent.lastValidBlockHeight)) return { ...base, status: "expired" };
    return { ...base, status: intent.signature ? "pending" : "awaiting_signature" };
  }

  const tx = await deps.rpc
    .getTransaction(first.signature, {
      commitment: "finalized",
      encoding: "jsonParsed",
      maxSupportedTransactionVersion: 0,
    })
    .send();
  if (!tx) return { ...base, status: "pending" };

  const verdict = verifyUsdcTransfer(tx as unknown as ParsedTransaction, {
    sender: intent.sender,
    recipient: intent.recipient,
    recipientAta: intent.recipientAta,
    mint: intent.mint,
    amountBaseUnits: BigInt(intent.amountBaseUnits),
    reference,
  });
  const onChain = {
    signature: first.signature,
    explorerUrl: explorerUrl(first.signature, intent.network),
  };
  if (verdict.status === "failed")
    return { ...base, ...onChain, status: "failed", reason: verdict.reason };
  return {
    ...base,
    ...onChain,
    status: verdict.status,
    reason: verdict.status === "review" ? verdict.reason : undefined,
    receivedBaseUnits: verdict.receivedBaseUnits.toString(),
  };
}
