// Pure verification of a finalized, jsonParsed Solana transaction against a payment request: a
// Solana Pay transfer of exactly `amount` of the request's asset into the merchant's wallet,
// carrying the request's reference. The payer isn't known in advance (any wallet can scan the QR),
// so it is derived from the chain data: the signer whose balance went down. No I/O.

export type ExpectedTokenPayment = {
  /** The merchant's wallet. */
  recipient: string;
  /** The merchant's associated token account for `mint`. */
  recipientAta: string;
  /** The request's exact mint. A look-alike token never counts. */
  mint: string;
  amountBaseUnits: bigint;
  /** Null: matched by amount (a wallet that drops the reference, services/settlement.ts). */
  reference: string | null;
};

export type ExpectedSolPayment = {
  recipient: string;
  lamports: bigint;
  /** Null: matched by amount (a wallet that drops the reference, services/settlement.ts). */
  reference: string | null;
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
    preBalances?: readonly (number | bigint)[] | null;
    postBalances?: readonly (number | bigint)[] | null;
    preTokenBalances?: readonly TokenBalance[] | null;
    postTokenBalances?: readonly TokenBalance[] | null;
  } | null;
  transaction: {
    message: { accountKeys: readonly { pubkey: string; signer: boolean }[] };
    signatures: readonly string[];
  };
};

export type PaymentVerdict =
  | { status: "verified"; receivedBaseUnits: bigint; payer: string }
  | {
      status: "review";
      reason: "underpaid" | "overpaid";
      receivedBaseUnits: bigint;
      payer: string;
    }
  | {
      status: "failed";
      reason:
        | "transaction_failed"
        | "reference_missing"
        | "recipient_not_credited"
        | "wrong_recipient_owner"
        | "payer_not_found";
    };

function commonChecks(tx: ParsedTransaction, reference: string | null): PaymentVerdict | null {
  if (!tx.meta || tx.meta.err !== null) return { status: "failed", reason: "transaction_failed" };
  if (
    reference !== null &&
    !tx.transaction.message.accountKeys.some((k) => k.pubkey === reference)
  ) {
    return { status: "failed", reason: "reference_missing" };
  }
  return null;
}

function amountVerdict(received: bigint, expected: bigint, payer: string): PaymentVerdict {
  if (received === expected) return { status: "verified", receivedBaseUnits: received, payer };
  return {
    status: "review",
    reason: received < expected ? "underpaid" : "overpaid",
    receivedBaseUnits: received,
    payer,
  };
}

/** USDC, MYRC or any SPL token payment. */
export function verifyTokenPayment(
  tx: ParsedTransaction,
  expected: ExpectedTokenPayment,
): PaymentVerdict {
  const early = commonChecks(tx, expected.reference);
  if (early) return early;
  const keys = tx.transaction.message.accountKeys;
  const pre = tx.meta?.preTokenBalances ?? [];
  const post = tx.meta?.postTokenBalances ?? [];
  const amountAt = (list: readonly TokenBalance[], index: number) => {
    const entry = list.find((b) => b.accountIndex === index && b.mint === expected.mint);
    return { amount: entry ? BigInt(entry.uiTokenAmount.amount) : 0n, owner: entry?.owner };
  };

  // Recipient: the merchant's ATA must be credited with the request's mint, owned by the merchant.
  const recipientIndex = keys.findIndex((k) => k.pubkey === expected.recipientAta);
  if (recipientIndex < 0) return { status: "failed", reason: "recipient_not_credited" };
  const recipientPost = amountAt(post, recipientIndex);
  if (recipientPost.owner !== expected.recipient) {
    return { status: "failed", reason: "wrong_recipient_owner" };
  }
  const received = recipientPost.amount - amountAt(pre, recipientIndex).amount;
  if (received <= 0n) return { status: "failed", reason: "recipient_not_credited" };

  // Payer: a signer whose token account of this mint went down.
  const signers = new Set(keys.filter((k) => k.signer).map((k) => k.pubkey));
  const debited = post.find(
    (p) =>
      p.mint === expected.mint &&
      p.owner !== undefined &&
      p.owner !== expected.recipient &&
      signers.has(p.owner) &&
      amountAt(pre, p.accountIndex).amount > BigInt(p.uiTokenAmount.amount),
  );
  if (!debited?.owner) return { status: "failed", reason: "payer_not_found" };

  return amountVerdict(received, expected.amountBaseUnits, debited.owner);
}

