import { describe, expect, it } from "vitest";
import { serveNonApi } from "./spa-fallback";

function fakeAssets() {
  const seen: string[] = [];
  return {
    seen,
    async fetch(input: Request | string | URL) {
      seen.push(input instanceof Request ? input.url : String(input));
      return new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
    },
  };
}

describe("serveNonApi", () => {
  it("serves index.html for app routes", async () => {
    const assets = fakeAssets();
    const res = await serveNonApi(new Request("https://shop.test/sell?x=1"), assets);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<!doctype html>");
    expect(assets.seen).toEqual(["https://shop.test/"]);
  });

  it("returns an uncached 404 for a missing chunk instead of HTML", async () => {
    const assets = fakeAssets();
    const res = await serveNonApi(new Request("https://shop.test/assets/old-AbC123.js"), assets);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toContain("text/plain");
    expect(assets.seen).toEqual([]);
  });

  it("returns 404 for any other missing file", async () => {
    const res = await serveNonApi(new Request("https://shop.test/tokens/nope.svg"), fakeAssets());
    expect(res.status).toBe(404);
  });

  it("rejects non-GET methods on app routes", async () => {
    const res = await serveNonApi(
      new Request("https://shop.test/sell", { method: "POST" }),
      fakeAssets(),
    );
    expect(res.status).toBe(405);
  });
});
