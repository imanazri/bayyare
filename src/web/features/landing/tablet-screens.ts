// The hero till's screens, drawn with the 2D canvas API in the app's own look: the till (product
// tiles and the cart), the QR sheet, and Paid, laid out for a landscape tablet or a portrait phone.
// Each screen also lists its tap targets (`hitAreas`) in the same logical coordinates, so the scene
// can map a tap on the 3D screen to an action. Product photos are renders of the café's 3D models.
// Example data only: every screen says "Example", and the QR encodes the site's origin, never a
// payment request.
import { money } from "@web/features/commerce/format";
import { type CartQuote, EXAMPLE_PRODUCTS, type ExampleProductId } from "./content";
import type { ScreenName, TillAction } from "./till";

export type Device = "tablet" | "phone";
/** Shared resolution for drawing and raycast hit tests. */
export const SCREEN: Record<Device, { w: number; h: number }> = {
  tablet: { w: 1600, h: 1080 },
  phone: { w: 750, h: 1500 },
};

const UI = '"Katagami Text", ui-sans-serif, system-ui, sans-serif';
const INK = "#0b0b0b";
const LIME = "#dbfa3d";
const MUTED = "#737373";
const HAIR = "#e5e5e5";

export type ScreenAssets = {
  usdc?: HTMLImageElement;
  photos?: Partial<Record<ExampleProductId, HTMLCanvasElement>>;
};
type Box = { x: number; y: number; w: number; h: number };
export type HitArea = Box & { action: TillAction };
export type ScreenView = {
  device: Device;
  screen: ScreenName;
  quote: CartQuote;
  qr: boolean[][];
  network: string;
  /** "Try me": outline everything tappable on the current screen. */
  hint?: boolean;
  assets?: ScreenAssets;
};

// Layouts, shared by drawing and hit-testing.
type Layout = {
  tile: (i: number) => Box;
  photo: { pad: number; h: number };
  showQr: Box;
  clear: Box;
  qrSize: number;
  qrTop: number;
  pay: Box;
  cancel: Box;
  newSale: Box;
};
const TABLET_CART_X = 980;
const LAYOUT: Record<Device, Layout> = {
  tablet: {
    tile: (i) => ({ x: 40 + (i % 3) * 308, y: 156 + Math.floor(i / 3) * 388, w: 284, h: 364 }),
    photo: { pad: 14, h: 216 },
    showQr: { x: TABLET_CART_X + 36, y: 866, w: 508, h: 138 },
    clear: { x: TABLET_CART_X + 368, y: 40, w: 212, h: 130 },
    qrSize: 500,
    qrTop: 150,
    cancel: { x: 800 - 500, y: 930, w: 480, h: 120 },
    pay: { x: 800 + 20, y: 930, w: 480, h: 120 },
    newSale: { x: 800 - 240, y: 900, w: 480, h: 104 },
  },
  phone: {
    tile: (i) => ({ x: 36 + (i % 2) * 349, y: 150 + Math.floor(i / 2) * 284, w: 329, h: 266 }),
    photo: { pad: 14, h: 130 },
    showQr: { x: 60, y: 1322, w: 630, h: 124 },
    clear: { x: 540, y: 1010, w: 180, h: 80 },
    qrSize: 580,
    qrTop: 200,
    pay: { x: 60, y: 1180, w: 630, h: 124 },
    cancel: { x: 60, y: 1330, w: 630, h: 124 },
    newSale: { x: 60, y: 1300, w: 630, h: 130 },
  },
};
const MAX_LINES = 4;

export function hitAreas(view: Pick<ScreenView, "device" | "screen" | "quote">): HitArea[] {
  const L = LAYOUT[view.device];
  if (view.screen === "till") {
    const areas: HitArea[] = EXAMPLE_PRODUCTS.map((p, i) => ({
      ...L.tile(i),
      action: { type: "add", id: p.id },
    }));
    if (view.quote.count > 0) {
      areas.push({ ...L.showQr, action: { type: "showQr" } });
      areas.push({ ...L.clear, action: { type: "clear" } });
    }
    return areas;
  }
  if (view.screen === "qr") {
    return [
      { ...L.cancel, action: { type: "cancel" } },
      { ...L.pay, action: { type: "pay" } },
    ];
  }
  return [{ ...L.newSale, action: { type: "newSale" } }];
}

