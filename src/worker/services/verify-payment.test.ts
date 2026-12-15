import { describe, expect, it } from "vitest";
import {
  type ExpectedSolPayment,
  type ExpectedTokenPayment,
  type ParsedTransaction,
  verifySolPayment,
  verifyTokenPayment,
} from "./verify-payment";

const MINT = "MYRCmint1111111111111111111111111111111111";
const PAYER = "Payer11111111111111111111111111111111111111";
const REF = "Ref1111111111111111111111111111111111111111";
const expected: ExpectedTokenPayment = {
  recipient: "Merchant1111111111111111111111111111111111",
  recipientAta: "MerchAta111111111111111111111111111111111111",
  mint: MINT,
  amountBaseUnits: 1_250_000n,
  reference: REF,
};

// Account order: 0 payer (signer), 1 payerAta, 2 merchantAta, 3 reference
function tx(
  over: {
    err?: unknown;
    keys?: { pubkey: string; signer: boolean }[];
    payerPre?: string;
    payerPost?: string;
    recipPre?: string | null;
    recipPost?: string;
    recipOwner?: string;
    mint?: string;
  } = {},
): ParsedTransaction {
  const mint = over.mint ?? MINT;
  const pre = [
    { accountIndex: 1, mint, owner: PAYER, uiTokenAmount: { amount: over.payerPre ?? "20000000" } },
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
          owner: PAYER,
          uiTokenAmount: { amount: over.payerPost ?? "18750000" },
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
          { pubkey: PAYER, signer: true },
          { pubkey: "PayerAta1111111111111111111111111111111111", signer: false },
          { pubkey: expected.recipientAta, signer: false },
          { pubkey: REF, signer: false },
        ],
      },
    },
  };
}

describe("verifyTokenPayment", () => {
  it("verifies an exact payment and finds the payer (merchant ATA newly created)", () => {
    expect(verifyTokenPayment(tx({ recipPre: null }), expected)).toEqual({
      status: "verified",
      receivedBaseUnits: 1_250_000n,
      payer: PAYER,
    });
  });

  it("uses the balance delta, not the post balance, for an existing ATA", () => {
    expect(
      verifyTokenPayment(tx({ recipPre: "5000000", recipPost: "6250000" }), expected),
    ).toMatchObject({ status: "verified" });
  });

  it("flags underpaid and overpaid for review (never silently accepts)", () => {
    expect(verifyTokenPayment(tx({ recipPost: "1000000" }), expected)).toMatchObject({
      status: "review",
      reason: "underpaid",
      payer: PAYER,
    });
    expect(verifyTokenPayment(tx({ recipPost: "1300000" }), expected)).toMatchObject({
      status: "review",
      reason: "overpaid",
    });
  });

  it.each([
    ["failed transaction", tx({ err: { InstructionError: [1, "Custom"] } }), "transaction_failed"],
    [
      "a look-alike token (wrong mint)",
      tx({ mint: "FakeMYRC111111111111111111111111111111111111" }),
      "wrong_recipient_owner",
    ],
    [
      "credited account owned by someone else",
      tx({ recipOwner: "Attacker111111111111111111111111111111111111" }),
      "wrong_recipient_owner",
    ],
    ["nothing received", tx({ recipPost: "0" }), "recipient_not_credited"],
    ["no signer debited", tx({ payerPost: "20000000" }), "payer_not_found"],
  ])("fails: %s", (_label, transaction, reason) => {
    expect(verifyTokenPayment(transaction, expected)).toEqual({ status: "failed", reason });
  });

  it("fails when the reference is missing or the debited owner didn't sign", () => {
    const base = tx().transaction.message.accountKeys;
    expect(verifyTokenPayment(tx({ keys: base.slice(0, 3) }), expected)).toMatchObject({
      reason: "reference_missing",
    });
    const unsigned = base.map((k) => ({ ...k, signer: false }));
    expect(verifyTokenPayment(tx({ keys: unsigned }), expected)).toMatchObject({
      reason: "payer_not_found",
    });
  });
});

describe("verifySolPayment", () => {
  const SOL: ExpectedSolPayment = {
    recipient: "Merchant1111111111111111111111111111111111",
    lamports: 250_000_000n,
    reference: "Ref1111111111111111111111111111111111111111",
  };
  // Account order: 0 payer (signer, pays the fee), 1 merchant, 2 system program, 3 reference
  const solTx = (
    over: { err?: unknown; recipPre?: bigint; recipPost?: bigint; payerPost?: bigint } = {},
  ): ParsedTransaction => ({
    slot: 1n,
    blockTime: 1_800_000_000n,
    meta: {
      err: over.err ?? null,
      preBalances: [1_000_000_000n, over.recipPre ?? 2_000_000n, 1n, 0n],
      postBalances: [over.payerPost ?? 749_995_000n, over.recipPost ?? 252_000_000n, 1n, 0n],
    },
    transaction: {
      signatures: ["sig"],
      message: {
        accountKeys: [
          { pubkey: PAYER, signer: true },
          { pubkey: SOL.recipient, signer: false },
          { pubkey: "11111111111111111111111111111111", signer: false },
          { pubkey: REF, signer: false },
        ],
      },
    },
  });

  it("verifies an exact SOL payment and finds the payer", () => {
    expect(verifySolPayment(solTx(), SOL)).toEqual({
      status: "verified",
      receivedBaseUnits: 250_000_000n,
      payer: PAYER,
    });
  });

  it("flags a short payment for review", () => {
    expect(verifySolPayment(solTx({ recipPost: 100_000_000n }), SOL)).toMatchObject({
      status: "review",
      reason: "underpaid",
    });
  });

  it("fails a failed transaction, a missing reference, no credit, or no payer", () => {
    expect(verifySolPayment(solTx({ err: { InstructionError: [0, "x"] } }), SOL)).toMatchObject({
      reason: "transaction_failed",
    });
    expect(
      verifySolPayment(solTx(), { ...SOL, reference: "Missing111111111111111111111111111111111" }),
    ).toMatchObject({ reason: "reference_missing" });
    expect(verifySolPayment(solTx({ recipPost: 2_000_000n }), SOL)).toMatchObject({
      reason: "recipient_not_credited",
    });
    expect(verifySolPayment(solTx({ payerPost: 1_000_000_000n }), SOL)).toMatchObject({
      reason: "payer_not_found",
    });
  });

  it("with no reference to check (amount matching), still checks everything else", () => {
    const unmatched = { ...SOL, reference: null };
    expect(verifySolPayment(solTx(), { ...unmatched, lamports: SOL.lamports })).toMatchObject({
      status: "verified",
      payer: PAYER,
    });
    expect(verifySolPayment(solTx({ recipPost: 2_000_000n }), unmatched)).toMatchObject({
      reason: "recipient_not_credited",
    });
    expect(
      verifySolPayment(solTx({ err: { InstructionError: [0, "x"] } }), unmatched),
    ).toMatchObject({ reason: "transaction_failed" });
  });
});
