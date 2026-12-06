// USDC transfer builder — docs/PLAN.md §10, .claude/skills/solana-payments.
// Builds an UNSIGNED v0 transaction the user signs in Privy. The server never signs.
//   1. CreateAssociatedTokenIdempotent for the recipient (no-op if it exists; payer = sender)
//   2. TransferChecked of exactly `amount` base units on `mint`
//   3. `reference` appended to the TransferChecked accounts as read-only, non-signer
//      (Solana Pay convention) so getSignaturesForAddress(reference) finds the payment.
import {
  AccountRole,
  type Address,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  type Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import type { SolanaRpc } from "./rpc";

export async function associatedTokenAddress(owner: string, mint: string): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({
    owner: address(owner),
    mint: address(mint),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return ata;
}

export type BuildTransferInput = {
  sender: string;
  recipient: string;
  mint: string;
  decimals: number;
  amountBaseUnits: bigint;
  reference: string;
};

export type BuiltTransfer = {
  /** Unsigned wire transaction, base64. Fee payer and token authority = sender. */
  transactionBase64: string;
  /** Base64 of the compiled message bytes — what the signature covers. Used to detect tampering. */
  messageBase64: string;
  lastValidBlockHeight: bigint;
  senderAta: Address;
  recipientAta: Address;
};

export async function buildUsdcTransfer(
  rpc: SolanaRpc,
  input: BuildTransferInput,
): Promise<BuiltTransfer> {
  const sender = createNoopSigner(address(input.sender));
  const mint = address(input.mint);
  const [senderAta, recipientAta] = await Promise.all([
    associatedTokenAddress(input.sender, input.mint),
    associatedTokenAddress(input.recipient, input.mint),
  ]);

  const createAta = getCreateAssociatedTokenIdempotentInstruction({
    payer: sender,
    ata: recipientAta,
    owner: address(input.recipient),
    mint,
  });
  const transfer = getTransferCheckedInstruction({
    source: senderAta,
    mint,
    destination: recipientAta,
    authority: sender,
    amount: input.amountBaseUnits,
    decimals: input.decimals,
  });
  const transferWithReference: Instruction = {
    ...transfer,
    accounts: [
      ...transfer.accounts,
      { address: address(input.reference), role: AccountRole.READONLY },
    ],
  };

  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(sender.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions([createAta, transferWithReference], m),
  );
  const compiled = compileTransaction(message);

  return {
    transactionBase64: getBase64EncodedWireTransaction(compiled),
    messageBase64: bytesToBase64(compiled.messageBytes),
    lastValidBlockHeight: blockhash.lastValidBlockHeight,
    senderAta,
    recipientAta,
  };
}

export function bytesToBase64(bytes: ArrayLike<number> & Iterable<number>): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
