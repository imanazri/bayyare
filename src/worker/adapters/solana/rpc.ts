// Solana RPC adapter (@solana/kit) — docs/PLAN.md §10. Provider I/O only.
import { address, createSolanaRpc } from "@solana/kit";

export type SolanaRpc = ReturnType<typeof createSolanaRpc>;

export function createRpc(url: string): SolanaRpc {
  return createSolanaRpc(url);
}

export type WalletBalances = {
  lamports: bigint;
  /** Sum across all token accounts the owner holds for `mint`, in base units. */
  tokenBaseUnits: bigint;
  tokenAccounts: number;
};

/** SOL + one SPL token balance for an owner. `confirmed` is fine for display; settlement uses `finalized`. */
export async function getWalletBalances(
  rpc: SolanaRpc,
  owner: string,
  mint: string,
): Promise<WalletBalances> {
  const ownerAddress = address(owner);
  const [balance, tokens] = await Promise.all([
    rpc.getBalance(ownerAddress, { commitment: "confirmed" }).send(),
    rpc
      .getTokenAccountsByOwner(
        ownerAddress,
        { mint: address(mint) },
        { encoding: "jsonParsed", commitment: "confirmed" },
      )
      .send(),
  ]);

  let tokenBaseUnits = 0n;
  for (const { account } of tokens.value) {
    const amount = (account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } })
      .parsed?.info?.tokenAmount?.amount;
    if (amount !== undefined) tokenBaseUnits += BigInt(amount);
  }
  return { lamports: balance.value, tokenBaseUnits, tokenAccounts: tokens.value.length };
}
