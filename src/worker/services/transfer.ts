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
import { address, isAddress, signature as toSignature } from "@solana/kit";
import { getPrivyUser, type PrivyCredentials } from "../adapters/privy/users";
import { createRpc, type SolanaRpc } from "../adapters/solana/rpc";
import { buildUsdcTransfer } from "../adapters/solana/transfer";
import type { PrivySession } from "../env";
import { AppError } from "../middleware/errors";
import { assertCanPay, checkAndBroadcast, explorerUrl, newReference } from "./solana-tx";
import { type ParsedTransaction, verifyUsdcTransfer } from "./verify-transfer";

export { explorerUrl, newReference };

const INTENT_TTL_SECONDS = 60 * 60;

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

const intentKey = (reference: string) => `transfer-intent:v1:${reference}`;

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
  const { createsRecipientAccount } = await assertCanPay(deps.rpc, {
    sender,
    mint: deps.usdcMint,
    amountBaseUnits,
    recipientAta: built.recipientAta,
  });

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

  const sig = await checkAndBroadcast(deps.rpc, {
    signedTransaction: input.signedTransaction,
    expectedMessageBase64: intent.messageBase64,
    sender: intent.sender,
  });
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
    settledAt: tx.blockTime ? new Date(Number(tx.blockTime) * 1000).toISOString() : undefined,
  };
}

/** The finalized transfer's facts for history (needs the owned intent). */
export async function transferRecord(
  deps: TransferDeps,
  session: PrivySession,
  status: TransferStatusResponse,
) {
  if (
    status.status !== "verified" ||
    !status.signature ||
    !status.receivedBaseUnits ||
    !status.settledAt
  ) {
    return null;
  }
  const intent = await loadOwnedIntent(deps, session, status.reference);
  return {
    signature: status.signature,
    sender: intent.sender,
    recipient: intent.recipient,
    mint: intent.mint,
    baseUnits: status.receivedBaseUnits,
    network: intent.network,
    blockTime: status.settledAt,
  };
}
