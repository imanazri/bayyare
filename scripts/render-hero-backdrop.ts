// Local-only: renders the landing hero's backdrop (scripts/hero-backdrop/scene.ts, a PS2-style
// pop-up shop with a small crowd) in headless Chrome and saves it as
// public/landing/backdrop/{tablet,phone}.webp. Deterministic (seeded); re-run after changing the scene.
//
//   bun run render:backdrop
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "public", "landing", "backdrop");

const built = await Bun.build({
  entrypoints: [join(import.meta.dir, "hero-backdrop", "scene.ts")],
  target: "browser",
  minify: true,
});
const bundle = built.outputs[0];
if (!built.success || !bundle) {
  for (const log of built.logs) console.error(log);
  process.exit(1);
}
const js = await bundle.text();

const server = Bun.serve({
  port: 0,
  fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === "/scene.js")
      return new Response(js, { headers: { "content-type": "text/javascript" } });
    return new Response(
      '<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module" src="/scene.js"></script>',
      { headers: { "content-type": "text/html" } },
    );
  },
});

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  for (const device of ["tablet", "phone"] as const) {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error(`${device}: ${e.message}`));
    await page.goto(`http://localhost:${server.port}/?device=${device}`);
    const url = await page.waitForFunction(
      () => (window as unknown as { __backdrop?: string }).__backdrop,
      null,
      {
        timeout: 30_000,
      },
    );
    const dataUrl = String(await url.jsonValue());
    const file = join(OUT, `${device}.webp`);
    writeFileSync(file, Buffer.from(dataUrl.replace(/^data:image\/webp;base64,/, ""), "base64"));
    console.log(`${device}: ${file} (${(statSync(file).size / 1024).toFixed(1)} KB)`);
    await page.close();
  }
} finally {
  await browser.close();
  server.stop();
}