type Ctx = CanvasRenderingContext2D;

function canvas2d(device: Device): [HTMLCanvasElement, Ctx] {
  const { w, h } = SCREEN[device];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.imageSmoothingQuality = "high";
  return [c, ctx];
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = "left",
) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(s, x, y);
}

function button(
  ctx: Ctx,
  r: Box,
  label: string,
  fill: string,
  ink: string,
  size: number,
  outline?: string,
) {
  ctx.fillStyle = fill;
  rr(ctx, r.x, r.y, r.w, r.h, 22);
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const font = `600 ${size}px ${UI}`;
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.36, font, ink, "center");
}

function exampleTag(ctx: Ctx, w: number, y: number, dark = false) {
  text(ctx, "EXAMPLE", w - 40, y, `600 28px ${UI}`, dark ? "rgba(11,11,11,.55)" : MUTED, "right");
}

/** A product's photo: a render of its 3D model. */
function photo(ctx: Ctx, id: ExampleProductId, b: Box, photos: ScreenAssets["photos"]) {
  const img = photos?.[id];
  if (!img) return;
  ctx.save();
  rr(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.clip();
  const s = Math.max(b.w / img.width, b.h / img.height);
  const w = img.width * s;
  const h = img.height * s;
  ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  ctx.restore();
}

/** The product tiles, with the cart quantity on each. `s` scales the type for the phone. */
function tiles(ctx: Ctx, view: ScreenView, s: number) {
  const L = LAYOUT[view.device];
  const q = view.quote;
  const px = (n: number) => Math.round(n * s);
  EXAMPLE_PRODUCTS.forEach((p, i) => {
    const t = L.tile(i);
    const qty = q.lines.find((l) => l.id === p.id)?.qty ?? 0;
    ctx.fillStyle = "#ffffff";
    rr(ctx, t.x, t.y, t.w, t.h, 22);
    ctx.fill();
    const pad = L.photo.pad;
    photo(
      ctx,
      p.id,
      { x: t.x + pad, y: t.y + pad, w: t.w - 2 * pad, h: L.photo.h },
      view.assets?.photos,
    );
    if (qty > 0) {
      ctx.strokeStyle = LIME;
      ctx.lineWidth = 6;
      rr(ctx, t.x + 3, t.y + 3, t.w - 6, t.h - 6, 20);
      ctx.stroke();
    }
    const ty = t.y + pad + L.photo.h;
    text(ctx, p.name, t.x + 22, ty + px(42), `600 ${px(29)}px ${UI}`, INK);
    text(ctx, money(p.unit, "myr"), t.x + 22, ty + px(78), `500 ${px(25)}px ${UI}`, MUTED);
    if (qty > 0) {
      const r = px(22);
      const cx = t.x + t.w - 22 - r;
      const cy = t.y + 24 + r;
      ctx.fillStyle = LIME;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.stroke();
      text(ctx, String(qty), cx, cy + px(9), `600 ${px(24)}px ${UI}`, INK, "center");
    }
  });
}

function drawTabletTill(view: ScreenView): HTMLCanvasElement {
  const [c, ctx] = canvas2d("tablet");
  const L = LAYOUT.tablet;
  const q = view.quote;
  const { w, h } = SCREEN.tablet;
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(0, 0, w, h);

  text(ctx, "Sell", 40, 111, `600 62px ${UI}`, INK);
  tiles(ctx, view, 1.33);
  text(ctx, "Tap a product to add it", 40, 1002, `500 34px ${UI}`, MUTED);
  // Cart panel
  const px = TABLET_CART_X;
  ctx.fillStyle = "#ffffff";
  rr(ctx, px, 40, 580, 1000, 28);
  ctx.fill();
  text(ctx, "Cart", px + 36, 119, `600 48px ${UI}`, INK);
  exampleTag(ctx, px, 102);
  if (q.count > 0) text(ctx, "Clear", px + 544, 115, `500 36px ${UI}`, MUTED, "right");

  if (q.count === 0) {
    text(ctx, "Empty", px + 290, 470, `500 32px ${UI}`, "#a3a3a3", "center");
  } else {
    let y = 213;
    for (const l of q.lines.slice(0, MAX_LINES)) {
      text(ctx, l.name, px + 36, y, `500 35px ${UI}`, INK);
      text(ctx, `${l.qty} × ${l.unit}`, px + 36, y + 37, `400 30px ${UI}`, MUTED);
      text(ctx, l.total, px + 544, y, `500 35px ${UI}`, INK, "right");
      y += 93;
    }
    const more = q.lines.length - MAX_LINES;
    if (more > 0) {
      text(ctx, `+ ${more} more`, px + 36, y - 15, `400 29px ${UI}`, MUTED);
      y += 35;
    }
    ctx.fillStyle = HAIR;
    ctx.fillRect(px + 36, y - 20, 508, 2);
    y += 35;
    text(ctx, "Subtotal", px + 36, y, `400 32px ${UI}`, MUTED);
    text(ctx, q.subtotal, px + 544, y, `400 32px ${UI}`, MUTED, "right");
    y += 46;
    text(ctx, q.taxLabel, px + 36, y, `400 32px ${UI}`, MUTED);
    text(ctx, q.tax, px + 544, y, `400 32px ${UI}`, MUTED, "right");
    y += 70;
    text(ctx, "Total", px + 36, y, `600 40px ${UI}`, INK);
    text(ctx, q.totalLabel, px + 544, y, `600 48px ${UI}`, INK, "right");
  }

  const on = q.count > 0;
  button(ctx, L.showQr, "Show QR", on ? LIME : "#ededed", on ? INK : "#a3a3a3", 44);
  return c;
}

function drawPhoneTill(view: ScreenView): HTMLCanvasElement {
  const [c, ctx] = canvas2d("phone");
  const L = LAYOUT.phone;
  const q = view.quote;
  const { w, h } = SCREEN.phone;
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(0, 0, w, h);

  text(ctx, "Sell", 42, 100, `600 48px ${UI}`, INK);
  exampleTag(ctx, w, 94);
  tiles(ctx, view, 1.26);

  // Cart sheet at the bottom: the count, the total and Show QR.
  ctx.fillStyle = "#ffffff";
  rr(ctx, 20, 1000, 710, 476, 32);
  ctx.fill();
  const items = `${q.count} ${q.count === 1 ? "item" : "items"}`;
  text(ctx, q.count === 0 ? "Cart" : `Cart · ${items}`, 60, 1066, `600 38px ${UI}`, INK);
  if (q.count > 0) text(ctx, "Clear", 690, 1064, `500 32px ${UI}`, MUTED, "right");
  if (q.count === 0) {
    text(ctx, "Empty", w / 2, 1200, `500 38px ${UI}`, "#a3a3a3", "center");
  } else {
    text(ctx, "Subtotal", 60, 1130, `400 30px ${UI}`, MUTED);
    text(ctx, q.subtotal, 690, 1130, `400 30px ${UI}`, MUTED, "right");
    text(ctx, q.taxLabel, 60, 1178, `400 30px ${UI}`, MUTED);
    text(ctx, q.tax, 690, 1178, `400 30px ${UI}`, MUTED, "right");
    ctx.fillStyle = HAIR;
    ctx.fillRect(60, 1206, 630, 2);
    text(ctx, "Total", 60, 1270, `600 38px ${UI}`, INK);
    text(ctx, q.totalLabel, 690, 1272, `600 52px ${UI}`, INK, "right");
  }
  const on = q.count > 0;
  button(ctx, L.showQr, "Show QR", on ? LIME : "#ededed", on ? INK : "#a3a3a3", 42);
  return c;
}

function drawQr(view: ScreenView): HTMLCanvasElement {
  const { device } = view;
  const [c, ctx] = canvas2d(device);
  const L = LAYOUT[device];
  const phone = device === "phone";
  const { w, h } = SCREEN[device];
  const q = view.quote;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  exampleTag(ctx, w, phone ? 94 : 64);
  const title = `600 ${phone ? 50 : 42}px ${UI}`;
  text(ctx, "Scan to pay", w / 2, phone ? 150 : 104, title, INK, "center");

  const n = view.qr.length;
  const m = Math.floor(L.qrSize / (n + 2));
  const size = m * n;
  const x0 = Math.round(w / 2 - size / 2);
  const y0 = L.qrTop;
  ctx.fillStyle = INK;
  view.qr.forEach((row, r) => {
    row.forEach((dark, col) => {
      if (dark) ctx.fillRect(x0 + col * m, y0 + r * m, m, m);
    });
  });
  // The token's logo in the middle, on a cleared patch (as the real QR does).
  const usdc = view.assets?.usdc;
  if (usdc) {
    const S = Math.round(size * 0.2);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(w / 2, y0 + size / 2, S / 2 + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(usdc, w / 2 - S / 2, y0 + size / 2 - S / 2, S, S);
  }

  const amount = `600 ${phone ? 64 : 56}px ${UI}`;
  text(ctx, q.usdcLabel, w / 2, y0 + size + 92, amount, INK, "center");
  text(
    ctx,
    `${view.network} · ≈ ${q.totalLabel}`,
    w / 2,
    y0 + size + (phone ? 150 : 142),
    `400 ${phone ? 34 : 30}px ${UI}`,
    MUTED,
    "center",
  );
  const label = phone ? 40 : 36;
  button(ctx, L.cancel, "Cancel", "#ffffff", INK, label, "#d4d4d4");
  button(ctx, L.pay, "Customer pays (demo)", LIME, INK, label);
  return c;
}

function drawPaid(view: ScreenView): HTMLCanvasElement {
  const { device } = view;
  const [c, ctx] = canvas2d(device);
  const phone = device === "phone";
  const { w, h } = SCREEN[device];
  const q = view.quote;
  ctx.fillStyle = LIME;
  ctx.fillRect(0, 0, w, h);
  exampleTag(ctx, w, phone ? 94 : 64, true);

  // Check mark disc
  const cy = phone ? 420 : 250;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(w / 2, cy, 100, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = LIME;
  ctx.lineWidth = 20;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(w / 2 - 44, cy + 2);
  ctx.lineTo(w / 2 - 9, cy + 37);
  ctx.lineTo(w / 2 + 49, cy - 34);
  ctx.stroke();

  const top = phone ? 760 : 580;
  text(ctx, "Paid", w / 2, top, `600 ${phone ? 180 : 210}px ${UI}`, INK, "center");
  const amount = `600 ${phone ? 46 : 50}px ${UI}`;
  text(ctx, `${q.usdcLabel} · ${view.network}`, w / 2, top + 100, amount, INK, "center");
  const fiat = `400 ${phone ? 34 : 32}px ${UI}`;
  text(ctx, `≈ ${q.totalLabel}`, w / 2, top + 160, fiat, "rgba(11,11,11,.65)", "center");
  button(ctx, LAYOUT[device].newSale, "New sale", INK, "#ffffff", phone ? 42 : 34);
  return c;
}

export function drawScreen(view: ScreenView): HTMLCanvasElement {
  const c =
    view.screen === "qr"
      ? drawQr(view)
      : view.screen === "paid"
        ? drawPaid(view)
        : view.device === "phone"
          ? drawPhoneTill(view)
          : drawTabletTill(view);
  if (view.hint) {
    // "Try me": ring everything tappable (colour only; nothing moves).
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.strokeStyle = view.screen === "paid" ? INK : "#7fa600";
      ctx.lineWidth = 6;
      ctx.setLineDash([18, 12]);
      for (const a of hitAreas(view)) {
        rr(ctx, a.x - 6, a.y - 6, a.w + 12, a.h + 12, 26);
        ctx.stroke();
      }
    }
  }
  return c;
}

async function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } catch {
    return undefined;
  }
}

/** Fonts plus the USDC logo the QR screen shows; resolves even if some fail. */
export async function loadScreenAssets(): Promise<Pick<ScreenAssets, "usdc">> {
  const [usdc] = await Promise.all([
    loadImage("/tokens/logos/usdc.png"),
    document.fonts.load(`600 40px ${UI}`).catch(() => []),
    document.fonts.load(`500 40px ${UI}`).catch(() => []),
    document.fonts.load(`400 40px ${UI}`).catch(() => []),
  ]);
  return { usdc };
}
