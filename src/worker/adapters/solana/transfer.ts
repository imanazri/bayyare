// Solana address helpers. Provider I/O only. The app never signs a payment: customers' wallets
// build the transfer from a Solana Pay transfer request (services/solana-pay.ts) or sign the
// unsigned transaction we build for a transaction request (services/pay-transaction.ts).
import { type Address, address } from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";

/** The owner's associated token account for `mint` (classic SPL Token program). */
export async function associatedTokenAddress(owner: string, mint: string): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({
    owner: address(owner),
    mint: address(mint),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return ata;
}
