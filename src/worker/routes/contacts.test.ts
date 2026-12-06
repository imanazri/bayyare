import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type HasuraHandler } from "../test/harness";
import { contactRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const call = async (method: string, path: string, body?: unknown, sub = "did:privy:alice") =>
  exports.default.fetch(`https://x/api/contacts${path}`, {
    method,
    headers: { authorization: `Bearer ${await h.token(sub)}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const ID = "c0000000-0000-4000-8000-000000000001";
/** Alice owns contact ID; any other user gets no rows (mirrors the user_id where-clause). */
const ownedBy =
  (owner: string, rows: unknown[]): HasuraHandler =>
  ({ variables }) => ({ contacts: variables.userId === owner ? rows : [] });

describe("/api/contacts", () => {
  it("401 without a token", async () => {
    expect((await exports.default.fetch("https://x/api/contacts")).status).toBe(401);
  });

  it("creates a contact owned by the session user, ignoring any client-sent owner", async () => {
    h.hasura({
      InsertContact: ({ variables }) => ({
        insert_contacts_one: contactRow(variables.object as Record<string, unknown>),
      }),
    });
    const res = await call("POST", "", {
      name: "Supp",
      roles: "supplier",
      email: "",
      walletAddress: "GCX2VZH1TgU2Ym7wPe5ahBsTqMSLrKLj33XfNikiyz8N",
      userId: "someone-else",
      user_id: "someone-else",
    });
    expect(res.status).toBe(201);
    const insert = h.calls.find((c) => c.op === "InsertContact");
    expect(insert?.variables.object).toEqual({
      name: "Supp",
      roles: "supplier",
      email: null,
      wallet_address: "GCX2VZH1TgU2Ym7wPe5ahBsTqMSLrKLj33XfNikiyz8N",
      user_id: h.userId("did:privy:alice"),
    });
  });

  it("400 on invalid input", async () => {
    h.hasura({});
    for (const body of [
      { roles: "customer" },
      { name: "X", roles: "vendor" },
      { name: "X", roles: "customer", walletAddress: "not-a-wallet" },
      { name: "X", roles: "customer", country: "Germany" },
    ]) {
      const res = await call("POST", "", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
    }
    expect(h.calls.filter((c) => c.op === "InsertContact")).toHaveLength(0);
  });

  it("filters by role (customer → customer|both)", async () => {
    h.hasura({ ListContacts: () => ({ contacts: [contactRow()] }) });
    await call("GET", "?role=customer");
    expect(h.calls.find((c) => c.op === "ListContacts")?.variables).toEqual({
      userId: h.userId("did:privy:alice"),
      roles: ["customer", "both"],
    });
  });

  it("another user's contact is not found (read, update, delete)", async () => {
    const alice = h.userId("did:privy:alice");
    h.hasura({
      GetContact: ownedBy(alice, [contactRow()]),
      UpdateContact: ({ variables }) => ({
        update_contacts: { returning: variables.userId === alice ? [contactRow()] : [] },
      }),
      CountContactInvoices: () => ({ invoices_aggregate: { aggregate: { count: 0 } } }),
      DeleteContact: ({ variables }) => ({
        delete_contacts: { affected_rows: variables.userId === alice ? 1 : 0 },
      }),
    });
    expect((await call("GET", `/${ID}`)).status).toBe(200);
    for (const [method, body] of [["GET"], ["PATCH", { name: "pwned" }], ["DELETE"]] as const) {
      const res = await call(method, `/${ID}`, body, "did:privy:bob");
      expect(res.status, method).toBe(404);
    }
  });

  it("409 when deleting a contact used by invoices", async () => {
    h.hasura({ CountContactInvoices: () => ({ invoices_aggregate: { aggregate: { count: 2 } } }) });
    const res = await call("DELETE", `/${ID}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "contact_in_use" } });
  });

  it("400 for a malformed id", async () => {
    h.hasura({});
    expect((await call("GET", "/not-a-uuid")).status).toBe(400);
  });
});
