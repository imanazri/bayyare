// Invoice/bill payments — PLAN §10, .claude/skills/solana-payments.
//   prepare: server builds the unsigned USDC transfer for a live quote (payer = Privy wallet)
//   submit:  server checks the signed bytes are exactly what it prepared, then broadcasts
//   verify:  server finds transactions BY REFERENCE at `finalized`, re-derives every fact from
//            chain data and settles through app.settle_payment (atomic, idempotent).
// A client-submitted signature is only a hint; the cron runs the same verify.
import { USDC_DECIMALS } from "@shared/domain";
import { parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";
import { usdcBaseUnitsToDecimalString, usdcBaseUnitsToFiat } from "@shared/money/usdc";
import type { PaymentStatusDto, PreparePaymentResponse } from "@shared/schemas/payment";
import { address, signature as toSignature } from "@solana/kit";
import type { NhostClient } from "../adapters/nhost/client";
import {
  getQuoteByReference,
  type PaymentRecord,
  paymentsByQuote,
  type QuoteContext,
  settlePayment,
} from "../adapters/nhost/payments";
import { getPrivyUser, type PrivyCredentials } from "../adapters/privy/users";
import { createRpc, type SolanaRpc } from "../adapters/solana/rpc";
import { buildUsdcTransfer } from "../adapters/solana/transfer";
import type { PrivySession } from "../env";
import { AppError } from "../middleware/errors";
import { withDb } from "./db";
import { getUsdcReferencePrices, type MarketDeps } from "./market";
import { INFLIGHT_TTL_SECONDS, inflightKey } from "./quote";
import { assertCanPay, checkAndBroadcast, explorerUrl } from "./solana-tx";
import { type ParsedTransaction, verifyUsdcTransfer } from "./verify-transfer";

export type PaymentDeps = {
  db: NhostClient;
  market: MarketDeps;
  rpc: SolanaRpc;
  kv: Pick<KVNamespace, "get" | "put" | "delete">;
  privy: PrivyCredentials;
  network: string;
  usdcMint: string;
  now?: () => Date;
  getUser?: typeof getPrivyUser;
};

type Intent = {
  privyUserId: string;
  payer: string;
  messageBase64: string;
  signature: string | null;
};

const INTENT_TTL_SECONDS = 60 * 60;
/** Accept a signed tx this long after quote expiry (signing UI latency); later ones are refused. */
const SUBMIT_GRACE_MS = 15_000;
const intentKey = (reference: string) => `payment-intent:v1:${reference}`;
const now = (deps: PaymentDeps) => deps.now?.() ?? new Date();

const notFound = () => new AppError(404, "not_found", "Payment not found");

async function loadQuote(deps: PaymentDeps, reference: string): Promise<QuoteContext> {
  const ctx = await withDb(() => getQuoteByReference(deps.db, reference));
  if (!ctx) throw notFound();
  if (ctx.mint !== deps.usdcMint || ctx.network !== deps.network) {
    throw new AppError(409, "quote_invalid", "This quote no longer matches the payment settings");
  }
  return ctx;
}

async function payerWallet(deps: PaymentDeps, session: PrivySession): Promise<string> {
  const user = await (deps.getUser ?? getPrivyUser)(session.privyUserId, deps.privy).catch(() => {
    throw new AppError(
      503,
      "identity_unavailable",
      "Could not load your wallet. Try again shortly.",
    );
  });
  if (!user.solanaWalletAddress) {
    throw new AppError(
      409,
      "no_wallet",
      "Your wallet is still being created. Try again in a moment.",
    );
  }
  return user.solanaWalletAddress;
}

// ── prepare / submit ────────────────────────────────────────────────────────────────────────

export async function preparePayment(
  deps: PaymentDeps,
  session: PrivySession,
  reference: string,
): Promise<PreparePaymentResponse> {
  const ctx = await loadQuote(deps, reference);
  // Bills can only be paid by their owner; receivables by anyone signed in (the customer).
  if (ctx.invoice.direction === "PAYABLE" && ctx.invoice.ownerPrivyUserId !== session.privyUserId) {
    throw notFound();
  }
  if (ctx.invoice.status !== "open") {
    throw new AppError(409, "invoice_not_payable", `This invoice is ${ctx.invoice.status}`);
  }
  if (now(deps).getTime() >= Date.parse(ctx.expiresAt)) {
    throw new AppError(409, "quote_expired", "This quote expired. Get a new quote to pay.");
  }
  const payer = await payerWallet(deps, session);
  if (payer === ctx.recipient) {
    throw new AppError(400, "invalid_payer", "You can't pay an invoice to your own wallet");
  }
  if (
    ctx.invoice.direction === "PAYABLE" &&
    ctx.invoice.ownerWallet &&
    payer !== ctx.invoice.ownerWallet
  ) {
    throw new AppError(
      409,
      "wallet_mismatch",
      "Your wallet changed since this bill was set up. Sign in again.",
    );
  }

  const amountBaseUnits = BigInt(ctx.tokenAmountBaseUnits);
  const built = await buildUsdcTransfer(deps.rpc, {
    sender: payer,
    recipient: ctx.recipient,
    mint: ctx.mint,
    decimals: USDC_DECIMALS,
    amountBaseUnits,
    reference,
  });
  if (built.recipientAta !== ctx.recipientAta) {
    throw new AppError(500, "internal", "Recipient token account mismatch");
  }
  const { createsRecipientAccount } = await assertCanPay(deps.rpc, {
    sender: payer,
    mint: ctx.mint,
    amountBaseUnits,
    recipientAta: ctx.recipientAta,
  });

  const intent: Intent = {
    privyUserId: session.privyUserId,
    payer,
    messageBase64: built.messageBase64,
    signature: null,
  };
  await deps.kv.put(intentKey(reference), JSON.stringify(intent), {
    expirationTtl: INTENT_TTL_SECONDS,
  });

  return {
    reference,
    transaction: built.transactionBase64,
    usdcAmount: usdcBaseUnitsToDecimalString(amountBaseUnits),
    usdcBaseUnits: ctx.tokenAmountBaseUnits,
    recipient: ctx.recipient,
    payer,
    createsRecipientAccount,
    network: ctx.network,
    expiresAt: ctx.expiresAt,
  };
}

export async function submitPayment(
  deps: PaymentDeps,
  session: PrivySession,
  input: { reference: string; signedTransaction: string },
): Promise<PaymentStatusDto> {
  const intent = await deps.kv.get<Intent>(intentKey(input.reference), "json");
  // Same 404 for "missing" and "someone else's" so references can't be probed.
  if (!intent || intent.privyUserId !== session.privyUserId) throw notFound();
  if (intent.signature) return verifyPayment(deps, input.reference);

  const ctx = await loadQuote(deps, input.reference);
  if (now(deps).getTime() > Date.parse(ctx.expiresAt) + SUBMIT_GRACE_MS) {
    throw new AppError(
      409,
      "quote_expired",
      "This quote expired before it was sent. Nothing was sent.",
    );
  }
  if (ctx.invoice.status !== "open") {
    throw new AppError(
      409,
      "invoice_not_payable",
      `This invoice is ${ctx.invoice.status}. Nothing was sent.`,
    );
  }

  const sig = await checkAndBroadcast(deps.rpc, {
    signedTransaction: input.signedTransaction,
    expectedMessageBase64: intent.messageBase64,
    sender: intent.payer,
  });
  intent.signature = sig;
  await Promise.all([
    deps.kv.put(intentKey(input.reference), JSON.stringify(intent), {
      expirationTtl: INTENT_TTL_SECONDS,
    }),
    deps.kv.put(inflightKey(ctx.invoice.id), input.reference, {
      expirationTtl: INFLIGHT_TTL_SECONDS,
    }),
  ]);
  return {
    reference: input.reference,
    status: "pending",
    reason: null,
    signature: sig,
    explorerUrl: explorerUrl(sig, ctx.network),
    receivedUsdc: null,
    invoiceStatus: ctx.invoice.status,
  };
}

// ── verify / settle ─────────────────────────────────────────────────────────────────────────

/** Reporting valuation captured at settlement. Null (not fabricated) if prices are unavailable. */
async function valuation(deps: PaymentDeps, currency: string, receivedBaseUnits: bigint) {
  try {
    const prices = await getUsdcReferencePrices(deps.market, [currency]);
    const price = prices.prices[currency];
    if (!price) return null;
    return {
      reportingCurrency: currency,
      reportingPrice: price,
      reportingValue: formatFiatAmount(
        usdcBaseUnitsToFiat(receivedBaseUnits, parseDecimal(price)),
        currency,
      ),
      valuationTimestamp: prices.sourceUpdatedAt,
    };
  } catch (err) {
    console.warn("valuation unavailable at settlement:", (err as Error).message);
    return null;
  }
}

/**
 * Finds every finalized transaction carrying the quote reference, verifies it against the quote
 * and settles it. Safe to call repeatedly and concurrently (settlement is idempotent per signature).
 */
export async function settleByReference(
  deps: PaymentDeps,
  ctx: QuoteContext,
): Promise<PaymentRecord[]> {
  const sigs = await deps.rpc
    .getSignaturesForAddress(address(ctx.reference), { commitment: "finalized", limit: 10 })
    .send();
  const known = new Set(
    (await withDb(() => paymentsByQuote(deps.db, ctx.id))).map((p) => p.signature),
  );

  for (const s of sigs) {
    if (s.err !== null || known.has(s.signature)) continue;
    const tx = await deps.rpc
      .getTransaction(s.signature, {
        commitment: "finalized",
        encoding: "jsonParsed",
        maxSupportedTransactionVersion: 0,
      })
      .send();
    if (!tx) continue;
    const verdict = verifyUsdcTransfer(tx as unknown as ParsedTransaction, {
      // Bills must come from the owner's wallet; receivables may be paid from any wallet.
      sender: ctx.invoice.direction === "PAYABLE" ? ctx.invoice.ownerWallet : null,
      recipient: ctx.recipient,
      recipientAta: ctx.recipientAta,
      mint: deps.usdcMint,
      amountBaseUnits: BigInt(ctx.tokenAmountBaseUnits),
      reference: ctx.reference,
    });
    // Not a USDC payment to this recipient (failed, wrong mint/owner, nothing credited): no funds
    // reached the invoice recipient through this reference, so there is nothing to record.
    if (verdict.status === "failed") {
      console.warn(`reference ${ctx.reference}: tx ${s.signature} rejected (${verdict.reason})`);
      continue;
    }
    const blockTime = tx.blockTime ?? s.blockTime;
    if (blockTime === null || blockTime === undefined) continue; // can't judge lateness yet
    const value = await valuation(
      deps,
      ctx.invoice.ownerReportingCurrency,
      verdict.receivedBaseUnits,
    );
    await withDb(() =>
      settlePayment(deps.db, {
        quoteId: ctx.id,
        signature: s.signature,
        sender: verdict.payer,
        receivedBaseUnits: verdict.receivedBaseUnits.toString(),
        blockTime: new Date(Number(blockTime) * 1000).toISOString(),
        verdict: verdict.status === "verified" ? "verified" : verdict.reason,
        reportingCurrency: value?.reportingCurrency ?? null,
        reportingPrice: value?.reportingPrice ?? null,
        reportingValue: value?.reportingValue ?? null,
        valuationTimestamp: value?.valuationTimestamp ?? null,
      }),
    );
  }
  return withDb(() => paymentsByQuote(deps.db, ctx.id));
}

export async function verifyPayment(
  deps: PaymentDeps,
  reference: string,
): Promise<PaymentStatusDto> {
  const ctx = await loadQuote(deps, reference);
  const payments = await settleByReference(deps, ctx);
  const fresh = payments.length > 0 ? await loadQuote(deps, reference) : ctx;
  const base = { reference, invoiceStatus: fresh.invoice.status };

  const settled = payments.find((p) => p.status === "finalized") ?? payments[0];
  if (settled) {
    await deps.kv.delete(inflightKey(ctx.invoice.id));
    return {
      ...base,
      status: settled.status === "finalized" ? "paid" : "review",
      reason: settled.reviewReason,
      signature: settled.signature,
      explorerUrl: explorerUrl(settled.signature, settled.network),
      receivedUsdc: usdcBaseUnitsToDecimalString(BigInt(settled.tokenAmountBaseUnits)),
    };
  }

  const none = { signature: null, explorerUrl: null, receivedUsdc: null, reason: null };
  const intent = await deps.kv.get<Intent>(intentKey(reference), "json");
  if (intent?.signature) {
    const sigInfo = {
      signature: intent.signature,
      explorerUrl: explorerUrl(intent.signature, ctx.network),
    };
    const { value } = await deps.rpc.getSignatureStatuses([toSignature(intent.signature)]).send();
    const st = value[0];
    if (st?.err) {
      await deps.kv.delete(inflightKey(ctx.invoice.id));
      return { ...base, ...none, ...sigInfo, status: "failed", reason: "transaction_failed" };
    }
    // Seen but not finalized yet, or not seen yet: still pending until the blockhash window ends
    // (the inflight marker expires after INFLIGHT_TTL_SECONDS).
    if (st || (await deps.kv.get(inflightKey(ctx.invoice.id)))) {
      return { ...base, ...none, ...sigInfo, status: "pending" };
    }
    return { ...base, ...none, ...sigInfo, status: "failed", reason: "not_confirmed" };
  }
  if (now(deps).getTime() >= Date.parse(ctx.expiresAt))
    return { ...base, ...none, status: "expired" };
  return { ...base, ...none, status: "awaiting_payment" };
}

export function paymentDepsFromEnv(env: Env, db: NhostClient, market: MarketDeps): PaymentDeps {
  return {
    db,
    market,
    rpc: createRpc(env.SOLANA_RPC_URL),
    kv: env.CACHE,
    privy: { appId: env.PRIVY_APP_ID, appSecret: env.PRIVY_APP_SECRET },
    network: env.SOLANA_NETWORK,
    usdcMint: env.USDC_MINT,
  };
}
