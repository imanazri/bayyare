import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { associatedTokenAddress } from "../adapters/solana/transfer";
import { createHarness } from "../test/harness";
import { MERCHANT_WALLET, REFERENCE, USDC_MINT } from "../test/rows";
import {
  CUSTOMER,
  decodePayTransaction,
  JUP_POOL,
  ORCA_PROGRAM,
  payRequestRow,
  swapRpc,
  TOKEN_PROGRAM,
  u64At,
  whirlpoolAccount,
} from "../test/swap-fakes";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = (method: "GET" | "POST" | "OPTIONS", body?: unknown, reference = REFERENCE) =>
  exports.default.fetch(`https://shop.test/api/pay/${reference}`, {
    method,
    headers: { "content-type": "application/json", origin: "https://wallet.test" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Hasura answers the reference lookup with `row` (or nothing). */
function request(row: ReturnType<typeof payRequestRow> | null = payRequestRow()) {
  h.hasura({
    PayRequestByReference: ({ variables }) => ({
      payment_requests: row && variables.reference === REFERENCE ? [row] : [],
    }),
  });
}

/** N: RM 9.00 at 4.4 MYR per USDC (rows.ts requestRow). */
const N = 2_045_455n;

/** A direct USDC request: no swap token, so the wallet gets a plain transfer. */
const DIRECT_USDC = payRequestRow({
  pay_token: null,
  pay_mint: null,
  pay_decimals: null,
  pay_estimate_base_units: null,
  pay_price_usd: null,
  pay_price_at: null,
});
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

describe("GET /api/pay/:reference", () => {
  it("names the shop for the wallet, with CORS and no caching", async () => {
    request();
    const res = await call("GET");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      label: "Kedai Kopi",
      icon: "https://shop.test/apple-touch-icon.png",
    });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers the CORS preflight", async () => {
    const res = await call("OPTIONS");
    expect(res.status).toBeLessThan(300);
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("404s an unknown reference and a malformed one", async () => {
    request(null);
    const unknown = await call("GET");
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({
      message: "Payment request not found",
      error: { code: "not_found" },
    });
    expect((await call("GET", undefined, "not-a-reference")).status).toBe(404);
  });

  it("names the shop for a direct (non-swap) request too", async () => {
    request(DIRECT_USDC);
    expect(await (await call("GET")).json()).toMatchObject({ label: "Kedai Kopi" });
  });

  it("410s an expired or superseded request, and a sale no longer awaiting payment", async () => {
    for (const row of [
      payRequestRow({ expires_at: new Date(Date.now() - 1000).toISOString() }),
      payRequestRow({ status: "superseded" }),
      payRequestRow({}, { status: "paid" }),
    ]) {
      request(row);
      const res = await call("GET");
      expect(res.status).toBe(410);
      expect(await res.json()).toMatchObject({ error: { code: "request_expired" } });
    }
  });
});

describe("POST /api/pay/:reference", () => {
  it("builds one transaction: swap the token, then pay the merchant exactly N with the reference", async () => {
    request();
    h.rpc(swapRpc());
    const res = await call("POST", { account: CUSTOMER });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transaction: string; message: string };
    // N × 1.0001 / 0.5 × 1.015 (slippage + buffer) = 4.152688877… → 4.152689 JUP, rounded up
    expect(body.message).toBe(
      "Order S-0042 · 9.00 MYR · pay 4.152689 JUP → 2.045455 USDC to Kedai Kopi",
    );

    const tx = decodePayTransaction(body.transaction);
    expect(tx.feePayer).toBe(CUSTOMER);
    expect(tx.signers).toEqual([CUSTOMER]); // the customer is the only signer
    expect(tx.lookups).toEqual([]);

    const swap = tx.instructions.find((ix) => ix.program === ORCA_PROGRAM);
    expect(swap).toBeDefined();
    expect(swap?.accounts).toContain(JUP_POOL);
    // swap_v2: discriminator (8), amount, other_amount_threshold (minimum out)
    expect(u64At(swap?.data ?? new Uint8Array(), 8)).toBe(4_152_689n);
    expect(u64At(swap?.data ?? new Uint8Array(), 16)).toBe(N);

    const transfers = tx.instructions.filter(
      (ix) => ix.program === TOKEN_PROGRAM && ix.data[0] === 12, // TransferChecked
    );
    expect(transfers).toHaveLength(1);
    const pay = transfers[0];
    const merchantUsdc = await associatedTokenAddress(MERCHANT_WALLET, USDC_MINT);
    const customerUsdc = await associatedTokenAddress(CUSTOMER, USDC_MINT);
    expect(pay?.accounts).toEqual([customerUsdc, USDC_MINT, merchantUsdc, CUSTOMER, REFERENCE]);
    expect(u64At(pay?.data ?? new Uint8Array(), 1)).toBe(N);
    expect(pay?.data[9]).toBe(6);
    expect(tx.isReadonlyStatic(REFERENCE)).toBe(true);

    // Swap before the payment, so a short swap fails the whole transaction.
    expect(tx.instructions.indexOf(swap as never)).toBeLessThan(
      tx.instructions.indexOf(pay as never),
    );
    expect(h.calls.find((c) => c.op === "PayRequestByReference")?.variables).toEqual({
      reference: REFERENCE,
    });
  });

  describe("a direct payment (no swap)", () => {
    it("pays the merchant exactly N USDC, opening their account, with the reference", async () => {
      request(DIRECT_USDC);
      h.rpc(swapRpc());
      const res = await call("POST", { account: CUSTOMER });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { transaction: string; message: string };
      expect(body.message).toBe("Order S-0042 · 9.00 MYR · pay 2.045455 USDC to Kedai Kopi");

      const tx = decodePayTransaction(body.transaction);
      expect(tx.feePayer).toBe(CUSTOMER);
      expect(tx.signers).toEqual([CUSTOMER]);
      expect(tx.instructions.map((ix) => ix.program)).toEqual([ATA_PROGRAM, TOKEN_PROGRAM]);
      const merchantUsdc = await associatedTokenAddress(MERCHANT_WALLET, USDC_MINT);
      const customerUsdc = await associatedTokenAddress(CUSTOMER, USDC_MINT);
      // Create the merchant's USDC account (idempotent: data [1]), paid by the customer.
      const create = tx.instructions[0];
      expect(create?.data[0]).toBe(1);
      expect(create?.accounts.slice(0, 4)).toEqual([
        CUSTOMER,
        merchantUsdc,
        MERCHANT_WALLET,
        USDC_MINT,
      ]);
      // Then TransferChecked (12) exactly N at 6 decimals, last, carrying the reference.
      const pay = tx.instructions[1];
      expect(pay?.data[0]).toBe(12);
      expect(pay?.accounts).toEqual([customerUsdc, USDC_MINT, merchantUsdc, CUSTOMER, REFERENCE]);
      expect(u64At(pay?.data ?? new Uint8Array(), 1)).toBe(N);
      expect(pay?.data[9]).toBe(6);
      expect(tx.isReadonlyStatic(REFERENCE)).toBe(true);
      // Only a blockhash: no prices, no pools.
      expect(h.rpcCalls.map((c) => c.method)).toEqual(["getLatestBlockhash"]);
    });

    it("pays SOL with a system transfer carrying the reference", async () => {
      request(
        payRequestRow({
          asset: "SOL",
          mint: null,
          decimals: 9,
          amount_base_units: "34430004",
          pay_token: null,
          pay_mint: null,
          pay_decimals: null,
          pay_estimate_base_units: null,
          pay_price_usd: null,
          pay_price_at: null,
        }),
      );
      h.rpc(swapRpc());
      const res = await call("POST", { account: CUSTOMER });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { transaction: string; message: string };
      expect(body.message).toBe("Order S-0042 · 9.00 MYR · pay 0.034430004 SOL to Kedai Kopi");
      const tx = decodePayTransaction(body.transaction);
      expect(tx.instructions).toHaveLength(1);
      const pay = tx.instructions[0];
      expect(pay?.program).toBe(SYSTEM_PROGRAM);
      expect(pay?.accounts).toEqual([CUSTOMER, MERCHANT_WALLET, REFERENCE]);
      // Transfer (2) of 34,430,004 lamports.
      expect(pay?.data[0]).toBe(2);
      expect(u64At(pay?.data ?? new Uint8Array(), 4)).toBe(34_430_004n);
      expect(tx.isReadonlyStatic(REFERENCE)).toBe(true);
    });

    it("rejects the shop's own wallet and won't build once expired", async () => {
      request(DIRECT_USDC);
      h.rpc(swapRpc());
      expect((await call("POST", { account: MERCHANT_WALLET })).status).toBe(400);
      request({ ...DIRECT_USDC, expires_at: new Date(Date.now() - 1000).toISOString() });
      expect((await call("POST", { account: CUSTOMER })).status).toBe(410);
      expect(h.rpcCalls).toEqual([]);
    });
  });

  it("rejects a malformed account and the shop's own wallet", async () => {
    request();
    h.rpc(swapRpc());
    expect((await call("POST", { account: "nope" })).status).toBe(400);
    expect((await call("POST", {})).status).toBe(400);
    const own = await call("POST", { account: MERCHANT_WALLET });
    expect(own.status).toBe(400);
    expect(h.rpcCalls).toEqual([]);
  });

  it("won't build for an expired request", async () => {
    request(payRequestRow({ expires_at: new Date(Date.now() - 1000).toISOString() }));
    h.rpc(swapRpc());
    expect((await call("POST", { account: CUSTOMER })).status).toBe(410);
    expect(h.rpcCalls).toEqual([]);
  });

  describe("guards", () => {
    const refused = async (code: string, status = 409) => {
      const res = await call("POST", { account: CUSTOMER });
      expect(res.status).toBe(status);
      const body = (await res.json()) as { message: string; error: { code: string } };
      expect(body.error.code).toBe(code);
      expect(body.message).toBeTruthy(); // wallets show `message`
      return body;
    };

    it("refuses thin liquidity on the real token", async () => {
      request();
      h.rpc(swapRpc());
      const jup = h.market.onchain?.JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN;
      if (jup) jup.reserve = "1999.5";
      await refused("swap_unavailable");
    });

    it("refuses a price that hasn't traded recently, and no price at all", async () => {
      request();
      h.rpc(swapRpc());
      const jup = h.market.onchain?.JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN;
      if (jup) jup.lastTradeAgo = 3600;
      await refused("price_stale", 503);
    });

    it("refuses when CoinGecko is down", async () => {
      request();
      h.rpc(swapRpc());
      h.market.onchain = null;
      await refused("price_unavailable", 503);
    });

    it("refuses a Devnet pool that drifted from the market price", async () => {
      request();
      h.rpc(swapRpc({ pool: whirlpoolAccount({ price: "0.6" }) }));
      const body = await refused("swap_unavailable");
      expect(body.message).toMatch(/re-sync/);
    });

    it("refuses when the pool can't pay out N USDC", async () => {
      request();
      h.rpc(swapRpc({ usdcVault: N - 1n }));
      await refused("swap_unavailable");
    });

    it("refuses a pool too thin to swap this amount without moving its price", async () => {
      request();
      h.rpc(swapRpc({ pool: whirlpoolAccount({ liquidity: 5_000_000n }) }));
      const body = await refused("swap_unavailable");
      expect(body.message).toMatch(/liquidity/);
    });

    it("refuses a missing pool", async () => {
      request();
      h.rpc(swapRpc({ pool: null }));
      await refused("swap_unavailable");
    });

    it("refuses a token this shop no longer routes", async () => {
      request(payRequestRow({ pay_mint: USDC_MINT }));
      h.rpc(swapRpc());
      await refused("swap_unavailable");
    });
  });
});
