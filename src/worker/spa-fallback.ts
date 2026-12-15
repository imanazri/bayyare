// Requests that matched no static asset and aren't /api/* (wrangler.jsonc: not_found_handling
// "none"). App routes like /sell get index.html. A missing file, such as a chunk from another
// deploy, gets a 404 that is never cached. The platform's SPA fallback answered those with
// index.html, and `_headers` made it immutable for a year, so a browser that asked while a deploy
// was spreading kept HTML in place of a script and the app stayed blank.

type AssetFetcher = { fetch(input: Request | string | URL): Promise<Response> };

const FILE_PATH = /\.[a-z0-9]+$/i;

export async function serveNonApi(request: Request, assets: AssetFetcher): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/assets/") || FILE_PATH.test(url.pathname)) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  return assets.fetch(
    new Request(new URL("/", url), { method: request.method, headers: request.headers }),
  );
}
