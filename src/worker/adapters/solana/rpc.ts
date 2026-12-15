// Solana RPC adapter (@solana/kit) — docs/PLAN.md §10. Provider I/O only.
import {
  createDefaultRpcTransport,
  type createSolanaRpc,
  createSolanaRpcFromTransport,
  type RpcTransport,
} from "@solana/kit";

export type SolanaRpc = ReturnType<typeof createSolanaRpc>;

/** No RPC call may hang a request: a slow node becomes an error (an unknown outcome for sends). */
export const RPC_TIMEOUT_MS = 10_000;

export function createRpc(url: string, timeoutMs = RPC_TIMEOUT_MS): SolanaRpc {
  const base = createDefaultRpcTransport({ url });
  const transport: RpcTransport = (config) => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = config.signal ? AbortSignal.any([config.signal, timeout]) : timeout;
    return base({ ...config, signal });
  };
  return createSolanaRpcFromTransport(transport) as SolanaRpc;
}
