// Two folded table-tent cards on the counter: "Powered by Privy" and "Powered by CoinGecko".
// Same look as the café props: flat-shaded card stock with a small painted face, nearest-filtered,
// shading baked into the paint. Each is centred on its base at y = 0, its ridge over z = 0.
import {
  BoxGeometry,
  CanvasTexture,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  NearestMipmapLinearFilter,
  SRGBColorSpace,
} from "three";
import privyWordmark from "./assets/privy-wordmark.png";
import { mulberry32 } from "./stall-props";

type Keep = <T extends { dispose: () => void }>(x: T) => T;
type Shadow = (
  parent: Group,
  width: number,
  depth: number,
  opacity: number,
  y?: number,
  x?: number,
  z?: number,
) => void;

const UI = '"Katagami Text", ui-sans-serif, system-ui, sans-serif';
/** World size of one panel, and how far each leans from upright (rad). */
export const SIGN = { w: 0.5, h: 0.25, lean: 0.2 } as const;
// The face is painted small so its texels read like the other props'.
const FACE = { w: 192, h: 96, band: 26 } as const;

function loadImage(src: string) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  return img
    .decode()
    .then(() => img)
    .catch(() => undefined);
}

export function makePoweredSigns(keep: Keep, shadow: Shadow) {
  const matte = (color: number) =>
    keep(
      new MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 1,
        envMapIntensity: 0.34,
      }),
    );
  const stock = matte(0xfff3d6);
  const green = matte(0x005536);

  function paint(ctx: CanvasRenderingContext2D, logo?: HTMLImageElement, logoScale = 1) {
    const { w: W, h: H, band: B } = FACE;
    const rnd = mulberry32(31);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#fff6df";
    ctx.fillRect(0, 0, W, H);
    // Paper fleck, then a soft baked falloff towards the fold and the table.
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = i % 3 ? "#5a361214" : "#ffffffaa";
      ctx.fillRect(Math.floor(rnd() * W), B + Math.floor(rnd() * (H - B)), 2, 1);
    }
    const fall = ctx.createLinearGradient(0, B, 0, H);
    fall.addColorStop(0, "#3b1e0a00");
    fall.addColorStop(0.7, "#3b1e0a08");
    fall.addColorStop(1, "#3b1e0a2a");
    ctx.fillStyle = fall;
    ctx.fillRect(0, B, W, H - B);
    ctx.fillStyle = "#05122d40";
    ctx.fillRect(0, H - 2, W, 2);
    ctx.fillRect(0, B, 1, H - B);
    ctx.fillRect(W - 1, B, 1, H - B);

    // The printed band, like the cup sleeves: deep green with lime lettering.
    ctx.fillStyle = "#005536";
    ctx.fillRect(0, 0, W, B);
    for (let x = 0; x < W; x += 2) {
      ctx.fillStyle = "#00052118";
      ctx.fillRect(x, 0, 1, B);
    }
    ctx.fillStyle = "#fffbc64d";
    ctx.fillRect(0, 1, W, 1);
    ctx.fillStyle = "#05122d77";
    ctx.fillRect(0, B, W, 2);
    ctx.fillStyle = "#daff38";
    ctx.font = `600 13px ${UI}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if ("letterSpacing" in ctx) ctx.letterSpacing = "2px";
    ctx.fillText("POWERED BY", W / 2 + 1, B / 2 + 1);

    if (!logo) return;
    // Fit the logo into the cream panel below the band.
    const boxW = (W - 22) * logoScale;
    const boxH = (H - B - 16) * logoScale;
    const k = Math.min(boxW / logo.naturalWidth, boxH / logo.naturalHeight);
    const lw = Math.round(logo.naturalWidth * k);
    const lh = Math.round(logo.naturalHeight * k);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(logo, Math.round((W - lw) / 2), Math.round(B + 1 + (H - B - lh) / 2), lw, lh);
  }

  function sign(src: string, logoScale: number) {
    const c = document.createElement("canvas");
    c.width = FACE.w;
    c.height = FACE.h;
    const ctx = c.getContext("2d");
    if (ctx) paint(ctx);
    const map = keep(new CanvasTexture(c));
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    map.minFilter = NearestMipmapLinearFilter;
    const face = matte(0xffffff);
    face.map = map;

    const group = new Group();
    const { w, h, lean } = SIGN;
    const geometry = keep(new BoxGeometry(w, h, 0.012));
    function panel(mats: Material[], side: 1 | -1) {
      const m = new Mesh(geometry, mats);
      m.rotation.x = -side * lean;
      m.position.set(0, (h / 2) * Math.cos(lean), side * (h / 2) * Math.sin(lean));
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    // BoxGeometry groups: +x, -x, +y, -y, +z, -z.
    panel([stock, stock, stock, stock, face, stock], 1);
    panel([stock, stock, stock, stock, stock, green], -1);
    shadow(group, w * 1.3, 2 * h * Math.sin(lean) + 0.2, 0.5);

    const ready = Promise.all([
      loadImage(src),
      document.fonts.load(`600 13px ${UI}`).catch(() => []),
    ]).then(([logo]) => {
      if (ctx) paint(ctx, logo, logoScale);
      map.needsUpdate = true;
    });
    return { group, ready };
  }

  const privy = sign(privyWordmark, 0.86);
  const coingecko = sign("/brand/coingecko.svg", 1);
  return {
    privy: privy.group,
    coingecko: coingecko.group,
    ready: Promise.all([privy.ready, coingecko.ready]).then(() => undefined),
  };
}
