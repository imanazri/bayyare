import { describe, expect, it, vi } from "vitest";
import { getPrivyUser, PrivyApiError } from "./users";

const creds = { appId: "app1", appSecret: "secret1" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("getPrivyUser", () => {
  it("sends Basic auth + privy-app-id and extracts the embedded Solana wallet and email", async () => {
    const fetchFn = vi.fn(async () =>
      json({
        id: "did:privy:u1",
        linked_accounts: [
          { type: "google_oauth", email: "owner@example.com", subject: "123" },
          { type: "wallet", chain_type: "ethereum", wallet_client_type: "privy", address: "0xabc" },
          {
            type: "wallet",
            chain_type: "solana",
            wallet_client_type: "phantom",
            address: "ExternalSol",
          },
          {
            type: "wallet",
            chain_type: "solana",
            wallet_client_type: "privy",
            address: "EmbeddedSol",
          },
        ],
      }),
    );
    const user = await getPrivyUser("did:privy:u1", creds, fetchFn);
    // Embedded wins over a linked external wallet.
    expect(user).toEqual({
      privyUserId: "did:privy:u1",
      solanaWalletAddress: "EmbeddedSol",
      solanaWalletKind: "embedded",
      solanaWalletClient: "privy",
      email: "owner@example.com",
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.privy.io/v1/users/did%3Aprivy%3Au1");
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Basic ${btoa("app1:secret1")}`);
    expect(headers["privy-app-id"]).toBe("app1");
  });

  it("returns null wallet while Privy hasn't created it yet", async () => {
    const user = await getPrivyUser("did:privy:u2", creds, async () =>
      json({ id: "did:privy:u2", linked_accounts: [{ type: "google_oauth", email: "a@b.co" }] }),
    );
    expect(user.solanaWalletAddress).toBeNull();
    expect(user.solanaWalletKind).toBeNull();
  });

  it("uses the external wallet a wallet-login user signed in with", async () => {
    const user = await getPrivyUser("did:privy:u3", creds, async () =>
      json({
        id: "did:privy:u3",
        linked_accounts: [
          {
            type: "wallet",
            chain_type: "ethereum",
            wallet_client_type: "metamask",
            address: "0x1",
          },
          {
            type: "wallet",
            chain_type: "solana",
            wallet_client_type: "phantom",
            connector_type: "solana_adapter",
            address: "PhantomSol",
          },
        ],
      }),
    );
    expect(user).toMatchObject({
      solanaWalletAddress: "PhantomSol",
      solanaWalletKind: "external",
      solanaWalletClient: "phantom",
      email: null,
    });
  });

  it("maps HTTP errors and bad shapes to PrivyApiError", async () => {
    await expect(getPrivyUser("x", creds, async () => json({}, 401))).rejects.toMatchObject({
      status: 401,
    });
    await expect(getPrivyUser("x", creds, async () => json({ nope: true }))).rejects.toBeInstanceOf(
      PrivyApiError,
    );
  });
});
