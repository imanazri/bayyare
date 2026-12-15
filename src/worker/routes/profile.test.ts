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
  business_name: "Alice's Shop",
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
      businessName: "Alice's Shop",
      baseCurrency: "myr",
      country: null,
      tax: { enabled: false, name: null, rate: null, inclusive: false, registrationNo: null },
      storeIcon: null,
      acceptSwapTokens: true,
      walletAddress: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
      email: "a@x.co",
    });
  });

  it("returns the saved tax with its rate as people write it", async () => {
    h.hasura({
      GetAppUser: () => ({
        app_users_by_pk: profileRow({
          country: "MY",
          tax_enabled: true,
          tax_name: "SST",
          tax_rate: "6.000",
          tax_inclusive: false,
          tax_registration_no: "W10-1808-32000123",
        }),
      }),
    });
    const body = (await (await call("GET")).json()) as Record<string, unknown>;
    expect(body.country).toBe("MY");
    expect(body.tax).toEqual({
      enabled: true,
      name: "SST",
      rate: "6",
      inclusive: false,
      registrationNo: "W10-1808-32000123",
    });
  });

  it("PATCH writes the country and every tax column together", async () => {
    h.hasura({
      UpdateProfile: ({ variables }) => ({
        update_app_users_by_pk: profileRow(variables.set as Record<string, unknown>),
      }),
    });
    const res = await call("PATCH", {
      country: "my",
      tax: { enabled: true, name: " SST ", rate: "6.0", inclusive: false, registrationNo: "" },
    });
    expect(res.status).toBe(200);
    expect(h.calls.find((c) => c.op === "UpdateProfile")?.variables).toEqual({
      id: h.userId("did:privy:alice"),
      set: {
        country: "MY",
        tax_enabled: true,
        tax_name: "SST",
        tax_rate: "6",
        tax_inclusive: false,
        tax_registration_no: null,
      },
    });
  });

  it("PATCH writes the store icon and the other-coins choice", async () => {
    h.hasura({
      UpdateProfile: ({ variables }) => ({
        update_app_users_by_pk: profileRow(variables.set as Record<string, unknown>),
      }),
    });
    const res = await call("PATCH", { storeIcon: "loops-3", acceptSwapTokens: false });
    expect(res.status).toBe(200);
    expect(h.calls.find((c) => c.op === "UpdateProfile")?.variables.set).toEqual({
      store_icon: "loops-3",
      accept_swap_tokens: false,
    });
    expect(await res.json()).toMatchObject({ storeIcon: "loops-3", acceptSwapTokens: false });
  });

  it("reads an icon saved before the patterns (an emoji) as none", async () => {
    h.hasura({ GetAppUser: () => ({ app_users_by_pk: profileRow({ store_icon: "☕" }) }) });
    expect(await (await call("GET")).json()).toMatchObject({ storeIcon: null });
  });

  it("only takes icons from the list", async () => {
    h.hasura({});
    for (const storeIcon of ["x", "<b>", "☕", "loops-999"]) {
      expect((await call("PATCH", { storeIcon })).status).toBe(400);
    }
    expect(h.calls.some((c) => c.op === "UpdateProfile")).toBe(false);
  });

  it("rejects tax switched on without a name or a valid rate, and unknown countries", async () => {
    h.hasura({});
    const on = { enabled: true, inclusive: false, registrationNo: null };
    for (const tax of [
      { ...on, name: "", rate: "6" },
      { ...on, name: "SST", rate: "" },
      { ...on, name: "SST", rate: "0" },
      { ...on, name: "SST", rate: "101" },
      { ...on, name: "SST", rate: "6.0001" },
      { ...on, name: "x".repeat(21), rate: "6" },
    ]) {
      expect((await call("PATCH", { tax })).status).toBe(400);
    }
    expect((await call("PATCH", { country: "ZZ" })).status).toBe(400);
    expect(h.calls.some((c) => c.op === "UpdateProfile")).toBe(false);
    // Off with nothing filled in is fine.
    h.hasura({
      UpdateProfile: ({ variables }) => ({
        update_app_users_by_pk: profileRow(variables.set as Record<string, unknown>),
      }),
    });
    const off = { enabled: false, name: "", rate: "", inclusive: false };
    expect((await call("PATCH", { tax: off })).status).toBe(200);
  });

  it("PATCH writes only profile columns of the session user", async () => {
    h.hasura({
      GetAppUser: () => ({ app_users_by_pk: profileRow() }),
      UpdateProfile: ({ variables }) => ({
        app_users_by_pk: null,
        update_app_users_by_pk: profileRow(variables.set as Record<string, unknown>),
      }),
    });
    const res = await call("PATCH", {
      businessName: "  New Name ",
      baseCurrency: "EUR",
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
      },
    });
  });

  it("rejects unsupported or non-fiat reporting currencies", async () => {
    h.hasura({});
    const res = await call("PATCH", { baseCurrency: "btc" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "unsupported_currency" } });
    expect((await call("PATCH", { baseCurrency: "euro" })).status).toBe(400);
  });
});
