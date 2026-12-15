// Local-only: photographs the real Sell screens for the landing's 3D till, unzoomed, at tablet and
// phone sizes: the cart, the QR and Paid.
//
//   bun run dev                # in another terminal
//   bun run capture:screens    # writes public/landing/screens/{tablet,phone}-{till,qr,paid}.jpg
//
// It drives /sell with the dev fixtures (?data=demo) in record mode (?record=1): dev chrome is
// hidden, the QR encodes only the site's origin, and the fixture settles the QR sale a few seconds
// after checkout so the flow reaches Paid. No real sale, payment or wallet is involved. The landing
// stamps "Example" on each shot. Re-run whenever the Sell screens change.
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";

const BASE = process.env.RECORD_URL ?? "http://localhost:5173";
const OUT = join(import.meta.dir, "..", "public", "landing", "screens");
const DEBUG = process.env.DEBUG_FULL === "1";

type Device = {
  name: "tablet" | "phone";
  viewport: { width: number; height: number };
  /** Output size: the 3D screen's own aspect (SCREEN in tablet-screens.ts). */
  out: { w: number; h: number };
  mobile: boolean;
};
const DEVICES: Device[] = [
  {
    name: "tablet",
    viewport: { width: 1180, height: 820 },
    out: { w: 1600, h: 1080 },
    mobile: false,
  },
  { name: "phone", viewport: { width: 390, height: 844 }, out: { w: 750, h: 1500 }, mobile: true },
];
const DPR = 3;
/** No zoom: each shot is the app at the full viewport width (user request). */
const ZOOM = 1;

type Box = { x: number; y: number; width: number; height: number };

type Margin = { t: number; r: number; b: number; l: number };
const even = (m: number): Margin => ({ t: m, r: m, b: m, l: m });

/**
 * The zoom: a box at the screen's aspect, `ZOOM` times smaller than the viewport, centred on the
 * `focus` elements (plus a margin) and kept inside the viewport.
 */
async function zoomOn(page: Page, focus: Locator[], device: Device, m: Margin): Promise<Box> {
  const { width: vw, height: vh } = device.viewport;
  if (DEBUG) return { x: 0, y: 0, width: vw, height: vh };
  const boxes = await Promise.all(focus.map((f) => f.boundingBox()));
  let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, 0, 0];
  for (const b of boxes) {
    if (!b) throw new Error(`${device.name}: a focus element has no box on ${page.url()}`);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  [x0, y0, x1, y1] = [x0 - m.l, y0 - m.t, x1 + m.r, y1 + m.b];
  // A fixed, light zoom, centred on the focus: the screen should still read as the app.
  const aspect = device.out.w / device.out.h;
  let width = vw / ZOOM;
  let height = width / aspect;
  if (height > vh) [width, height] = [vh * aspect, vh];
  const x = Math.min(Math.max(0, (x0 + x1) / 2 - width / 2), vw - width);
  const y = Math.min(Math.max(0, (y0 + y1) / 2 - height / 2), vh - height);
  return { x, y, width, height };
}

async function shoot(page: Page, device: Device, screen: string, box: Box) {
  const png = await page.screenshot({ clip: box });
  const out = join(OUT, `${device.name}-${screen}.jpg`);
  const { w, h } = device.out;
  const proc = Bun.spawnSync(
    [
      "ffmpeg",
      "-y",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-vf",
      `scale=${w}:${h}:flags=lanczos`,
      "-q:v",
      "3",
      out,
    ],
    { stdin: png },
  );
  if (proc.exitCode !== 0) throw new Error(`ffmpeg failed: ${proc.stderr.toString()}`);
  console.log(`${device.name}-${screen}: ${Math.round(statSync(out).size / 1024)} kB`);
}

/** The items on the landing's table: an iced latte (with options), a croissant and a kopi O. */
async function fillCart(page: Page) {
  const hold = (ms: number) => page.waitForTimeout(ms);
  const tap = async (name: RegExp) => {
    await page.getByRole("button", { name }).filter({ visible: true }).first().click();
    await hold(500);
  };
  await page.getByRole("button", { name: /^Add Iced latte/ }).waitFor({ timeout: 60_000 });
  await hold(2500); // photos, fonts and live prices settle
  await tap(/^Add Iced latte/);
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Large", { exact: true }).click();
  await dialog.getByText("Oat", { exact: true }).click();
  await dialog.getByRole("button", { name: /^Add ·/ }).click();
  await hold(600);
  await tap(/^Add Croissant/);
  await tap(/^Add Kopi O/);
  await dialog.getByRole("button", { name: /^Add ·/ }).click(); // Hot, the default
  await hold(800);
}

