// Settling QR sales: find transfers carrying a payment request's reference, verify each one from
// FINALIZED chain data (recipient, mint, exact amount), value it with a fresh CoinGecko price, and
// record it with settle_sale_payment (one transaction; idempotent per signature). The POS screen
// polls this while the QR is up; the cron catches anything it missed.
//
// Amount matching (docs/decisions.md, 2026-12-15): some wallets (Phantom on Devnet, seen for real)
// pay a transfer request's exact amount but drop the reference. When nothing turns up by reference,
// an unpaid sale's direct request (not a swap: we build those, so they always carry it) also
// accepts a finalized transfer into the merchant's wallet (SOL) or token account (SPL) made after
// the request, of EXACTLY its amount, carrying no other request's reference, not recorded yet,
// and only when no other unpaid request of this merchant asks for the same amount.

import { baseUnitsToDecimalString } from "@shared/money/asset";
import { parseDecimal } from "@shared/money/decimal";
import { formatFiatAmount } from "@shared/money/fiat";
import type { SaleSyncResponse } from "@shared/schemas/sale";
import { address } from "@solana/kit";
import type { NhostClient } from "../adapters/nhost/client";
import {
  amountMatch,
  expirePaymentRequests,
  listRequestsToSync,
  type PaymentRequestRecord,
  settleSalePayment,
} from "../adapters/nhost/sales";
import type { SolanaRpc } from "../adapters/solana/rpc";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import type { AuthedUser } from "../env";
import { withDb } from "./db";
import { getAssetPrices, type MarketDeps } from "./market";
import { getSaleDto, loadOwnSale, type SaleDeps } from "./sales";
import {
  type ParsedTransaction,
  type SwapPaymentVerdict,
  verifySolPayment,
  verifySwapPayment,
  verifyTokenPayment,
} from "./verify-payment";

/** A payment carrying a request's reference still settles this long after the request was made. */
export const SETTLE_WINDOW_MS = 30 * 60 * 1000;
/** Requests the cron scans per run (newest first). */
const CRON_SCAN_LIMIT = 60;
/** Recent transfers into the merchant's wallet or token account that amount matching looks at. */
const AMOUNT_MATCH_SCAN = 20;

/** What syncRequest needs of the request's sale. */
export type SyncSale = { currency: string; ownerUserId: string; status: string };

export type SettlementDeps = {
  db: NhostClient;
  rpc: SolanaRpc;
  market: MarketDeps;
  now: () => number;
};

export type SyncOutcome = "none" | "confirming" | "finalized";

/** The sale's fiat value of a received amount, with a fresh price. Null when there's none. */
async function valueAtSettlement(
  deps: SettlementDeps,
  req: PaymentRequestRecord,
  currency: string,
  received: bigint,
) {
  try {
    const prices = await getAssetPrices(deps.market, currency);
    const p = prices.prices[req.asset];
    if (!p || p.stale) return null;
    const amount = parseDecimal(baseUnitsToDecimalString(received, req.asset)).mul(
      parseDecimal(p.price),
    );
    return {
      currency,
      price: p.price,
      amount: formatFiatAmount(amount, currency),
      at: p.updatedAt,
    };
  } catch (err) {
    console.warn("settlement valuation unavailable:", (err as Error).message);
    return null;
  }
}

/**
 * Settle every finalized transfer for one request that isn't recorded yet. Returns "confirming"
 * when a transfer is visible at `confirmed` but not final yet (the UI says "confirming").
 */