/** Native SOL payment. */
export function verifySolPayment(
  tx: ParsedTransaction,
  expected: ExpectedSolPayment,
): PaymentVerdict {
  const early = commonChecks(tx, expected.reference);
  if (early) return early;
  const keys = tx.transaction.message.accountKeys;
  const pre = tx.meta?.preBalances ?? [];
  const post = tx.meta?.postBalances ?? [];
  const lamportsAt = (list: readonly (number | bigint)[], index: number) => {
    const v = list[index];
    return v === undefined ? null : BigInt(v);
  };

  const recipientIndex = keys.findIndex((k) => k.pubkey === expected.recipient);
  if (recipientIndex < 0) return { status: "failed", reason: "recipient_not_credited" };
  const before = lamportsAt(pre, recipientIndex);
  const after = lamportsAt(post, recipientIndex);
  if (before === null || after === null || after <= before) {
    return { status: "failed", reason: "recipient_not_credited" };
  }

  // Payer: the signer (not the merchant) whose balance went down the most.
  let payer: string | null = null;
  let largest = 0n;
  for (const [i, k] of keys.entries()) {
    if (!k.signer || k.pubkey === expected.recipient) continue;
    const b = lamportsAt(pre, i);
    const a = lamportsAt(post, i);
    if (b === null || a === null || a >= b) continue;
    if (b - a > largest) {
      largest = b - a;
      payer = k.pubkey;
    }
  }
  if (payer === null) return { status: "failed", reason: "payer_not_found" };
  return amountVerdict(after - before, expected.lamports, payer);
}

export type ExpectedSwapPayment = ExpectedTokenPayment & {
  /** The token the customer was asked to pay with (swapped into `mint` in the same transaction). */
  payMint: string;
};

export type SwapPaymentVerdict = PaymentVerdict & { paidBaseUnits?: bigint | null };

/**
 * A swap payment (services/swap.ts): the merchant's USDC account is credited with exactly the
 * request's amount in a transaction carrying the reference. The customer's own USDC usually nets
 * to zero or more (the swap tops it up first), so the payer is the transaction's fee payer, and
 * what they spent is their drop in `payMint` across every account they own (either token program).
 */
export function verifySwapPayment(
  tx: ParsedTransaction,
  expected: ExpectedSwapPayment,
): SwapPaymentVerdict {
  const early = commonChecks(tx, expected.reference);
  if (early) return early;
  const keys = tx.transaction.message.accountKeys;
  const pre = tx.meta?.preTokenBalances ?? [];
  const post = tx.meta?.postTokenBalances ?? [];
  const at = (list: readonly TokenBalance[], index: number, mint: string) =>
    list.find((b) => b.accountIndex === index && b.mint === mint);

  const recipientIndex = keys.findIndex((k) => k.pubkey === expected.recipientAta);
  if (recipientIndex < 0) return { status: "failed", reason: "recipient_not_credited" };
  const recipientPost = at(post, recipientIndex, expected.mint);
  if (recipientPost?.owner !== expected.recipient) {
    return { status: "failed", reason: "wrong_recipient_owner" };
  }
  const before = BigInt(at(pre, recipientIndex, expected.mint)?.uiTokenAmount.amount ?? "0");
  const received = BigInt(recipientPost.uiTokenAmount.amount) - before;
  if (received <= 0n) return { status: "failed", reason: "recipient_not_credited" };

  const feePayer = keys[0];
  if (!feePayer?.signer || feePayer.pubkey === expected.recipient) {
    return { status: "failed", reason: "payer_not_found" };
  }
  const payer = feePayer.pubkey;
  let spent = 0n;
  const indexes = new Set(
    [...pre, ...post]
      .filter((b) => b.mint === expected.payMint && b.owner === payer)
      .map((b) => b.accountIndex),
  );
  for (const i of indexes) {
    const b = BigInt(at(pre, i, expected.payMint)?.uiTokenAmount.amount ?? "0");
    const a = BigInt(at(post, i, expected.payMint)?.uiTokenAmount.amount ?? "0");
    spent += b - a;
  }
  return {
    ...amountVerdict(received, expected.amountBaseUnits, payer),
    paidBaseUnits: spent > 0n ? spent : null,
  };
}
