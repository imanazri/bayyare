import { exports } from "cloudflare:workers";
import {
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  type KeyPairSigner,
  partiallySignTransaction,
} from "@solana/kit";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { base64ToBytes } from "../adapters/solana/transfer";

const APP_ID = "test-privy-app-id";
const RPC_URL = "https://solana.test";
const MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

let jwtKey: CryptoKey;
let jwks: { keys: unknown[] };
let sender: KeyPairSigner;
let recipient: KeyPairSigner;
let rpcState: { lamports: number; usdc: string; recipientAtaExists: boolean; sent: string[] };

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  jwtKey = pair.privateKey;
  jwks = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k", alg: "ES256", use: "sig" }] };
  sender = await generateKeyPairSigner();
  recipient = await generateKeyPairSigner();
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const ok = (id: number, result: unknown) => json({ jsonrpc: "2.0", id, result });
const ctx = { context: { slot: 100 } };

const nhostWrites: string[] = [];
let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  rpcState = { lamports: 1_000_000_000, usdc: "20000000", recipientAtaExists: false, sent: [] };
  fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url);
    if (url.hostname === "auth.privy.io") return json(jwks);
    if (req.url === "https://nhost.test/v1/graphql") {
      // requireAuth maps the Privy DID to an app user; transfer history inserts are accepted.
      const { query, variables } = (await req.json()) as {
        query: string;
        variables: { privyUserId?: string };
      };
      if (query.includes("FindAppUser")) {
        return json({
          data: {
            app_users: [
              {
                id: `user-${variables.privyUserId}`,
                privy_user_id: variables.privyUserId,
                wallet_address: null,
                email: null,
                business_name: null,
                billing_details: {},
                reporting_currency: "usd",
              },
            ],
          },
        });
      }
      nhostWrites.push(query);
      return json({ data: { insert_payments_one: { id: "p1" } } });
    }
    if (url.hostname === "api.privy.io") {
      return json({
        id: "did:privy:alice",
        linked_accounts: [
          {
            type: "wallet",
            chain_type: "solana",
            wallet_client_type: "privy",
            address: sender.address,
          },
        ],
      });
    }
    if (req.url.startsWith(RPC_URL)) {
      const { id, method, params } = (await req.json()) as {
        id: number;
        method: string;
        params: unknown[];
      };
      switch (method) {
        case "getLatestBlockhash":
          return ok(id, {
            ...ctx,
            value: {
              blockhash: "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N",
              lastValidBlockHeight: 1000,
            },
          });
        case "getBalance":
          return ok(id, { ...ctx, value: rpcState.lamports });
        case "getTokenAccountsByOwner":
          return ok(id, {
            ...ctx,
            value: [
              {
                pubkey: "Ata1111111111111111111111111111111111111111",
                account: { data: { parsed: { info: { tokenAmount: { amount: rpcState.usdc } } } } },
              },
            ],
          });
        case "getAccountInfo":
          return ok(id, {
            ...ctx,
            value: rpcState.recipientAtaExists
              ? {
                  data: ["", "base64"],
                  executable: false,
                  lamports: 2039280,
                  owner: MINT,
                  rentEpoch: 0,
                  space: 165,
                }
              : null,
          });
        case "getMinimumBalanceForRentExemption":
          return ok(id, 2_039_280);
        case "sendTransaction":
          rpcState.sent.push(params[0] as string);
          return ok(id, "5".repeat(88));
        case "getSignaturesForAddress":
          return ok(id, []);
        case "getSignatureStatuses":
          return ok(id, {
            ...ctx,
            value: [{ slot: 100, confirmations: 1, err: null, confirmationStatus: "confirmed" }],
          });
        case "getBlockHeight":
          return ok(id, 900);
      }
    }
    return new Response("unexpected", { status: 500 });
  });
});
afterEach(() => fetchSpy.mockRestore());