export async function syncRequest(
  deps: SettlementDeps,
  req: PaymentRequestRecord,
  sale: SyncSale,
  knownSignatures: ReadonlySet<string>,
): Promise<SyncOutcome> {
  const reference = address(req.reference);
  const finalized = await deps.rpc
    .getSignaturesForAddress(reference, { commitment: "finalized", limit: 10 })
    .send();
  let settled = false;
  // Oldest first: the first exact payment is the one that pays the sale.
  for (const s of [...finalized].reverse()) {
    if (s.err !== null) continue;
    if (knownSignatures.has(s.signature)) {
      settled = true;
      continue;
    }
    const tx = await deps.rpc
      .getTransaction(s.signature, {
        commitment: "finalized",
        encoding: "jsonParsed",
        maxSupportedTransactionVersion: 0,
      })
      .send();
    if (!tx) continue;
    const parsed = tx as unknown as ParsedTransaction;
    const verdict: SwapPaymentVerdict =
      req.payWith && req.mint
        ? verifySwapPayment(parsed, {
            recipient: req.recipientWallet,
            recipientAta: await associatedTokenAddress(req.recipientWallet, req.mint),
            mint: req.mint,
            amountBaseUnits: req.amountBaseUnits,
            reference: req.reference,
            payMint: req.payWith.mint,
          })
        : req.mint
          ? verifyTokenPayment(parsed, {
              recipient: req.recipientWallet,
              recipientAta: await associatedTokenAddress(req.recipientWallet, req.mint),
              mint: req.mint,
              amountBaseUnits: req.amountBaseUnits,
              reference: req.reference,
            })
          : verifySolPayment(parsed, {
              recipient: req.recipientWallet,
              lamports: req.amountBaseUnits,
              reference: req.reference,
            });
    if (verdict.status === "failed") {
      console.warn(`request ${req.id}: tx ${s.signature} ignored (${verdict.reason})`);
      continue;
    }
    await record(deps, req, sale, s.signature, tx.blockTime ?? s.blockTime, verdict);
    settled = true;
  }
  if (settled) return "finalized";
  if (await settleByAmount(deps, req, sale, knownSignatures)) return "finalized";

  const seen = await deps.rpc
    .getSignaturesForAddress(reference, { commitment: "confirmed", limit: 5 })
    .send();
  return seen.some((s) => s.err === null) ? "confirming" : "none";
}

type Settled = Exclude<SwapPaymentVerdict, { status: "failed" }>;

async function record(
  deps: SettlementDeps,
  req: PaymentRequestRecord,
  sale: SyncSale,
  signature: string,
  blockTime: number | bigint | null | undefined,
  verdict: Settled,
): Promise<void> {
  const value = await valueAtSettlement(deps, req, sale.currency, verdict.receivedBaseUnits);
  await withDb(() =>
    settleSalePayment(deps.db, {
      requestId: req.id,
      signature,
      payer: verdict.payer,
      receivedBaseUnits: verdict.receivedBaseUnits,
      blockTime:
        blockTime === null || blockTime === undefined
          ? null
          : new Date(Number(blockTime) * 1000).toISOString(),
      verdict: verdict.status === "verified" ? "verified" : verdict.reason,
      value,
      paidBaseUnits: verdict.paidBaseUnits ?? null,
    }),
  );
}

/**
 * Amount matching for a wallet that dropped the reference (see the top of this file). Only exact
 * amounts count: an unreferenced under- or overpayment can't be told apart from unrelated money.
 * True when it recorded a payment.
 */
