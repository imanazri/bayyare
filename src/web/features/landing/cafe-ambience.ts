// The café's two live touches: condensation sliding down the iced latte, and steam off the hot
// cup's lid. Both are pure functions of time (`update(seconds)`), so a still frame (reduced
// motion, the poster) is just one call. Coordinates are the product models' own (stall-props.ts):
// each group sits at its cup's origin.
import {
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
} from "three";
import { mulberry32 } from "./stall-props";

type Keep = <T extends { dispose: () => void }>(x: T) => T;
export type Ambience = { group: Group; update: (seconds: number) => void };

const TAU = Math.PI * 2;

/** Tileable value-noise fBm, normalised to 0..1, in a square canvas. */
function noiseCanvas(size: number, seed: number): HTMLCanvasElement {
  const rnd = mulberry32(seed);
  const field = new Float32Array(size * size);
  let amp = 1;
  for (const cells of [4, 8, 16, 32]) {
    const lattice = Array.from({ length: cells * cells }, () => rnd());
    const at = (x: number, y: number) =>
      lattice[((y + cells) % cells) * cells + ((x + cells) % cells)] ?? 0;
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = ease(fx - ix);
        const ty = ease(fy - iy);
        const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
        const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
        field[y * size + x] = (field[y * size + x] ?? 0) + amp * (top + (bottom - top) * ty);
      }
    }
    amp /= 2;
  }
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const v of field) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < field.length; i++) {
    const v = Math.round((((field[i] ?? 0) - lo) / (hi - lo || 1)) * 255);
    img.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const STEAM_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform sampler2D uNoise;
varying vec2 vUv;

vec2 turn(vec2 v, float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, s, -s, c) * v;
}

