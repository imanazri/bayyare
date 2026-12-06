// Periodic reconciliation — PLAN §10. Called every minute from scheduled() in ../index.ts.
// Re-checks recent quotes of still-open invoices by reference and settles anything finalized,
// so payments complete even if the payer closed the browser. Idempotent and safe to run
// concurrently with POST /api/payments/verify (settlement is idempotent per signature).
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import { listReconcilableQuotes } from "../adapters/nhost/payments";
import { marketDepsFromEnv } from "../services/market";
import { paymentDepsFromEnv, settleByReference } from "../services/payments";

/** Payments land within ~2 min of a 60 s quote; 30 min also catches late ones for review. */
const WINDOW_MS = 30 * 60 * 1000;
const BATCH = 25;

export async function reconcilePendingPayments(env: Env): Promise<void> {
  const db = createNhostClient(nhostConfigFromEnv(env));
  const deps = paymentDepsFromEnv(env, db, marketDepsFromEnv(env));
  let quotes: Awaited<ReturnType<typeof listReconcilableQuotes>>;
  try {
    quotes = await listReconcilableQuotes(db, new Date(Date.now() - WINDOW_MS), BATCH);
  } catch (err) {
    console.warn("[reconcile] could not load quotes:", (err as Error).message);
    return;
  }
  let settled = 0;
  for (const q of quotes) {
    try {
      settled += (await settleByReference(deps, q)).length;
    } catch (err) {
      console.warn(`[reconcile] ${q.reference}:`, (err as Error).message);
    }
  }
  if (quotes.length > 0)
    console.info(`[reconcile] checked ${quotes.length} quotes, ${settled} payments on record`);
}
