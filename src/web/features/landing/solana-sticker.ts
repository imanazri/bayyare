// A die-cut black vinyl sticker slapped on the table in front of the till: the Solana mark and
// "WE LOVE SOLANA" in white. It lies flat and the camera sees it at a low angle, so the mark and the
// lettering are painted tall (like road markings) to read upright from there. Centred on the
// origin, facing up.
import {
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  NearestMipmapLinearFilter,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import { drawSolanaMark } from "./solana-mark";
import { mulberry32 } from "./stall-props";

type Keep = <T extends { dispose: () => void }>(x: T) => T;

const UI = '"Katagami Text", ui-sans-serif, system-ui, sans-serif';
/** World size on the table (width × depth). */
export const STICKER = { w: 1.5, d: 0.42 } as const;
const FACE = { w: 240, h: 68, r: 12 } as const;
/** How much taller than true the mark and lettering are painted. */
const STRETCH = 2.5;
function paint(ctx: CanvasRenderingContext2D) {
  const { w: W, h: H, r: R } = FACE;
  ctx.clearRect(0, 0, W, H);
  // Black vinyl, with a hard gloss line along the top, a baked shade along the bottom and a
  // faint lighter cut edge.
  ctx.fillStyle = "#08080a";
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, R);
  ctx.fill();
  ctx.fillStyle = "#ffffff16";
  ctx.fillRect(R / 2, 4, W - R, 3);
  ctx.fillStyle = "#00000055";
  ctx.fillRect(R / 2, H - 6, W - R, 3);
  ctx.strokeStyle = "#ffffff30";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1, 1, W - 2, H - 2, R - 1);
  ctx.stroke();
  const rnd = mulberry32(5);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = "#ffffff0d";
    ctx.fillRect(4 + Math.floor(rnd() * (W - 8)), 4 + Math.floor(rnd() * (H - 8)), 2, 1);
  }

  // The mark on the left, filling most of the height.
  const pad = 12;
  const markW = drawSolanaMark(ctx, pad, H / 2, 0.9 * H, STRETCH - 0.4);

  // White lettering to its right, fitted to the room left and stretched like the mark.
  const left = pad + markW + 9;
  const text = "WE LOVE SOLANA";
  ctx.font = `600 30px ${UI}`;
  const size = Math.floor((30 * (W - left - pad)) / ctx.measureText(text).width);
  const stretch = Math.min(STRETCH, (0.6 * H) / (0.72 * size));
  ctx.font = `600 ${size}px ${UI}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.translate(left, H / 2 + 1);
  ctx.scale(1, stretch);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function makeSolanaSticker(keep: Keep) {
  const canvas = document.createElement("canvas");
  canvas.width = FACE.w;
  canvas.height = FACE.h;
  const ctx = canvas.getContext("2d");
  if (ctx) paint(ctx);
  const map = keep(new CanvasTexture(canvas));
  map.colorSpace = SRGBColorSpace;
  map.magFilter = NearestFilter;
  map.minFilter = NearestMipmapLinearFilter;
  const vinyl = keep(
    new MeshStandardMaterial({
      map,
      roughness: 0.55,
      envMapIntensity: 0.3,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const sticker = new Mesh(keep(new PlaneGeometry(STICKER.w, STICKER.d)), vinyl);
  sticker.rotation.x = -Math.PI / 2;
  sticker.position.y = 0.002;
  sticker.receiveShadow = true;
  const ready = document.fonts
    .load(`600 30px ${UI}`)
    .catch(() => [])
    .then(() => {
      if (ctx) paint(ctx);
      map.needsUpdate = true;
    });
  return { sticker, ready };
}