async function auth(sub = "did:privy:alice") {
  const now = Math.floor(Date.now() / 1000);
  const t = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: "k" })
    .setIssuer("privy.io")
    .setAudience(APP_ID)
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + 600)
    .sign(jwtKey);
  return { authorization: `Bearer ${t}`, "content-type": "application/json" };
}
const post = async (path: string, body: unknown, sub?: string) =>
  exports.default.fetch(`https://example.com/api/transfers/${path}`, {
    method: "POST",
    headers: await auth(sub),
    body: JSON.stringify(body),
  });

describe("transfers spike", () => {
  it("prepares an unsigned transfer with a fresh reference and flags recipient account creation", async () => {
    const res = await post("prepare", { recipient: recipient.address, amount: "1.25" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      reference: string;
      transaction: string;
      amountBaseUnits: string;
      createsRecipientAccount: boolean;
    };
    expect(body).toMatchObject({ amountBaseUnits: "1250000", createsRecipientAccount: true });
    const tx = getTransactionDecoder().decode(base64ToBytes(body.transaction));
    expect(Object.keys(tx.signatures)).toEqual([sender.address]); // only the user signs
    expect(tx.signatures[sender.address]).toBeNull(); // unsigned
  });

  it.each([
    ["insufficient USDC", { usdc: "1000000" }, "insufficient_usdc"],
    ["insufficient SOL for fee + new token account", { lamports: 1_000_000 }, "insufficient_sol"],
  ])("rejects %s before the user signs anything", async (_l, state, code) => {
    Object.assign(rpcState, state);
    const res = await post("prepare", { recipient: recipient.address, amount: "1.25" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code } });
  });

  it("rejects sending to yourself, too many decimals, and invalid addresses", async () => {
    expect((await post("prepare", { recipient: sender.address, amount: "1" })).status).toBe(400);
    expect(
      (await post("prepare", { recipient: recipient.address, amount: "1.0000001" })).status,
    ).toBe(400);
    expect((await post("prepare", { recipient: "not-an-address", amount: "1" })).status).toBe(400);
  });

  it("broadcasts only the exact prepared transaction, signed by the user's wallet", async () => {
    const prepared = (await (
      await post("prepare", { recipient: recipient.address, amount: "1.25" })
    ).json()) as { reference: string; transaction: string };
    const unsigned = getTransactionDecoder().decode(base64ToBytes(prepared.transaction));
    const signed = await partiallySignTransaction([sender.keyPair], unsigned);

    const res = await post("submit", {
      reference: prepared.reference,
      signedTransaction: getBase64EncodedWireTransaction(signed),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "pending",
      explorerUrl: expect.stringContaining("cluster=devnet"),
    });
    expect(rpcState.sent).toHaveLength(1);

    // Status: not finalized yet → pending (server checks the chain, not the client's word).
    const status = await post("status", { reference: prepared.reference });
    expect(await status.json()).toMatchObject({ status: "pending" });
  });

  it("refuses a signed transaction that differs from the prepared one", async () => {
    const a = (await (
      await post("prepare", { recipient: recipient.address, amount: "1.25" })
    ).json()) as { reference: string };
    const b = (await (
      await post("prepare", { recipient: recipient.address, amount: "9" })
    ).json()) as { transaction: string };
    const otherSigned = await partiallySignTransaction(
      [sender.keyPair],
      getTransactionDecoder().decode(base64ToBytes(b.transaction)),
    );
    const res = await post("submit", {
      reference: a.reference,
      signedTransaction: getBase64EncodedWireTransaction(otherSigned),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "transaction_mismatch" } });
    expect(rpcState.sent).toHaveLength(0);
  });

  it("refuses an unsigned submission and hides other users' transfers", async () => {
    const prepared = (await (
      await post("prepare", { recipient: recipient.address, amount: "1" })
    ).json()) as { reference: string; transaction: string };
    const unsignedRes = await post("submit", {
      reference: prepared.reference,
      signedTransaction: prepared.transaction,
    });
    expect(await unsignedRes.json()).toMatchObject({ error: { code: "unsigned" } });

    const bob = await post("status", { reference: prepared.reference }, "did:privy:bob");
    expect(bob.status).toBe(404);
  });
});
