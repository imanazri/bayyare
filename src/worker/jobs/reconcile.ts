// Periodic reconciliation — docs/PLAN.md §10. Called from scheduled() in ../index.ts.
// Finds open quotes / pending payments, looks up their references on-chain
// (services/payment-verification), and settles via the atomic SQL function.
// Idempotent: safe to run concurrently with POST /api/payments/verify.
export async function reconcilePendingPayments(_env: Env): Promise<void> {
  // TODO(phase 2)
}
