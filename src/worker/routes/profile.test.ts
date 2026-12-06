import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness } from "../test/harness";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = async (method: string, body?: unknown, sub?: string) =>
  exports.default.fetch("https://x/api/profile", {
    method,
    headers: { authorization: `Bearer ${await h.token(sub)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const profileRow = (over: Record<string, unknown> = {}) => ({
  id: h.userId("did:privy:alice"),
  privy_user_id: "did:privy:alice",
  wallet_address: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
  email: "a@x.co",
  business_name: "Alice Studio",
  billing_details: { address: "1 Jalan", taxId: "T-1" },
  reporting_currency: "myr",
  ...over,
});

describe("/api/profile", () => {
  it("401 without a token", async () => {
    expect((await exports.default.fetch("https://x/api/profile")).status).toBe(401);
  });

  it("returns the caller's own profile", async () => {
    h.hasura({
      GetAppUser: ({ variables }) => ({
        app_users_by_pk: variables.id === h.userId("did:privy:alice") ? profileRow() : null,
      }),
    });
    const res = await call("GET");
    expect(await res.json()).toEqual({
      businessName: "Alice Studio",
      billingDetails: { address: "1 Jalan", email: null, taxId: "T-1" },
      reportingCurrency: "myr",
      walletAddress: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
      email: "a@x.co",
    });
  });

  it("PATCH writes only profile columns of the session user, merging billing details", async () => {
    h.hasura({
      GetAppUser: () => ({ app_users_by_pk: profileRow() }),
      UpdateProfile: ({ variables }) => ({
        app_users_by_pk: null,
        update_app_users_by_pk: profileRow(variables.set as Record<string, unknown>),
      }),
    });
    const res = await call("PATCH", {
      businessName: "  New Name ",
      reportingCurrency: "EUR",
      billingDetails: { email: "bill@x.co" },
      walletAddress: "attacker", // unknown keys are stripped
      privyUserId: "did:privy:bob",
    });
    expect(res.status).toBe(200);
    const update = h.calls.find((c) => c.op === "UpdateProfile");
    expect(update?.variables).toEqual({
      id: h.userId("did:privy:alice"),
      set: {
        business_name: "New Name",
        reporting_currency: "eur",
        billing_details: { address: "1 Jalan", email: "bill@x.co", taxId: "T-1" },
      },
    });
  });

  it("rejects unsupported or non-fiat reporting currencies", async () => {
    h.hasura({});
    const res = await call("PATCH", { reportingCurrency: "btc" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "unsupported_currency" } });
    expect((await call("PATCH", { reportingCurrency: "euro" })).status).toBe(400);
  });
});
