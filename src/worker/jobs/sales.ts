// Cron Trigger (every minute): expire stale payment requests and settle QR payments by reference,
// so a sale settles even if the merchant closed the POS screen.
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import { createRpc } from "../adapters/solana/rpc";
import { marketDepsFromEnv } from "../services/market";
import { runSalesJobs } from "../services/settlement";

export async function runScheduledSalesJobs(env: Env, scheduledTime: number): Promise<void> {
  await runSalesJobs({
    db: createNhostClient(nhostConfigFromEnv(env)),
    rpc: createRpc(env.SOLANA_RPC_URL),
    market: marketDepsFromEnv(env),
    now: () => scheduledTime,
  });
}