async function capture(device: Device) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: DPR,
    isMobile: device.mobile,
    hasTouch: device.mobile,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(`[${device.name}] page error:`, e.message));
  await page.goto(`${BASE}/sell?data=demo&record=1`, { waitUntil: "load", timeout: 90_000 });
  const hold = (ms: number) => page.waitForTimeout(ms);
  const tap = async (name: RegExp) => {
    await page.getByRole("button", { name }).filter({ visible: true }).first().click();
    await hold(500);
  };
  await fillCart(page);
  const visible = (l: Locator) => l.filter({ visible: true }).first();
  const button = (name: RegExp) => visible(page.getByRole("button", { name }));
  const text = (t: RegExp) => visible(page.getByText(t));

  // Shop: the products and the cart.
  const shop = device.mobile
    ? [text(/^Shop$/), button(/^Add Kopi O/), button(/^Add Iced latte/)]
    : [button(/^Add Iced latte/), button(/^Clear cart$/), text(/^Total$/)];
  await shoot(page, device, "till", await zoomOn(page, shop, device, even(14)));

  if (device.mobile) await tap(/^Open cart/);
  await tap(/Show QR/);
  await hold(2000);
  // The customer's side: the amount and the QR.
  const qr = visible(page.getByRole("img", { name: /QR/i }));
  const qrMargin = device.mobile
    ? { t: 110, r: 16, b: 16, l: 16 }
    : { t: 150, r: 40, b: 40, l: 40 };
  await shoot(page, device, "qr", await zoomOn(page, [qr], device, qrMargin));

  // Paid: the full-screen lime Paid screen (the big word, the amount, New sale).
  await button(/New sale/).waitFor({ timeout: 20_000 });
  await hold(1200);
  const paid = [
    visible(page.locator("p", { hasText: /^Paid$/ })),
    button(/New sale/),
    text(/^View transaction/),
  ];
  await shoot(
    page,
    device,
    "paid",
    await zoomOn(page, paid, device, even(device.mobile ? 18 : 28)),
  );
  await browser.close();
}

// ---------- The features section: one desktop shot per area, at 16:10 ----------
const FEATURES_OUT = join(import.meta.dir, "..", "public", "landing", "features");

async function captureFeatures() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
  });
  page.on("pageerror", (e) => console.error("[features] page error:", e.message));
  const open = async (path: string) => {
    await page.goto(`${BASE}${path}?data=demo&record=1`, { waitUntil: "load", timeout: 90_000 });
    await page.waitForTimeout(4500); // data, photos, charts and fonts settle
  };
  const shot = async (key: string, x: number, y: number, width: number) => {
    const png = await page.screenshot({ clip: { x, y, width, height: width / 1.6 } });
    const out = join(FEATURES_OUT, `${key}.jpg`);
    const ff = ["ffmpeg", "-y", "-loglevel", "error", "-i", "pipe:0"];
    const proc = Bun.spawnSync([...ff, "-vf", "scale=1200:-2:flags=lanczos", "-q:v", "3", out], {
      stdin: png,
    });
    if (proc.exitCode !== 0) throw new Error(`ffmpeg failed: ${proc.stderr.toString()}`);
    console.log(`features/${key}: ${Math.round(statSync(out).size / 1024)} kB`);
  };

  await open("/products");
  await shot("products", 130, 66, 720);
  await open("/sell");
  await fillCart(page);
  await shot("sell", 120, 0, 1160);
  await open("/");
  await shot("overview", 130, 66, 900);
  await open("/export");
  await page
    .getByText(/^This year/)
    .first()
    .click();
  await page.waitForTimeout(600);
  await shot("export", 130, 20, 720);
  await browser.close();
}

const only = process.argv[2];
if (only !== "features") {
  mkdirSync(OUT, { recursive: true });
  for (const d of DEVICES) if (!only || d.name === only) await capture(d);
}
if (!only || only === "features") {
  mkdirSync(FEATURES_OUT, { recursive: true });
  await captureFeatures();
}