async function settleByAmount(
  deps: SettlementDeps,
  req: PaymentRequestRecord,
  sale: SyncSale,
  knownSignatures: ReadonlySet<string>,
): Promise<boolean> {
  if (req.payWith) return false;
  if (sale.status !== "awaiting_payment" && sale.status !== "expired") return false;
  const createdAt = Date.parse(req.createdAt);
  if (!Number.isFinite(createdAt) || deps.now() - createdAt > SETTLE_WINDOW_MS) return false;

  // SOL lands on the wallet itself; an SPL token on the wallet's associated token account.
  const watched = req.mint
    ? await associatedTokenAddress(req.recipientWallet, req.mint)
    : address(req.recipientWallet);
  const recent = await deps.rpc
    .getSignaturesForAddress(watched, { commitment: "finalized", limit: AMOUNT_MATCH_SCAN })
    .send();
  const createdSec = Math.floor(createdAt / 1000);
  // Oldest first, and only transfers made after the request existed.
  for (const s of [...recent].reverse()) {
    if (s.err !== null || knownSignatures.has(s.signature)) continue;
    if (s.blockTime === null || Number(s.blockTime) < createdSec) continue;
    const tx = await deps.rpc
      .getTransaction(s.signature, {
        commitment: "finalized",
        encoding: "jsonParsed",
        maxSupportedTransactionVersion: 0,
      })
      .send();
    if (!tx) continue;
    const parsed = tx as unknown as ParsedTransaction;
    const verdict = req.mint
      ? verifyTokenPayment(parsed, {
          recipient: req.recipientWallet,
          recipientAta: watched,
          mint: req.mint,
          amountBaseUnits: req.amountBaseUnits,
          reference: null,
        })
      : verifySolPayment(parsed, {
          recipient: req.recipientWallet,
          lamports: req.amountBaseUnits,
          reference: null,
        });
    if (verdict.status !== "verified") continue;

    const match = await withDb(() =>
      amountMatch(deps.db, {
        ownerUserId: sale.ownerUserId,
        recipientWallet: req.recipientWallet,
        asset: req.asset,
        amountBaseUnits: req.amountBaseUnits,
        sinceIso: new Date(deps.now() - SETTLE_WINDOW_MS).toISOString(),
        accountKeys: parsed.transaction.message.accountKeys.map((k) => k.pubkey),
        signature: s.signature,
      }),
    );
    // Another request's payment, already recorded, or not ours alone to claim.
    if (match.referenced || match.recorded) continue;
    if (match.candidateIds.length !== 1 || match.candidateIds[0] !== req.id) {
      console.warn(
        `request ${req.id}: tx ${s.signature} matches more than one request; left alone`,
      );
      continue;
    }
    console.info(`request ${req.id}: tx ${s.signature} settled by amount (no reference)`);
    await record(deps, req, sale, s.signature, tx.blockTime ?? s.blockTime, verdict);
    return true;
  }
  return false;
}

/** POST /api/sales/:id/sync — check the chain for this sale's recent requests, then reload it. */
export async function syncSale(
  deps: SettlementDeps & SaleDeps,
  user: AuthedUser,
  saleId: string,
): Promise<SaleSyncResponse> {
  const sale = await loadOwnSale(deps.db, user, saleId);
  let onChain: SyncOutcome = "none";
  if (sale.channel === "solana_qr") {
    const since = deps.now() - SETTLE_WINDOW_MS;
    const known = new Set(sale.payments.map((p) => p.signature));
    const recent = sale.requests.filter((r) => Date.parse(r.createdAt) >= since);
    for (const req of recent) {
      try {
        const outcome = await syncRequest(deps, req, sale, known);
        if (outcome === "finalized" || (outcome === "confirming" && onChain === "none")) {
          onChain = outcome;
        }
      } catch (err) {
        // The RPC being slow or down must not break the screen; the next poll retries.
        console.warn(`sync of request ${req.id} failed:`, (err as Error).message);
      }
    }
  }
  return { sale: await getSaleDto(deps, user, saleId), onChain };
}

/** Cron: expire stale requests and sales, then settle anything that landed in the window. */
export async function runSalesJobs(deps: SettlementDeps): Promise<void> {
  const nowIso = new Date(deps.now()).toISOString();
  try {
    await withDb(() => expirePaymentRequests(deps.db, nowIso));
  } catch (err) {
    console.warn("expiring payment requests failed:", (err as Error).message);
  }

  const since = new Date(deps.now() - SETTLE_WINDOW_MS).toISOString();
  let requests: Awaited<ReturnType<typeof listRequestsToSync>>;
  try {
    requests = await withDb(() => listRequestsToSync(deps.db, since, CRON_SCAN_LIMIT));
  } catch (err) {
    console.warn("listing payment requests failed:", (err as Error).message);
    return;
  }
  for (const req of requests) {
    // A paid sale only needs its paid request watched (a second payment is flagged).
    if (req.sale.status === "paid" && req.status !== "paid") continue;
    try {
      await syncRequest(deps, req, req.sale, new Set(req.knownSignatures));
    } catch (err) {
      console.warn(`cron sync of request ${req.id} failed:`, (err as Error).message);
    }
  }
}
