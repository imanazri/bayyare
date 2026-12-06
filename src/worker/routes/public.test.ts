import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness } from "../test/harness";
import { invoiceRow } from "../test/rows";

let h: Awaited<ReturnType<typeof createHarness>>;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => h.restore());

const TOKEN = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v";
const get = (token: string, ip = "203.0.113.7") =>
  exports.default.fetch(`https://x/api/public/invoices/${token}`, {
    headers: { "cf-connecting-ip": ip },
  });

describe("GET /api/public/invoices/:token", () => {
  it("returns a minimal DTO without internal ids, owner or contact details", async () => {
    h.hasura({
      GetPublicInvoice: ({ variables }) => ({
        invoices:
          variables.token === TOKEN
            ? [
                invoiceRow({
                  status: "open",
                  user_id: "owner-uuid-secret",
                  public_token: TOKEN,
                  recipient_wallet: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
                  contact_snapshot: {
                    name: "Cust Co",
                    email: "ap@cust.co",
                    billingAddress: "1 Strasse",
                  },
                  business_snapshot: {
                    businessName: "Alice Studio",
                    billingAddress: null,
                    email: "bill@alice.co",
                    taxId: null,
                  },
                }),
              ]
            : [],
      }),
    });
    const res = await get(TOKEN, "203.0.113.1");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    const text = JSON.stringify(body);
    for (const secret of [
      "owner-uuid-secret",
      "ap@cust.co",
      "1 Strasse",
      invoiceRow().id,
      invoiceRow().contact_id,
      TOKEN,
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(body).toMatchObject({
      invoiceNumber: "INV-0001",
      total: "100.00",
      business: { businessName: "Alice Studio", email: "bill@alice.co" },
      billedTo: { name: "Cust Co" },
      recipientWallet: "GrNg1XM2ctzeE2mXxXCfhcTUbejM8Z4z4wNVTy2FjMEz",
      network: "devnet",
    });
  });

  it("404 for unknown tokens; malformed tokens never reach the database", async () => {
    h.hasura({ GetPublicInvoice: () => ({ invoices: [] }) });
    expect((await get(TOKEN, "203.0.113.2")).status).toBe(404);
    expect((await get("short", "203.0.113.2")).status).toBe(404);
    expect(h.calls.filter((c) => c.op === "GetPublicInvoice")).toHaveLength(1);
  });

  it("rate-limits per client IP", async () => {
    h.hasura({ GetPublicInvoice: () => ({ invoices: [] }) });
    const statuses: number[] = [];
    for (let i = 0; i < 35; i++) statuses.push((await get(TOKEN, "198.51.100.9")).status);
    expect(statuses).toContain(429);
    expect((await get(TOKEN, "198.51.100.10")).status).toBe(404); // other IPs unaffected
  });
});
