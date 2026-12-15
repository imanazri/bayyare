// Local-only: films the real Sell flow for the landing's 3D till, at tablet and phone sizes.
//
//   bun run dev            # in another terminal
//   bun run record:till    # writes public/landing/till-{tablet,phone}.{mp4,webm}
//
// It drives /sell with the dev fixtures (?data=demo) in record mode (?record=1): dev chrome is
// hidden, every frame carries an "Example" badge, and the fixture settles the QR sale a few
// seconds after checkout, so the flow can reach Paid. No real sale, payment or wallet is involved.
// Frames come from Chrome's screencast (sharp, unlike Playwright's recordVideo) and are encoded
// with ffmpeg as H.264 and VP9. Re-run whenever the Sell screens change.
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.RECORD_URL ?? "http://localhost:5173";
const OUT = join(import.meta.dir, "..", "public", "landing");
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";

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
    viewport: { width: 1200, height: 810 },
    out: { w: 1600, h: 1080 },
    mobile: false,
  },
  { name: "phone", viewport: { width: 375, height: 750 }, out: { w: 750, h: 1500 }, mobile: true },
];
const DPR = 2;

/** A soft lime ring where each tap lands, so viewers can follow the flow. Colour only. */
const TAP_RING = `
addEventListener("pointerdown", (e) => {
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(219,250,61,.55);border:3px solid #0b0b0b;transition:opacity .5s ease-out;opacity:1";
  d.style.left = e.clientX + "px";
  d.style.top = e.clientY + "px";
  document.body.appendChild(d);
  setTimeout(() => { d.style.opacity = "0"; }, 250);
  setTimeout(() => d.remove(), 800);
}, true);`;

async function flow(page: Page, device: Device) {
  const hold = (ms: number) => page.waitForTimeout(ms);
  const tap = async (name: RegExp) => {
    await page.getByRole("button", { name }).filter({ visible: true }).first().click();
    await hold(750);
  };
  await hold(1200);
  // The items on the landing's table: an iced latte (with options), a croissant and a kopi O.
  await tap(/^Add Iced latte/);
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Large", { exact: true }).click();
  await hold(450);
  await dialog.getByText("Oat", { exact: true }).click();
  await hold(550);
  await dialog.getByRole("button", { name: /^Add ·/ }).click();
  await hold(800);
  await tap(/^Add Croissant/);
  await tap(/^Add Kopi O/);
  await dialog.getByRole("button", { name: /^Add ·/ }).click(); // Hot, the default
  await hold(800);
  if (device.mobile) await tap(/^Open cart/);
  await hold(400);
  // Solana QR with USDC is the default; the fixture settles it in record mode.
  await tap(/Show QR/);
  await page.getByRole("button", { name: /New sale/ }).waitFor({ timeout: 20_000 });
  await hold(2600);
  await page
    .getByRole("button", { name: /New sale/ })
    .first()
    .click();
  await hold(1400);
}

async function record(device: Device) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: DPR,
    isMobile: device.mobile,
    hasTouch: device.mobile,
  });
  await context.addInitScript(TAP_RING);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(`[${device.name}] page error:`, e.message));
  await page.goto(`${BASE}/sell?data=demo&record=1`, { waitUntil: "load", timeout: 90_000 });
  await page.getByRole("button", { name: /^Add Iced latte/ }).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2500); // photos, fonts and live prices settle before filming

  const frames: { data: string; t: number }[] = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f) => {
    frames.push({ data: f.data, t: f.metadata.timestamp ?? Date.now() / 1000 });
    void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: device.viewport.width * DPR,
    maxHeight: device.viewport.height * DPR,
    everyNthFrame: 1,
  });
  await flow(page, device);
  const end = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await browser.close();
  if (frames.length < 2) throw new Error(`${device.name}: no frames captured`);

  // Frames arrive only when the page changes: each one lasts until the next.
  const dir = mkdtempSync(join(tmpdir(), `till-${device.name}-`));
  const list: string[] = [];
  frames.forEach((f, i) => {
    const file = join(dir, `f${String(i).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(f.data, "base64"));
    const next = frames[i + 1]?.t ?? end;
    list.push(`file '${file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
  });
  list.push(`file '${join(dir, `f${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
  writeFileSync(join(dir, "list.txt"), list.join("\n"));

  mkdirSync(OUT, { recursive: true });
  const { w, h } = device.out;
  const input = ["-f", "concat", "-safe", "0", "-i", join(dir, "list.txt")];
  const filter = `fps=30,scale=${w}:${h}:flags=lanczos:in_range=pc:out_range=tv,format=yuv420p`;
  // H.264 for Safari and most browsers; VP9 for Chromium builds without proprietary codecs.
  const encodes: [string, string[]][] = [
    ["mp4", ["-c:v", "libx264", "-preset", "slow", "-crf", "24", "-movflags", "+faststart"]],
    [
      "webm",
      ["-c:v", "libvpx-vp9", "-crf", "36", "-b:v", "0", "-row-mt", "1", "-deadline", "good"],
    ],
  ];
  const sizes: string[] = [];
  try {
    for (const [ext, codec] of encodes) {
      const out = join(OUT, `till-${device.name}.${ext}`);
      const args = [FFMPEG, "-y", "-loglevel", "error", ...input, "-vf", filter];
      const proc = Bun.spawnSync([...args, "-color_range", "tv", ...codec, "-an", out]);
      if (proc.exitCode !== 0) throw new Error(`ffmpeg (${ext}) failed: ${proc.stderr.toString()}`);
      sizes.push(`${ext} ${Math.round(statSync(out).size / 1024)} kB`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const seconds = end - (frames[0]?.t ?? end);
  console.log(
    `${device.name}: ${frames.length} frames, ${seconds.toFixed(1)} s → ${sizes.join(", ")}`,
  );
}

const only = process.argv[2];
for (const d of DEVICES) if (!only || d.name === only) await record(d);
