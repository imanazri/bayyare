import { describe, expect, it, vi } from "vitest";
import { createNhostClient, NhostError } from "./client";

const config = { graphqlUrl: "https://nhost.test/v1/graphql", adminSecret: "s3cret" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("createNhostClient", () => {
  it("POSTs the query + variables with the admin secret header and returns data", async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json({ data: { ok: 1 } }));
    const db = createNhostClient(config, fetchFn);
    await expect(db.request("query Q($a: String!) { x }", { a: "b" })).resolves.toEqual({ ok: 1 });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(config.graphqlUrl);
    expect(new Headers(init?.headers).get("x-hasura-admin-secret")).toBe("s3cret");
    expect(JSON.parse(String(init?.body))).toEqual({
      query: "query Q($a: String!) { x }",
      variables: { a: "b" },
    });
  });

  it("surfaces only Hasura error codes, never raw messages", async () => {
    const db = createNhostClient(config, async () =>
      json({
        errors: [
          {
            message: "row with secret data violates",
            extensions: { code: "constraint-violation" },
          },
        ],
      }),
    );
    const err = await db.request("query { x }").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NhostError);
    expect((err as NhostError).codes).toEqual(["constraint-violation"]);
    expect((err as NhostError).message).not.toContain("secret data");
  });

  it("throws NhostError on HTTP failure, network failure and missing data", async () => {
    await expect(
      createNhostClient(config, async () => new Response("x", { status: 502 })).request("q"),
    ).rejects.toThrow("Nhost HTTP 502");
    await expect(
      createNhostClient(config, async () => {
        throw new TypeError("connect ECONNREFUSED https://secret-host");
      }).request("q"),
    ).rejects.toThrow("Nhost request failed: TypeError");
    await expect(
      createNhostClient(config, async () => json({ data: null })).request("q"),
    ).rejects.toThrow(NhostError);
  });
});