void main() {
  vec3 p = position;
  // Twist the ribbon about its own axis, more as it climbs, and let a slow draft carry the top.
  float twist = texture2D(uNoise, vec2(0.5 + uSeed, uv.y * 0.2 - uTime * 0.005)).r * 3.0;
  p.xz = turn(p.xz, twist * uv.y);
  vec2 draft = vec2(
    texture2D(uNoise, vec2(0.25 + uSeed, uTime * 0.01)).r - 0.5,
    texture2D(uNoise, vec2(0.75 + uSeed, uTime * 0.01)).r - 0.5
  );
  p.xz += draft * uv.y * uv.y * 0.3;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const STEAM_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
uniform vec3 uColor;
uniform sampler2D uNoise;
varying vec2 vUv;

void main() {
  // Snap to a coarse grid, about the size of the props' painted texels.
  vec2 cell = vec2(22.0, 56.0);
  vec2 uv = (floor(vUv * cell) + 0.5) / cell;
  vec2 drift = vec2(uv.x * 0.45 + uSeed, uv.y * 0.3 - uTime * 0.03);
  float puff = smoothstep(0.38, 0.9, texture2D(uNoise, drift).r);
  puff *= smoothstep(0.0, 0.2, uv.x) * smoothstep(1.0, 0.8, uv.x);
  puff *= smoothstep(0.0, 0.14, uv.y) * smoothstep(1.0, 0.45, uv.y);
  // Four flat tones, like the latte's dithered palette.
  puff = floor(puff * 4.0 + 0.5) / 4.0;
  gl_FragColor = vec4(uColor, puff * uOpacity);
}
`;

/** Wisps rising from the hot cup's lid (lid top at y ≈ 0.97, sip hole towards +z). */
export function makeSteam(keep: Keep): Ambience {
  const noise = keep(new CanvasTexture(noiseCanvas(128, 31)));
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.magFilter = LinearFilter;
  const group = new Group();
  const ribbons: ShaderMaterial[] = [];
  for (const [seed, x, width, height, opacity] of [
    [0, 0.03, 0.44, 1.05, 0.34],
    [0.37, -0.05, 0.32, 0.8, 0.24],
  ] as const) {
    const geometry = keep(new PlaneGeometry(width, height, 16, 64));
    geometry.translate(0, height / 2, 0);
    const mat = keep(
      new ShaderMaterial({
        vertexShader: STEAM_VERTEX,
        fragmentShader: STEAM_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uSeed: { value: seed },
          uOpacity: { value: opacity },
          uColor: { value: new Color(0xfffdf6) },
          uNoise: { value: noise },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    const ribbon = new Mesh(geometry, mat);
    ribbon.position.set(x, 0.95, 0.14);
    ribbon.renderOrder = 3;
    group.add(ribbon);
    ribbons.push(mat);
  }
  return {
    group,
    update(seconds) {
      for (const [i, mat] of ribbons.entries()) {
        const time = mat.uniforms.uTime;
        if (time) time.value = seconds + i * 7.3;
      }
    },
  };
}

// The latte's wall (stall-props.ts): a 12-sided frustum from r 0.276 at y 0.026 to r 0.36 at
// y 1.11. Drops ride the flat facets, so they sit on the plastic rather than float off it.
const WALL = { bottom: 0.026, top: 1.11, r0: 0.276, r1: 0.36, sides: 12 } as const;
const WALL_LEAN = Math.atan((WALL.r1 - WALL.r0) / (WALL.top - WALL.bottom));
const FACET = TAU / WALL.sides;
const TEXEL = 0.017;

/** One painted bead: a bright cap, clear body, the coffee showing dark through its lower edge. */
function dropCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 3;
  c.height = 4;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  px(1, 0, "#ffffeecc");
  px(0, 1, "#ffffeedd");
  px(1, 1, "#ffffffff");
  px(2, 1, "#d8efff99");
  px(0, 2, "#e9f6ffaa");
  px(1, 2, "#cfe7ff88");
  px(2, 2, "#46132799");
  px(1, 3, "#461327bb");
  return c;
}

type Drop = { bead: Mesh; trail: Mesh; beadMat: MeshBasicMaterial; trailMat: MeshBasicMaterial };

/** A few beads of condensation that gather, slide down the iced latte in fits and starts, and clear. */
export function makeDrips(keep: Keep): Ambience {
  const map = keep(new CanvasTexture(dropCanvas()));
  map.colorSpace = SRGBColorSpace;
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  const beadGeo = keep(new PlaneGeometry(3 * TEXEL, 4 * TEXEL));
  const trailGeo = keep(new PlaneGeometry(1.4 * TEXEL, 1));
  const group = new Group();
  const drops: Drop[] = [];
  for (let i = 0; i < 3; i++) {
    const beadMat = keep(
      new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }),
    );
    const trailMat = keep(
      new MeshBasicMaterial({
        color: 0xf2fbff,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    const bead = new Mesh(beadGeo, beadMat);
    const trail = new Mesh(trailGeo, trailMat);
    bead.renderOrder = trail.renderOrder = 2;
    bead.rotation.order = trail.rotation.order = "YXZ";
    bead.rotation.x = trail.rotation.x = WALL_LEAN;
    group.add(trail, bead);
    drops.push({ bead, trail, beadMat, trailMat });
  }

  /** The point on the facet under angle `a` (0 = facing +z) at height y, just proud of it. */
  function onWall(mesh: Mesh, a: number, y: number) {
    const centre = (Math.floor(a / FACET) + 0.5) * FACET;
    const r = WALL.r0 + ((y - WALL.bottom) / (WALL.top - WALL.bottom)) * (WALL.r1 - WALL.r0);
    const d = (r * Math.cos(FACET / 2)) / Math.cos(a - centre) + 0.004;
    mesh.position.set(d * Math.sin(a), y, d * Math.cos(a));
    mesh.rotation.y = centre;
  }

  const CYCLE = 18;
  const smooth = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
  };
  return {
    group,
    update(seconds) {
      for (const [i, drop] of drops.entries()) {
        const t = seconds + i * (CYCLE / drops.length) + 2;
        const round = Math.floor(t / CYCLE);
        const u = t - round * CYCLE;
        // Each round, a fresh bead somewhere on the front of the cup (the hot cup hides the right).
        const rnd = mulberry32(1000 * i + round + 7);
        const a = -0.95 + rnd() * 1.2;
        const y0 = 0.56 + rnd() * 0.42;
        const fall = Math.min(y0 - 0.09, 0.28 + rnd() * 0.36);
        const gather = 0.9;
        const hold = 0.8 + rnd() * 1.6;
        const slide = fall / (0.045 + rnd() * 0.025);
        const stops = 2 + Math.floor(rnd() * 3);
        const s = Math.min(1, Math.max(0, (u - gather - hold) / slide));
        // Speed dips to zero `stops` times on the way down: the bead catches, then lets go.
        const travelled = fall * (s - Math.sin(TAU * stops * s) / (TAU * stops));
        const after = u - gather - hold - slide;
        const y = y0 - travelled;

        drop.beadMat.opacity = smooth(u / gather) * (1 - smooth(after / 0.8));
        onWall(drop.bead, a, y);

        drop.trailMat.opacity = travelled > 0.001 ? 0.55 * (1 - smooth(after / 3)) : 0;
        drop.trail.visible = travelled > 0.001;
        const mid = y0 - travelled / 2;
        onWall(drop.trail, a, mid);
        drop.trail.scale.y = Math.max(0.001, travelled);
      }
    },
  };
}
