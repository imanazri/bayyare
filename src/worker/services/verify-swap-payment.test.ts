import { describe, expect, it } from "vitest";
import {
  type ExpectedSwapPayment,
  type ParsedTransaction,
  verifySwapPayment,
} from "./verify-payment";

const USDC = "USDCmint1111111111111111111111111111111111";
const JUP = "JUPmint11111111111111111111111111111111111";
const CUSTOMER = "Customer111111111111111111111111111111111";
const REF = "Ref1111111111111111111111111111111111111111";
const expected: ExpectedSwapPayment = {
  recipient: "Merchant1111111111111111111111111111111111",
  recipientAta: "MerchAta111111111111111111111111111111111111",
  mint: USDC,
  amountBaseUnits: 2_154_365n,
  reference: REF,
  payMint: JUP,
};

// Accounts: 0 customer (fee payer, signer), 1 customer JUP ata, 2 customer USDC ata,
// 3 merchant USDC ata, 4 pool vault (not the customer's), 5 reference.
function swapTx(
  over: {
    feePayerSigner?: boolean;
    merchantPost?: string;
    customerUsdcPre?: string | null;
    customerUsdcPost?: string;
    jupPre?: string;
    jupPost?: string;
    keys?: { pubkey: string; signer: boolean }[];
  } = {},
): ParsedTransaction {
  const pre = [
    {
      accountIndex: 1,
      mint: JUP,
      owner: CUSTOMER,
      uiTokenAmount: { amount: over.jupPre ?? "10000000" },
    },
    {
      accountIndex: 3,
      mint: USDC,
      owner: expected.recipient,
      uiTokenAmount: { amount: "5000000" },
    },
    {
      accountIndex: 4,
      mint: USDC,
      owner: "Pool1111111111111111111111111111111111111111",
      uiTokenAmount: { amount: "90000000" },
    },
  ];
  if (over.customerUsdcPre !== null) {
    pre.push({
      accountIndex: 2,
      mint: USDC,
      owner: CUSTOMER,
      uiTokenAmount: { amount: over.customerUsdcPre ?? "0" },
    });
  }
  return {
    slot: 1,
    blockTime: 1_800_000_000,
    meta: {
      err: null,
      preTokenBalances: pre,
      postTokenBalances: [
        {
          accountIndex: 1,
          mint: JUP,
          owner: CUSTOMER,
          uiTokenAmount: { amount: over.jupPost ?? "5648182" },
        },
        // The customer's USDC nets UP: the swap returned a little more than the transfer took.
        {
          accountIndex: 2,
          mint: USDC,
          owner: CUSTOMER,
          uiTokenAmount: { amount: over.customerUsdcPost ?? "12000" },
        },
        {
          accountIndex: 3,
          mint: USDC,
          owner: expected.recipient,
          uiTokenAmount: { amount: over.merchantPost ?? "7154365" },
        },
        {
          accountIndex: 4,
          mint: USDC,
          owner: "Pool1111111111111111111111111111111111111111",
          uiTokenAmount: { amount: "87833635" },
        },
      ],
    },
    transaction: {
      signatures: ["sig1"],
      message: {
        accountKeys: over.keys ?? [
          { pubkey: CUSTOMER, signer: over.feePayerSigner ?? true },
          { pubkey: "CustJup11111111111111111111111111111111111", signer: false },
          { pubkey: "CustUsdc1111111111111111111111111111111111", signer: false },
          { pubkey: expected.recipientAta, signer: false },
          { pubkey: "Vault111111111111111111111111111111111111", signer: false },
          { pubkey: REF, signer: false },
        ],
      },
    },
  };
}

describe("verifySwapPayment", () => {
  it("verifies an exact USDC credit, the fee payer as payer, and the token they spent", () => {
    // A plain transfer check would miss this payer: their USDC went UP (0 → 12000).
    expect(verifySwapPayment(swapTx(), expected)).toEqual({
      status: "verified",
      receivedBaseUnits: 2_154_365n,
      payer: CUSTOMER,
      paidBaseUnits: 4_351_818n,
    });
  });

  it("sends an underpaid swap to review", () => {
    expect(verifySwapPayment(swapTx({ merchantPost: "7000000" }), expected)).toMatchObject({
      status: "review",
      reason: "underpaid",
      receivedBaseUnits: 2_000_000n,
    });
  });

  it("ignores a transaction without the reference or that never credits the merchant", () => {
    const keys = swapTx().transaction.message.accountKeys.filter((k) => k.pubkey !== REF);
    expect(verifySwapPayment(swapTx({ keys }), expected)).toEqual({
      status: "failed",
      reason: "reference_missing",
    });
    expect(verifySwapPayment(swapTx({ merchantPost: "5000000" }), expected)).toEqual({
      status: "failed",
      reason: "recipient_not_credited",
    });
  });

  it("needs a signing fee payer", () => {
    expect(verifySwapPayment(swapTx({ feePayerSigner: false }), expected)).toEqual({
      status: "failed",
      reason: "payer_not_found",
    });
  });

  it("records no spend when the customer paid with USDC they already had", () => {
    const v = verifySwapPayment(
      swapTx({ jupPost: "10000000", customerUsdcPre: "3000000", customerUsdcPost: "845635" }),
      expected,
    );
    expect(v).toMatchObject({ status: "verified", paidBaseUnits: null });
  });
});
