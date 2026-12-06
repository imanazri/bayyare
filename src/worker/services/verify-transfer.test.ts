import { describe, expect, it } from "vitest";
import {
  type ExpectedTransfer,
  type ParsedTransaction,
  verifyUsdcTransfer,
} from "./verify-transfer";

const MINT = "USDCmint1111111111111111111111111111111111";
const SENDER = "Sender1111111111111111111111111111111111111";
const expected: ExpectedTransfer & { sender: string } = {
  sender: SENDER,
  recipient: "Recipient11111111111111111111111111111111111",
  recipientAta: "RecipAta111111111111111111111111111111111111",
  mint: MINT,
  amountBaseUnits: 1_250_000n,
  reference: "Ref1111111111111111111111111111111111111111",
};

// Account order: 0 sender (signer), 1 senderAta, 2 recipientAta, 3 reference
function tx(
  over: {
    err?: unknown;
    keys?: { pubkey: string; signer: boolean }[];
    senderPre?: string;
    senderPost?: string;
    recipPre?: string | null;
    recipPost?: string;
    recipOwner?: string;
    mint?: string;
  } = {},
): ParsedTransaction {
  const mint = over.mint ?? MINT;
  const pre = [
    {
      accountIndex: 1,
      mint,
      owner: expected.sender,
      uiTokenAmount: { amount: over.senderPre ?? "20000000" },
    },
  ];
  if (over.recipPre !== null) {
    pre.push({
      accountIndex: 2,
      mint,
      owner: expected.recipient,
      uiTokenAmount: { amount: over.recipPre ?? "0" },
    });
  }
  return {
    slot: 1,
    blockTime: 1_800_000_000,
    meta: {
      err: over.err ?? null,
      preTokenBalances: pre,
      postTokenBalances: [
        {
          accountIndex: 1,
          mint,
          owner: expected.sender,
          uiTokenAmount: { amount: over.senderPost ?? "18750000" },
        },
        {
          accountIndex: 2,
          mint,
          owner: over.recipOwner ?? expected.recipient,
          uiTokenAmount: { amount: over.recipPost ?? "1250000" },
        },
      ],
    },
    transaction: {
      signatures: ["sig1"],
      message: {
        accountKeys: over.keys ?? [
          { pubkey: expected.sender, signer: true },
          { pubkey: "SenderAta11111111111111111111111111111111111", signer: false },
          { pubkey: expected.recipientAta, signer: false },
          { pubkey: expected.reference, signer: false },
        ],
      },
    },
  };
}

describe("verifyUsdcTransfer", () => {
  it("verifies an exact payment (recipient ATA newly created: no pre balance)", () => {
    expect(verifyUsdcTransfer(tx({ recipPre: null }), expected)).toEqual({
      status: "verified",
      receivedBaseUnits: 1_250_000n,
      payer: SENDER,
    });
  });

  it("accepts any payer when no sender is required (customer paying a receivable)", () => {
    expect(verifyUsdcTransfer(tx(), { ...expected, sender: null })).toEqual({
      status: "verified",
      receivedBaseUnits: 1_250_000n,
      payer: SENDER,
    });
    // ...but the recipient, mint, reference and amount checks still apply.
    expect(
      verifyUsdcTransfer(tx({ recipOwner: "Attacker111111111111111111111111111111111111" }), {
        ...expected,
        sender: null,
      }),
    ).toMatchObject({ status: "failed" });
  });

  it("uses the balance delta, not the post balance, for an existing ATA", () => {
    expect(
      verifyUsdcTransfer(tx({ recipPre: "5000000", recipPost: "6250000" }), expected),
    ).toMatchObject({
      status: "verified",
    });
  });

  it("flags underpaid and overpaid for review (never silently accepts)", () => {
    expect(verifyUsdcTransfer(tx({ recipPost: "1000000" }), expected)).toMatchObject({
      status: "review",
      reason: "underpaid",
    });
    expect(verifyUsdcTransfer(tx({ recipPost: "1300000" }), expected)).toMatchObject({
      status: "review",
      reason: "overpaid",
    });
  });

  it.each([
    ["failed transaction", tx({ err: { InstructionError: [1, "Custom"] } }), "transaction_failed"],
    [
      "wrong mint (fake 'USDC')",
      tx({ mint: "FakeUSDC111111111111111111111111111111111111" }),
      "wrong_recipient_owner",
    ],
    [
      "recipient ATA owned by someone else",
      tx({ recipOwner: "Attacker111111111111111111111111111111111111" }),
      "wrong_recipient_owner",
    ],
    ["nothing received", tx({ recipPost: "0" }), "recipient_not_credited"],
    ["sender not debited", tx({ senderPost: "20000000" }), "sender_not_debited"],
  ])("fails: %s", (_label, transaction, reason) => {
    expect(verifyUsdcTransfer(transaction, expected)).toEqual({ status: "failed", reason });
  });

  it("fails when the reference is missing or the sender didn't sign", () => {
    const base = tx().transaction.message.accountKeys;
    expect(verifyUsdcTransfer(tx({ keys: base.slice(0, 3) }), expected)).toMatchObject({
      reason: "reference_missing",
    });
    const unsigned = base.map((k) => ({ ...k, signer: false }));
    expect(verifyUsdcTransfer(tx({ keys: unsigned }), expected)).toMatchObject({
      reason: "sender_not_signer",
    });
  });
});
