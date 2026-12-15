import { describe, expect, it } from "vitest";
import { explorerUrl } from "./explorer-url";

const SIG = "5h3sig";
const ADDR = "7mqxzxxEtQAZfFurwkP8x4rj1aSBragSaFGTwkAVkM4p";

describe("explorerUrl", () => {
  it("builds Solana Explorer tx and address links on devnet", () => {
    expect(explorerUrl("solana", "tx", SIG, "devnet")).toBe(
      `https://explorer.solana.com/tx/${SIG}?cluster=devnet`,
    );
    expect(explorerUrl("solana", "address", ADDR, "devnet")).toBe(
      `https://explorer.solana.com/address/${ADDR}?cluster=devnet`,
    );
  });

  it("builds Solscan tx and account links on devnet", () => {
    expect(explorerUrl("solscan", "tx", SIG, "devnet")).toBe(
      `https://solscan.io/tx/${SIG}?cluster=devnet`,
    );
    expect(explorerUrl("solscan", "address", ADDR, "devnet")).toBe(
      `https://solscan.io/account/${ADDR}?cluster=devnet`,
    );
  });

  it("omits the cluster parameter on mainnet", () => {
    expect(explorerUrl("solana", "tx", SIG, "mainnet-beta")).toBe(
      `https://explorer.solana.com/tx/${SIG}`,
    );
    expect(explorerUrl("solscan", "address", ADDR, "mainnet-beta")).toBe(
      `https://solscan.io/account/${ADDR}`,
    );
  });
});
