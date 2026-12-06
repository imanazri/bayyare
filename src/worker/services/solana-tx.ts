// Shared steps for user-signed USDC transfers (payments + wallet transfers):
// pre-sign balance checks, "signed exactly what we prepared" check + broadcast, references.
import {
  address,
  getAddressDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
} from "@solana/kit";
import { getWalletBalances, type SolanaRpc } from "../adapters/solana/rpc";
import { base64ToBytes, bytesToBase64 } from "../adapters/solana/transfer";
import { AppError } from "../middleware/errors";

const FEE_BUFFER_LAMPORTS = 10_000n;
const TOKEN_ACCOUNT_SIZE = 165n;

/**
 * Fresh payment reference: 32 random bytes as a Solana address. It is only ever a read-only,
 * non-signer account key (Solana Pay convention), so it needn't be a keypair or on-curve.
 */
export function newReference(): string {
  return getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)));
}

export function explorerUrl(sig: string, network: string): string {
  const cluster = network === "mainnet" ? "" : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${sig}${cluster}`;
}

/** Throws a clear 400 when the sender can't cover the USDC amount, fee and possible ATA rent. */
export async function assertCanPay(
  rpc: SolanaRpc,
  p: { sender: string; mint: string; amountBaseUnits: bigint; recipientAta: string },
): Promise<{ createsRecipientAccount: boolean }> {
  const [balances, recipientAtaInfo] = await Promise.all([
    getWalletBalances(rpc, p.sender, p.mint),
    rpc
      .getAccountInfo(address(p.recipientAta), { encoding: "base64", commitment: "confirmed" })
      .send(),
  ]);
  const createsRecipientAccount = recipientAtaInfo.value === null;
  const rent = createsRecipientAccount
    ? await rpc.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SIZE).send()
    : 0n;
  if (balances.tokenBaseUnits < p.amountBaseUnits) {
    throw new AppError(400, "insufficient_usdc", "Not enough USDC in your wallet for this payment");
  }
  if (balances.lamports < FEE_BUFFER_LAMPORTS + rent) {
    throw new AppError(
      400,
      "insufficient_sol",
      createsRecipientAccount
        ? "Not enough SOL for the network fee and the recipient's new token account"
        : "Not enough SOL for the network fee",
    );
  }
  return { createsRecipientAccount };
}

/**
 * Rejects anything other than exactly the prepared message signed by `sender`, then broadcasts.
 * Returns the transaction signature. The server never signs.
 */
export async function checkAndBroadcast(
  rpc: SolanaRpc,
  p: { signedTransaction: string; expectedMessageBase64: string; sender: string },
): Promise<string> {
  let tx: ReturnType<ReturnType<typeof getTransactionDecoder>["decode"]>;
  try {
    tx = getTransactionDecoder().decode(base64ToBytes(p.signedTransaction));
  } catch {
    throw new AppError(400, "invalid_transaction", "Signed transaction could not be decoded");
  }
  if (bytesToBase64(tx.messageBytes) !== p.expectedMessageBase64) {
    throw new AppError(
      400,
      "transaction_mismatch",
      "Signed transaction does not match what was prepared",
    );
  }
  if (!tx.signatures[address(p.sender)]) {
    throw new AppError(400, "unsigned", "Transaction is not signed by your wallet");
  }
  const sig = getSignatureFromTransaction(tx);
  try {
    await rpc
      .sendTransaction(p.signedTransaction as never, {
        encoding: "base64",
        preflightCommitment: "confirmed",
        maxRetries: 5n,
      })
      .send();
  } catch (err) {
    // Preflight failures carry the simulation logs; they're public chain data, safe to log.
    const e = err as Error & { context?: Record<string, unknown>; cause?: unknown };
    const cause = e.cause as (Error & { context?: Record<string, unknown> }) | undefined;
    console.warn("sendTransaction failed:", e.message, {
      cause: cause?.message,
      logs: e.context?.logs ?? cause?.context?.logs,
      err: e.context?.err ?? cause?.context?.err ?? cause?.context?.__code,
    });
    throw new AppError(
      502,
      "broadcast_failed",
      "The network rejected the transaction. Nothing was sent.",
    );
  }
  return sig;
}
