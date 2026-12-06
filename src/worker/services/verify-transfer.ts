// Pure verification of a finalized, jsonParsed Solana transaction against an expected USDC
// transfer — docs/PLAN.md §10 checklist. No I/O: callers fetch the tx at `finalized`.
// A client-submitted signature is only a hint; every fact is re-derived from chain data here.

export type ExpectedTransfer = {
  sender: string;
  recipient: string;
  recipientAta: string;
  mint: string;
  amountBaseUnits: bigint;
  reference: string;
};

type TokenBalance = {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string };
};

/** Minimal shape of getTransaction(sig, { encoding: "jsonParsed" }). */
export type ParsedTransaction = {
  slot: number | bigint;
  blockTime: number | bigint | null;
  meta: {
    err: unknown;
    preTokenBalances?: readonly TokenBalance[] | null;
    postTokenBalances?: readonly TokenBalance[] | null;
  } | null;
  transaction: {
    message: { accountKeys: readonly { pubkey: string; signer: boolean }[] };
    signatures: readonly string[];
  };
};

export type TransferVerdict =
  | { status: "verified"; receivedBaseUnits: bigint }
  | { status: "review"; reason: "underpaid" | "overpaid"; receivedBaseUnits: bigint }
  | {
      status: "failed";
      reason:
        | "transaction_failed"
        | "reference_missing"
        | "sender_not_signer"
        | "recipient_not_credited"
        | "wrong_recipient_owner"
        | "sender_not_debited";
    };

export function verifyUsdcTransfer(
  tx: ParsedTransaction,
  expected: ExpectedTransfer,
): TransferVerdict {
  if (!tx.meta || tx.meta.err !== null) return { status: "failed", reason: "transaction_failed" };

  const keys = tx.transaction.message.accountKeys;
  if (!keys.some((k) => k.pubkey === expected.reference)) {
    return { status: "failed", reason: "reference_missing" };
  }
  if (!keys.some((k) => k.pubkey === expected.sender && k.signer)) {
    return { status: "failed", reason: "sender_not_signer" };
  }

  const pre = tx.meta.preTokenBalances ?? [];
  const post = tx.meta.postTokenBalances ?? [];
  const amountAt = (list: readonly TokenBalance[], index: number) => {
    const entry = list.find((b) => b.accountIndex === index && b.mint === expected.mint);
    return { amount: entry ? BigInt(entry.uiTokenAmount.amount) : 0n, owner: entry?.owner };
  };

  // Recipient: the expected ATA must be credited with the configured mint, owned by the recipient.
  const recipientIndex = keys.findIndex((k) => k.pubkey === expected.recipientAta);
  if (recipientIndex < 0) return { status: "failed", reason: "recipient_not_credited" };
  const recipientPost = amountAt(post, recipientIndex);
  if (recipientPost.owner !== expected.recipient)
    return { status: "failed", reason: "wrong_recipient_owner" };
  const received = recipientPost.amount - amountAt(pre, recipientIndex).amount;
  if (received <= 0n) return { status: "failed", reason: "recipient_not_credited" };

  // Sender: some token account of the configured mint owned by the sender must be debited.
  const senderDebited = post.some((p) => {
    if (p.mint !== expected.mint || p.owner !== expected.sender) return false;
    return amountAt(pre, p.accountIndex).amount > BigInt(p.uiTokenAmount.amount);
  });
  if (!senderDebited) return { status: "failed", reason: "sender_not_debited" };

  if (received === expected.amountBaseUnits)
    return { status: "verified", receivedBaseUnits: received };
  return {
    status: "review",
    reason: received < expected.amountBaseUnits ? "underpaid" : "overpaid",
    receivedBaseUnits: received,
  };
}
