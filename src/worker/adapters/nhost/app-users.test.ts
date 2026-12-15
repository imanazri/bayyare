import { describe, expect, it, vi } from "vitest";
import { ensureAppUser, updateAppUserIdentity } from "./app-users";
import type { NhostClient } from "./client";

const row = {
  id: "11111111-1111-4111-8111-111111111111",
  privy_user_id: "did:privy:alice",
  wallet_address: null,
  email: null,
  business_name: null,
  reporting_currency: "usd",
};
const user = {
  id: row.id,
  privyUserId: "did:privy:alice",
  walletAddress: null,
  email: null,
  businessName: null,
  reportingCurrency: "usd",
  country: null,
  taxEnabled: false,
  taxName: null,
  taxRate: null,
  taxInclusive: false,
  taxRegistrationNo: null,
  storeIcon: null,
  acceptSwapTokens: true,
};

function fakeDb(responses: unknown[]) {
  const request = vi.fn(async (_query: string, _variables?: Record<string, unknown>) =>
    responses.shift(),
  );
  return { db: { request } as unknown as NhostClient, request };
}

describe("ensureAppUser", () => {
  it("returns the existing row without inserting", async () => {
    const { db, request } = fakeDb([{ app_users: [row] }]);
    await expect(ensureAppUser(db, "did:privy:alice")).resolves.toEqual(user);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toEqual([
      expect.stringContaining("FindAppUser"),
      { privyUserId: "did:privy:alice" },
    ]);
  });

  it("inserts on first login", async () => {
    const { db, request } = fakeDb([{ app_users: [] }, { insert_app_users_one: row }]);
    await expect(ensureAppUser(db, "did:privy:alice")).resolves.toEqual(user);
    expect(request.mock.calls[1]?.[0]).toContain("on_conflict");
  });

  it("re-reads when a concurrent request inserted first", async () => {
    const { db, request } = fakeDb([
      { app_users: [] },
      { insert_app_users_one: null },
      { app_users: [row] },
    ]);
    await expect(ensureAppUser(db, "did:privy:alice")).resolves.toEqual(user);
    expect(request).toHaveBeenCalledTimes(3);
  });
});

describe("updateAppUserIdentity", () => {
  it("updates by primary key with variables only", async () => {
    const { db, request } = fakeDb([{ update_app_users_by_pk: { ...row, email: "a@b.co" } }]);
    await expect(
      updateAppUserIdentity(db, row.id, { walletAddress: null, email: "a@b.co" }),
    ).resolves.toMatchObject({ email: "a@b.co" });
    expect(request.mock.calls[0]?.[1]).toEqual({
      id: row.id,
      walletAddress: null,
      email: "a@b.co",
    });
  });
});
