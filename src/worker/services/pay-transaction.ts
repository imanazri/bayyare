// Direct payments as Solana Pay TRANSACTION REQUESTS (docs/decisions.md, 2026-12-15): the customer's
// wallet fetches an unsigned transaction we build for it, instead of building one from a transfer
// request URL. A wallet seen on Devnet (Phantom) paid a transfer request but dropped its reference;
// a transaction we build always carries it. Pays exactly the request's amount of its asset into the
// merchant's wallet, with the reference as a read-only key on the transfer, and the transfer last
// (the transfer-request convention, so the same verifier applies). The customer is the only signer
// and fee payer. We hold no keys and no funds and sign nothing.

import { baseUnitsToDecimalString } from "@shared/money/asset";
import { PAY_TOKENS } from "@shared/tokens";
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  type Instruction,
  isAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import {
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import type { PayRequestRecord } from "../adapters/nhost/sales";
import type { SolanaRpc } from "../adapters/solana/rpc";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { AppError } from "../middleware/errors";
import { orderLine } from "./sale-number";
import type { PayTransaction } from "./swap";

const trimZeros = (v: string) => (v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v);

/** The unsigned transfer for `account` (the customer's wallet) to pay a direct request. */
export async function buildTransferTransaction(
  deps: { rpc: SolanaRpc },
  req: PayRequestRecord,
  account: string,
): Promise<PayTransaction> {
  if (req.payWith) throw new AppError(404, "not_found", "Payment request not found");
  if (!isAddress(account)) {
    throw new AppError(400, "invalid_request", "That isn't a Solana account");
  }
  if (account === req.recipientWallet) {
    throw new AppError(400, "invalid_request", "Pay from a different wallet than the shop's");
  }

  const customer = createNoopSigner(address(account));
  const merchant = address(req.recipientWallet);
  const reference = { address: address(req.reference), role: AccountRole.READONLY };
  const instructions: Instruction[] = [];

  if (req.mint) {
    const mint = address(req.mint);
    const [source, destination] = await Promise.all([
      associatedTokenAddress(account, req.mint),
      associatedTokenAddress(req.recipientWallet, req.mint),
    ]);
    // The merchant may never have held this token: open their account (idempotent, the
    // customer pays its rent) so the transfer can't fail on a missing recipient.
    instructions.push(
      getCreateAssociatedTokenIdempotentInstruction({
        payer: customer,
        ata: destination,
        owner: merchant,
        mint,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
      }),
    );
    const transfer = getTransferCheckedInstruction({
      source,
      mint,
      destination,
      authority: customer,
      amount: req.amountBaseUnits,
      decimals: req.decimals,
    });
    instructions.push({ ...transfer, accounts: [...transfer.accounts, reference] });
  } else {
    const transfer = getTransferSolInstruction({
      source: customer,
      destination: merchant,
      amount: req.amountBaseUnits,
    });
    instructions.push({ ...transfer, accounts: [...transfer.accounts, reference] });
  }

  const { value: blockhash } = await deps.rpc
    .getLatestBlockhash({ commitment: "confirmed" })
    .send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayer(customer.address, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
  );
  const transaction = getBase64EncodedWireTransaction(compileTransaction(message));

  const amount = trimZeros(baseUnitsToDecimalString(req.amountBaseUnits, req.asset));
  const shop = req.sale.businessName?.trim() || "Shop";
  const paying = `${amount} ${PAY_TOKENS[req.asset].symbol}`;
  return { transaction, message: `${orderLine(req.sale)} · pay ${paying} to ${shop}` };
}
