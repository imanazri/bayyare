// Local-only: the landing hero's backdrop, a PS2-style still of a pop-up shop at night seen from the
// till (warm white gallery, angled ceiling joists, clothes racks, a plywood counter, a small crowd with
// blurred faces). Bundled and run in a headless browser by scripts/render-hero-backdrop.ts, which
// saves the result as public/landing/backdrop/{tablet,phone}.webp, plus a flip-book strip of each
// idling shopper's loop (`idle`) and where it sits. Nothing here ships to the app.
//
// The look: a tiny render (vertex snapping, gouraud-ish Lambert, fog), faces blurred, bloom on the
// bulbs, a warm film grade with lifted blacks, muted colour, grain and a 15-bit ordered dither.
// The image's "stage line" (where the till's stage starts) is fixed per device below; HeroBackdrop
// anchors that row to the stage so the crowd always stands just behind the props.
import * as THREE from "three";

type Device = "tablet" | "phone";

/**
 * Per device: the frame of the original mockup (w × h0, the hero at 1280 × 860 or 390 × 844), the
 * rows added above and below it so the still covers taller layouts, the columns added each side
 * (`side`: more of the room for screens wider than 1024, which HeroBackdrop shows at the same scale
 * instead of zooming in), and the camera.
 */
const FRAMES = {
  tablet: {
    w: 448,
    h0: 301,
    top: 90,
    bottom: 24,
    side: 272,
    fov: 64,
    pos: [0.4, 1.55, 5.2],
    yaw: -4,
    pitch: 3,
  },
  phone: {
    w: 234,
    h0: 506,
    top: 60,
    bottom: 20,
    side: 0,
    fov: 62,
    pos: [0.3, 1.55, 9.5],
    yaw: -2,
    pitch: 10,
  },
} as const;

const params = new URLSearchParams(location.search);
const DEVICE: Device = params.get("device") === "phone" ? "phone" : "tablet";
const F = FRAMES[DEVICE];
const IW = F.w + 2 * F.side;
const IH = F.top + F.h0 + F.bottom;

// ---------- helpers ----------
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const R = rng(42);
function pick<T>(a: readonly T[]): T {
  const v = a[Math.floor(R() * a.length)];
  if (v === undefined) throw new Error("empty list");
  return v;
}

/** Snap vertices to a coarse screen grid: the PS2's slight wobble. */
function snap<M extends THREE.Material>(mat: M): M {
  const gx = (IW / 2).toFixed(1);
  const gy = (IH / 2).toFixed(1);
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      vec2 g = vec2(${gx}, ${gy});
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * g + 0.5) / g * gl_Position.w;`,
    );
  };
  return mat;
}
const lam = (o: THREE.MeshLambertMaterialParameters) => snap(new THREE.MeshLambertMaterial(o));
const bas = (o: THREE.MeshBasicMaterialParameters) => snap(new THREE.MeshBasicMaterial(o));

function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no 2d context");
  return [c, g];
}
function tex(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat: [number, number] = [1, 1],
) {
  const [c, g] = canvas2d(w, h);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  return t;
}
function noiseFill(g: CanvasRenderingContext2D, w: number, h: number, base: string, vary: number) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 3; i++) {
    const v = (R() - 0.5) * vary;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.floor(R() * w), Math.floor(R() * h), 1, 1);
  }
}
function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---------- people ----------
/** A head to blur, wherever its pose has put it at bake time. */
type Head = { mesh: THREE.Object3D; r: number; group: THREE.Object3D };
/** Idle motions: a sip from the drink, a look around, a weight shift, a nod and a gesture. */
type IdleKind = "sip" | "look" | "sway" | "nod";
/** `loop` in seconds; `phase` (0–1) staggers people along their loops. */
type Idle = { kind: IdleKind; loop: number; phase: number };
type PersonOpts = {
  x: number;
  z: number;
  ry?: number;
  h?: number;
  top?: string;
  bottom?: string;
  skin?: string;
  hair?: string;
  style?: "short" | "pony" | "long" | "bun";
  dress?: string;
  arms?: "down" | "back" | "drink" | "sleeve";
  idle?: Idle;
};
/** Joint angles in radians: lean sways the body from the feet, the arms swing from the shoulder. */
type Pose = { lean?: number; headYaw?: number; headPitch?: number; armL?: number; armR?: number };
type Rig = { root: THREE.Group; pose: (p: Pose) => void };

/** A low-poly person, jointed at the hips, neck and shoulders so idle frames can pose it. */
function person(scene: THREE.Scene, heads: Head[], o: PersonOpts): Rig {
  const { x, z, ry = 0, h = 1.7, top = "#f2efe8", bottom = "#3b4a66", skin = "#d9a77f" } = o;
  const { hair = "#2a1d14", style = "short", dress, arms = "down" } = o;
  const m = (c: string) => lam({ color: c });
  const cyl = (
    parent: THREE.Object3D,
    rt: number,
    rb: number,
    len: number,
    seg: number,
    mat: THREE.Material,
    p: number[],
    rx = 0,
    rz = 0,
  ) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat);
    c.position.set(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
    c.rotation.set(rx, 0, rz);
    parent.add(c);
    return c;
  };
  const leg = 0.82;
  const g = new THREE.Group();
  if (dress) cyl(g, 0.17, 0.27, 0.95, 7, m(dress), [0, 0.55, 0]);
  else for (const s of [-1, 1]) cyl(g, 0.075, 0.062, leg, 5, m(bottom), [s * 0.095, leg / 2, 0]);
  for (const s of [-1, 1]) box(g, 0.1, 0.07, 0.22, m("#1c1a18"), s * 0.095, 0.035, 0.04);

  // Above the hips. Coordinates below are relative to each joint.
  const torso = new THREE.Group();
  torso.position.y = leg;
  g.add(torso);
  cyl(torso, 0.2, 0.155, 0.6, 7, m(top), [0, 0.3, 0]).scale.z = 0.7;
  const SH = 0.6;
  const shoulders: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.2, SH, 0);
    torso.add(arm);
    shoulders.push(arm);
    const at = (px: number, py: number, pz: number) => [px - s * 0.2, py - SH, pz];
    if (arms === "back")
      cyl(arm, 0.048, 0.042, 0.56, 5, m(skin), at(s * 0.2, 0.34, -0.06), -0.35, s * 0.08);
    else if (arms === "drink" && s > 0) {
      cyl(arm, 0.048, 0.042, 0.3, 5, m(skin), at(s * 0.23, 0.45, 0), 0, s * 0.1);
      cyl(arm, 0.045, 0.04, 0.28, 5, m(skin), at(s * 0.2, 0.36, 0.13), Math.PI / 2.2);
      cyl(arm, 0.035, 0.03, 0.1, 6, m("#f5f1e8"), at(s * 0.19, 0.42, 0.27));
    } else
      cyl(
        arm,
        0.048,
        0.042,
        0.58,
        5,
        m(arms === "sleeve" ? top : skin),
        at(s * 0.235, 0.3, 0),
        0,
        s * 0.1,
      );
  }
  cyl(torso, 0.05, 0.055, 0.08, 5, m(skin), [0, 0.64, 0]);

  const neck = new THREE.Group();
  neck.position.y = 0.66;
  torso.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 5), m(skin));
  head.position.set(0, 0.12, 0);
  head.scale.set(0.95, 1.1, 1);
  neck.add(head);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
    m(hair),
  );
  cap.position.set(0, 0.13, -0.01);
  cap.rotation.x = -0.35;
  neck.add(cap);
  if (style === "pony") cyl(neck, 0.04, 0.02, 0.32, 5, m(hair), [0, 0, -0.12], 0.25);
  if (style === "long") box(neck, 0.24, 0.34, 0.08, m(hair), 0, -0.01, -0.09);
  if (style === "bun") {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), m(hair));
    b.position.set(0, 0.24, -0.08);
    neck.add(b);
  }

  g.scale.setScalar(h / 1.7);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  scene.add(g);
  heads.push({ mesh: head, r: 0.13 * (h / 1.7), group: g });
  const [armL, armR] = shoulders;
  return {
    root: g,
    pose: (p) => {
      g.rotation.z = p.lean ?? 0;
      torso.rotation.z = -(p.lean ?? 0) * 0.6;
      neck.rotation.set(p.headPitch ?? 0, p.headYaw ?? 0, 0, "YXZ");
      if (armL) armL.rotation.x = p.armL ?? 0;
      if (armR) armR.rotation.x = p.armR ?? 0;
      g.updateMatrixWorld(true);
    },
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 → 1 between a and b, back to 0 between c and d. */
const bump = (p: number, a: number, b: number, c: number, d: number) =>
  smooth(a, b, p) * (1 - smooth(c, d, p));
/** The pose at `p` (0–1) through an idle loop. p = 0 is the rest pose (the still's, and the one
 * reduced motion shows), and every loop ends where it began. */
function idlePose(kind: IdleKind, p: number): Pose {
  const sway = Math.sin(2 * Math.PI * p) * 0.015;
  switch (kind) {
    case "sip":
      return {
        lean: sway,
        armR: -0.95 * bump(p, 0.25, 0.36, 0.54, 0.66),
        headPitch: -0.22 * bump(p, 0.3, 0.38, 0.52, 0.6),
      };
    case "look":
      return {
        lean: sway * 0.6,
        headYaw: 0.8 * bump(p, 0.12, 0.24, 0.4, 0.5) - 0.65 * bump(p, 0.58, 0.68, 0.82, 0.92),
      };
    case "sway":
      // One slow shift to the side and back, then still for a while.
      return {
        lean: 0.035 * bump(p, 0.15, 0.35, 0.55, 0.75),
        headYaw: 0.1 * bump(p, 0.2, 0.4, 0.55, 0.75),
      };
    case "nod":
      return {
        lean: sway * 0.5,
        headPitch: 0.25 * (bump(p, 0.18, 0.23, 0.25, 0.3) + bump(p, 0.32, 0.37, 0.39, 0.44)),
        armL: -0.55 * bump(p, 0.55, 0.63, 0.74, 0.82),
      };
  }
}
/** Idle frames per second: low, like a PS2 crowd animated on twos. */
const FPS = 8;

// ---------- the room ----------
const CLOTH = [
  "#a0705a",
  "#6a7896",
  "#e4dccb",
  "#8a876a",
  "#3a3734",
  "#eeeae2",
  "#a8927a",
  "#9c6a60",
  "#9a9893",
  "#bfa678",
  "#7a8292",
];

function rack(scene: THREE.Scene, from: THREE.Vector3, to: THREE.Vector3, y = 1.62) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  dir.normalize();
  const ang = Math.atan2(-dir.z, dir.x);
  const steel = lam({ color: "#d8d4cc" });
  const bar = box(scene, len, 0.03, 0.03, steel, 0, y, 0);
  bar.position.lerpVectors(from, to, 0.5);
  bar.position.y = y;
  bar.rotation.y = ang;
  for (const p of [from, to]) box(scene, 0.03, y, 0.03, steel, p.x, y / 2, p.z);
  const n = Math.floor(len / 0.085);
  for (let i = 1; i < n; i++) {
    if (R() < 0.12) continue;
    const p = new THREE.Vector3().lerpVectors(from, to, i / n);
    const gh = R() < 0.4 ? 0.95 + R() * 0.2 : 0.6 + R() * 0.15;
    const gmt = box(
      scene,
      0.06,
      gh,
      0.46,
      lam({ color: pick(CLOTH) }),
      p.x,
      y - 0.04 - gh / 2,
      p.z,
    );
    gmt.rotation.y = ang + (R() - 0.5) * 0.25;
  }
}

function popUp() {
  const scene = new THREE.Scene();
  const phone = DEVICE === "phone";
  scene.background = new THREE.Color("#e9d6b4");
  scene.fog = new THREE.Fog("#ead7b4", phone ? 17 : 12, phone ? 56 : 48);
  scene.add(new THREE.HemisphereLight("#fff0d4", "#8a6e4e", 0.95));
  const key = new THREE.DirectionalLight("#ffdcaa", 0.55);
  key.position.set(-3, 6, 4);
  scene.add(key);
  const heads: Head[] = [];

  const X0 = -9;
  const X1 = 9;
  const ZB = -11;
  const ZF = 13;
  const CEIL = 4.3;
  const WH = CEIL + 0.4;
  const wall = lam({ color: "#efe0c6" });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, WH), wall);
  back.position.set(0, WH / 2, ZB);
  scene.add(back);
  for (const [x, s] of [
    [X0, 1],
    [X1, -1],
  ] as const) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(ZF - ZB, WH), wall);
    w.rotation.y = (s * Math.PI) / 2;
    w.position.set(x, WH / 2, (ZB + ZF) / 2);
    scene.add(w);
  }
  const conc = tex(64, 64, (g, w, h) => noiseFill(g, w, h, "#c9b79a", 0.22), [10, 10]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, ZF - ZB), lam({ map: conc }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (ZB + ZF) / 2;
  scene.add(floor);
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(X1 - X0, ZF - ZB),
    bas({ color: "#d3bc98", side: THREE.DoubleSide }),
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, CEIL + 0.35, (ZB + ZF) / 2);
  scene.add(ceil);
  // joists at an angle, as in a photo taken from the doorway, low contrast against the ceiling
  const joists = new THREE.Group();
  for (let x = -16; x < 16; x += 0.9)
    box(joists, 0.16, 0.36, 40, bas({ color: "#ecdcc0" }), x, 0, 0);
  joists.position.set(0, CEIL + 0.17, (ZB + ZF) / 2);
  joists.rotation.y = 0.62;
  scene.add(joists);
  // spot heads, recessed lights and bare bulbs: the glow points
  const glow = new THREE.MeshBasicMaterial({ color: "#fff6dc", fog: false });
  for (const z of [-8.5, -5]) {
    for (let x = X0 + 2; x < X1 - 1; x += 2.6 + R()) {
      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.2, 6),
        lam({ color: "#ece6da" }),
      );
      head.position.set(x, CEIL - 0.16, z);
      head.rotation.x = 0.5;
      scene.add(head);
      box(scene, 0.02, 0.3, 0.02, lam({ color: "#e8e0d2" }), x, CEIL + 0.05, z - 0.05);
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.07, 8), glow);
      b.position.set(x, CEIL - 0.25, z + 0.07);
      b.rotation.x = Math.PI / 2 + 0.5;
      scene.add(b);
    }
  }
  for (let i = 0; i < 9; i++) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), glow);
    d.rotation.x = Math.PI / 2;
    d.position.set(X0 + 1.5 + R() * 15, CEIL + 0.33, ZB + 1 + R() * 14);
    scene.add(d);
  }
  const bulb = new THREE.SphereGeometry(0.09, 6, 4);
  for (const [x, z] of [
    [-7, -9],
    [-4.5, -7.5],
    [-2, -10],
    [-6, -4],
    [1.5, -9.5],
    [4, -8],
    [6.5, -10],
    [7.5, -5.5],
    [-8, -6.5],
    [2.5, -5],
  ] as const) {
    const b = new THREE.Mesh(bulb, glow);
    b.position.set(x, CEIL - 0.08, z);
    scene.add(b);
  }
  for (let i = 0; i < 7; i++) {
    const p = new THREE.PointLight("#ffd9a0", 5, 6, 1.6);
    p.position.set(X0 + 1.5 + i * 2.5, CEIL - 0.6, ZB + 2.5);
    scene.add(p);
  }
  // copper pipe drops on the back wall
  for (let x = X0 + 1.2; x < X1; x += 2.3)
    box(
      scene,
      0.03,
      CEIL - 1.9,
      0.03,
      lam({ color: "#c98a5a" }),
      x,
      1.9 + (CEIL - 1.9) / 2,
      ZB + 0.05,
    );

  // The right wall, in the empty stretch past the rightmost shoppers: a door, then one long window
  // onto the street at night. Glass is
  // unlit (night outside: deep blue, a warm street glow low down, two lamps); frames stand proud of
  // the wall. No R() calls here, so the rest of the seeded scene is unchanged.
  const RW = X1 - 0.01;
  const trim = lam({ color: "#8a7558" });
  const night = tex(32, 32, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#1c2232");
    sky.addColorStop(0.65, "#2c2e38");
    sky.addColorStop(1, "#6a5440");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    for (const [lx, ly] of [
      [0.28, 0.55],
      [0.78, 0.48],
    ] as const) {
      const lamp = g.createRadialGradient(lx * w, ly * h, 0, lx * w, ly * h, w * 0.18);
      lamp.addColorStop(0, "rgba(255,214,150,0.95)");
      lamp.addColorStop(1, "rgba(255,214,150,0)");
      g.fillStyle = lamp;
      g.fillRect(0, 0, w, h);
    }
  });
  const pane = (z: number, y: number, w: number, h: number) => {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), bas({ map: night }));
    glass.rotation.y = -Math.PI / 2;
    glass.position.set(RW, y, z);
    scene.add(glass);
  };
  /** A frame of four bars on the right wall around (z, y), w wide and h tall. */
  const frame = (z: number, y: number, w: number, h: number, t = 0.08) => {
    box(scene, 0.1, h + t, t, trim, X1 - 0.05, y, z - w / 2);
    box(scene, 0.1, h + t, t, trim, X1 - 0.05, y, z + w / 2);
    box(scene, 0.1, t, w + t, trim, X1 - 0.05, y + h / 2, z);
    box(scene, 0.1, t, w + t, trim, X1 - 0.05, y - h / 2, z);
  };
  {
    // one long window, low and wide
    const [z, w, h, y] = [-1.5, 2.3, 1.1, 1.75];
    pane(z, y, w, h);
    frame(z, y, w, h);
    box(scene, 0.22, 0.05, w + 0.2, lam({ color: "#d8ccb6" }), X1 - 0.11, y - h / 2 - 0.05, z); // sill
  }
  const DZ = -3.4;
  const [dw, dh] = [1.1, 2.3];
  box(scene, 0.05, dh, dw, lam({ color: "#c2a57e" }), X1 - 0.03, dh / 2, DZ); // door leaf
  frame(DZ, dh / 2, dw, dh, 0.1);
  box(scene, 0.04, 0.16, 0.5, lam({ color: "#d9d3c6" }), X1 - 0.12, 1.1, DZ); // push plate
  box(scene, 0.06, 0.18, 0.4, bas({ color: "#8fd09a" }), X1 - 0.04, dh + 0.3, DZ); // exit sign
  const exitGlow = new THREE.PointLight("#9fe0a8", 0.35, 2.2);
  exitGlow.position.set(X1 - 0.4, dh + 0.3, DZ);
  scene.add(exitGlow);

  // clothes racks along the back and the left, a low table of folded tees
  rack(scene, new THREE.Vector3(-7.6, 0, ZB + 0.6), new THREE.Vector3(-1.2, 0, ZB + 0.6));
  rack(scene, new THREE.Vector3(1.4, 0, ZB + 0.6), new THREE.Vector3(7.8, 0, ZB + 0.6));
  rack(scene, new THREE.Vector3(X0 + 0.7, 0, -9), new THREE.Vector3(X0 + 0.7, 0, -3));
  box(scene, 2.6, 0.08, 1.1, lam({ color: "#efe6d4" }), -5.2, 0.78, -5.4);
  for (const [dx, dz] of [
    [-0.9, -0.25],
    [-0.3, 0.25],
    [0.3, -0.2],
    [0.9, 0.2],
  ] as const)
    box(scene, 0.5, 0.78, 0.06, lam({ color: "#d8cfbd" }), -5.2 + dx, 0.39, -5.4 + dz * 2);
  for (let i = 0; i < 8; i++)
    box(
      scene,
      0.38,
      0.05 + R() * 0.06,
      0.3,
      lam({ color: pick(CLOTH) }),
      -6.2 + (i % 4) * 0.62,
      0.85,
      -5.65 + Math.floor(i / 4) * 0.5,
    );

  // the plywood counter at the back, our name on its face
  const ply = tex(64, 32, (g, w, h) => {
    noiseFill(g, w, h, "#d6b98e", 0.14);
    g.strokeStyle = "rgba(150,110,70,.25)";
    for (let y = 3; y < h; y += 5) {
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(20, y + 2, 40, y - 2, 64, y + 1);
      g.stroke();
    }
  });
  const counter = new THREE.Group();
  box(counter, 3.6, 1, 1, lam({ map: ply }), 0, 0.5, 0);
  box(counter, 3.7, 0.05, 1.08, lam({ color: "#e2c9a2" }), 0, 1.02, 0);
  const mark = tex(128, 48, (g, w, h) => {
    g.fillStyle = "#d6b98e";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#0f4a2d";
    g.font = "800 34px ui-rounded, ui-sans-serif, system-ui";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("bayyare", w / 2, h / 2 + 2);
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), lam({ map: mark }));
  face.position.set(0.6, 0.55, 0.505);
  counter.add(face);
  counter.position.set(3.2, 0, -7.4);
  counter.rotation.y = -0.12;
  scene.add(counter);
  // vases of branches
  for (const [x, y, z, s] of [
    [4.9, 1.05, -7.7, 1.6],
    [-7.6, 0, -9.6, 2.2],
  ] as const) {
    const v = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.45, 7),
      lam({ color: "#efe9dd" }),
    );
    v.position.set(x, y + 0.22, z);
    scene.add(v);
    const leaves = tex(32, 48, (g) => {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = R() < 0.12 ? "#e8d23a" : R() < 0.5 ? "#6f8f3a" : "#4d6e2a";
        g.fillRect(4 + R() * 24 * (0.4 + R() * 0.6), 2 + R() * 40, 2, 3);
      }
    });
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(s * 0.7, s),
        lam({ map: leaves, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }),
      );
      p.position.set(x, y + 0.4 + s / 2, z);
      p.rotation.y = (i * Math.PI) / 2 + 0.3;
      scene.add(p);
    }
  }

  // the crowd: small groups either side of the till, some turned toward it
  const idlers: { rig: Rig; idle: Idle }[] = [];
  const add = (o: PersonOpts) => {
    const rig = person(scene, heads, o);
    if (o.idle) idlers.push({ rig, idle: o.idle });
  };
  add({
    x: -4.7,
    z: -3.0,
    idle: { kind: "sip", loop: 7, phase: 0.1 },
    ry: 0.35,
    h: 1.66,
    dress: "#c9a27a",
    top: "#e9dcc4",
    skin: "#e2b48c",
    hair: "#c9a56a",
    style: "long",
    arms: "drink",
  });
  add({
    x: -3.8,
    z: -2.7,
    idle: { kind: "nod", loop: 6, phase: 0.5 },
    ry: -1.75,
    h: 1.7,
    dress: "#efe8da",
    top: "#f4efe6",
    skin: "#d9a77f",
    hair: "#1e1610",
    style: "pony",
  });
  add({
    x: -2.5,
    z: -4.6,
    idle: { kind: "sway", loop: 6.5, phase: 0.2 },
    ry: Math.PI,
    h: 1.68,
    top: "#a0705a",
    bottom: "#2b2a28",
    hair: "#3a2a1c",
    style: "bun",
    arms: "sleeve",
  });
  add({
    x: -6.0,
    z: -5.6,
    ry: 0.2,
    h: 1.76,
    top: "#f4f1ea",
    bottom: "#c7b79c",
    skin: "#c48d63",
    hair: "#4a3424",
    arms: "back",
  });
  add({
    x: -0.7,
    z: -6.4,
    ry: Math.PI + 0.2,
    h: 1.8,
    top: "#7a5a3a",
    bottom: "#5a4a3a",
    hair: "#2a1d14",
    arms: "sleeve",
  });
  add({
    x: 1.1,
    z: -6.9,
    ry: -0.3,
    h: 1.7,
    top: "#e8e0cf",
    bottom: "#33302c",
    hair: "#24180f",
    arms: "drink",
  });
  add({
    x: 2.7,
    z: -3.5,
    idle: { kind: "look", loop: 7, phase: 0.6 },
    ry: Math.PI + 0.45,
    h: 1.82,
    top: "#f4f1ea",
    bottom: "#2f3440",
    skin: "#b07a52",
    hair: "#1e1610",
    arms: "back",
  });
  add({
    x: 3.5,
    z: -3.0,
    idle: { kind: "sway", loop: 6, phase: 0.3 },
    ry: -0.4,
    h: 1.68,
    top: "#262422",
    bottom: "#8fa7c8",
    skin: "#e8bf98",
    hair: "#e3cf9a",
    style: "long",
    arms: "sleeve",
  });
  add({
    x: 4.8,
    z: -4.1,
    idle: { kind: "sip", loop: 6.5, phase: 0.75 },
    ry: -2.3,
    h: 1.74,
    top: "#6a7896",
    bottom: "#d8cfbd",
    hair: "#3a2a1c",
    arms: "drink",
  });
  add({
    x: 5.9,
    z: -3.0,
    idle: { kind: "look", loop: 6.5, phase: 0.05 },
    ry: -0.25,
    h: 1.64,
    top: "#262422",
    bottom: "#262422",
    skin: "#d9a77f",
    hair: "#5a3a22",
    style: "bun",
  });

  // Out past the mockup's frame, only seen on wide screens: one more person each side of the room
  // and one browsing the left rack.
  add({
    x: -7.5,
    z: -2.7,
    idle: { kind: "sway", loop: 6, phase: 0.4 },
    ry: 0.5,
    h: 1.7,
    top: "#9c6a60",
    bottom: "#3a3734",
    hair: "#2a1d14",
  });
  add({
    x: -8.0,
    z: -4.6,
    ry: -Math.PI / 2,
    h: 1.66,
    top: "#e4dccb",
    bottom: "#6a7896",
    hair: "#c9a56a",
    style: "pony",
    arms: "sleeve",
  });
  add({
    x: 7.4,
    z: -2.8,
    idle: { kind: "look", loop: 7, phase: 0.85 },
    ry: -0.3,
    h: 1.76,
    top: "#eeeae2",
    bottom: "#2f3440",
    hair: "#1e1610",
    arms: "back",
  });
  add({
    x: 8.4,
    z: -4.2,
    ry: -2.5,
    h: 1.68,
    top: "#8a876a",
    bottom: "#d8cfbd",
    skin: "#c48d63",
    hair: "#3a2a1c",
    style: "bun",
    arms: "drink",
  });

  const cam = new THREE.PerspectiveCamera(F.fov, F.w / F.h0, 0.1, 120);
  cam.rotation.order = "YXZ";
  cam.position.set(...F.pos);
  cam.rotation.y = THREE.MathUtils.degToRad(F.yaw);
  cam.rotation.x = THREE.MathUtils.degToRad(F.pitch);
  // Keep the mockup's framing and extend the frame by F.top / F.bottom rows and F.side columns.
  cam.setViewOffset(F.w, F.h0, -F.side, -F.top, IW, IH);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return { scene, cam, heads, idlers };
}

// ---------- bake: render small, blur faces, bloom, film grade, mute, grain, dither ----------
const { scene, cam, heads, idlers } = popUp();
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(IW, IH, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

/** Bake the still without the idlers, or with just `show` in its pose at `at`. Bakes differ only
 * where that person is. The idle strips leave the grain out (`grain = false`): it would cost most of
 * their bytes, and the CSS grain layer and blur cover the difference. */
function bake(show?: Rig, at = 0, grain = true): HTMLCanvasElement {
  for (const { rig, idle } of idlers) {
    rig.root.visible = rig === show;
    rig.pose(rig === show ? idlePose(idle.kind, at) : {});
  }
  renderer.render(scene, cam);
  const G = rng(7);

  const [work, w] = canvas2d(IW, IH);
  w.drawImage(renderer.domElement, 0, 0);

  // Faces: shrink each head's patch to a few pixels and blow it back up soft, inside a circle.
  const [blob, b] = canvas2d(2, 2);
  const fovK = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  for (const { mesh, r, group } of heads) {
    if (!group.visible) continue;
    const pos = mesh.getWorldPosition(new THREE.Vector3());
    const v = pos.clone().project(cam);
    if (v.z > 1) continue;
    const sx = ((v.x + 1) / 2) * IW;
    const sy = ((1 - v.y) / 2) * IH;
    const rp = (((r / (pos.distanceTo(cam.position) * fovK)) * F.h0) / 2) * 1.35;
    const size = Math.ceil(rp * 2);
    const x0 = Math.round(sx - rp);
    const y0 = Math.round(sy - rp);
    const t = Math.max(2, Math.round(size / 3.2));
    blob.width = t;
    blob.height = t;
    b.imageSmoothingEnabled = true;
    b.drawImage(work, x0, y0, size, size, 0, 0, t, t);
    w.save();
    w.beginPath();
    w.arc(sx, sy, rp, 0, Math.PI * 2);
    w.clip();
    w.imageSmoothingEnabled = true;
    w.drawImage(blob, x0, y0, size, size);
    w.restore();
  }

  // Bloom: threshold a quarter-size copy, add it back soft at two spreads, then a faint halation.
  const [small, s] = canvas2d(Math.round(IW / 4), Math.round(IH / 4));
  const [tiny, t] = canvas2d(Math.round(IW / 16), Math.round(IH / 16));
  s.drawImage(work, 0, 0, small.width, small.height);
  const sd = s.getImageData(0, 0, small.width, small.height);
  const p = sd.data;
  for (let i = 0; i < p.length; i += 4) {
    const l = ((p[i] ?? 0) * 0.3 + (p[i + 1] ?? 0) * 0.59 + (p[i + 2] ?? 0) * 0.11) / 255;
    const k = Math.max(0, (l - 0.8) / 0.2);
    p[i] = (p[i] ?? 0) * k;
    p[i + 1] = (p[i + 1] ?? 0) * k;
    p[i + 2] = (p[i + 2] ?? 0) * k;
  }
  s.putImageData(sd, 0, 0);
  t.imageSmoothingEnabled = true;
  t.drawImage(small, 0, 0, tiny.width, tiny.height);
  w.imageSmoothingEnabled = true;
  w.globalCompositeOperation = "lighter";
  w.globalAlpha = 0.51;
  w.drawImage(small, -4, -4, IW + 8, IH + 8);
  w.globalAlpha = 0.43;
  w.drawImage(tiny, -12, -12, IW + 24, IH + 24);
  t.drawImage(work, 0, 0, tiny.width, tiny.height);
  w.globalCompositeOperation = "screen";
  w.globalAlpha = 0.1;
  w.drawImage(tiny, -10, -10, IW + 20, IH + 20);

  // Film: warm the mids, lift the blacks, a soft vignette.
  w.globalCompositeOperation = "soft-light";
  w.fillStyle = "#f0a860";
  w.globalAlpha = 0.35;
  w.fillRect(0, 0, IW, IH);
  w.globalCompositeOperation = "lighten";
  w.fillStyle = "#2a1c12";
  w.globalAlpha = 1;
  w.fillRect(0, 0, IW, IH);
  w.globalCompositeOperation = "source-over";
  // The vignette is sized to the mockup's frame and stretched across the extra side columns.
  const VR = Math.max(F.w, IH);
  const cy = F.top + F.h0 * 0.45;
  const vg = w.createRadialGradient(F.w / 2, cy, VR * 0.25, F.w / 2, cy, VR * 0.75);
  vg.addColorStop(0, "rgba(40,22,8,0)");
  vg.addColorStop(1, "rgba(40,22,8,.42)");
  w.save();
  w.setTransform(IW / F.w, 0, 0, 1, 0, 0);
  w.fillStyle = vg;
  w.fillRect(0, 0, F.w, IH);
  w.restore();

  // Mute (42% saturation, a little less contrast), grain (heavier grain is a sharp CSS layer in HeroBackdrop), 15-bit colour with a 4×4 ordered dither.
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const img = w.getImageData(0, 0, IW, IH);
  const d = img.data;
  for (let y = 0; y < IH; y++) {
    for (let x = 0; x < IW; x++) {
      const i = (y * IW + x) * 4;
      const dither = ((BAYER4[(y & 3) * 4 + (x & 3)] ?? 0) / 16 - 0.5) * 8;
      const noise = grain ? (G() - 0.5) * 14 : 0;
      const r0 = d[i] ?? 0;
      const g0 = d[i + 1] ?? 0;
      const b0 = d[i + 2] ?? 0;
      const l = r0 * 0.3 + g0 * 0.59 + b0 * 0.11;
      const out = [r0, g0, b0].map((c) => (l + (c - l) * 0.42 - 150) * 0.88 + 150);
      for (let c = 0; c < 3; c++) {
        d[i + c] = Math.min(255, Math.max(0, Math.round(((out[c] ?? 0) + dither + noise) / 8) * 8));
      }
    }
  }
  w.putImageData(img, 0, 0);
  return work;
}

// ---------- idlers: cut each one's loop out of its own bakes, frame by frame ----------
function pixels(c: HTMLCanvasElement) {
  const g = c.getContext("2d");
  if (!g) throw new Error("no 2d context");
  return g.getImageData(0, 0, c.width, c.height).data;
}
/** Where a world point lands in the still, in pixels. */
function screen(p: THREE.Vector3) {
  const v = p.clone().project(cam);
  return { x: ((v.x + 1) / 2) * IW, y: ((1 - v.y) / 2) * IH };
}
const pct = (n: number) => Math.round(n * 1000) / 1000;

const plate = bake();
const base = pixels(bake(undefined, 0, false));
// Far to near, so a nearer person's sprite is drawn over a farther one's.
const byDepth = [...idlers].sort(
  (a, b) =>
    b.rig.root.position.distanceTo(cam.position) - a.rig.root.position.distanceTo(cam.position),
);
const sprites = byDepth.flatMap(({ rig, idle }) => {
  const n = Math.round(idle.loop * FPS);
  const frames: { px: Uint8ClampedArray; mask: Uint8Array }[] = [];
  let [mx0, my0, mx1, my1] = [IW, IH, -1, -1];
  for (let f = 0; f < n; f++) {
    const px = pixels(bake(rig, f / n, false));
    // Search only around the person's projected bounding box (the face blur reaches a little out).
    let [x0, y0, x1, y1] = [IW, IH, 0, 0];
    const bb = new THREE.Box3().setFromObject(rig.root);
    for (const cx of [bb.min.x, bb.max.x])
      for (const cy of [bb.min.y, bb.max.y])
        for (const cz of [bb.min.z, bb.max.z]) {
          const q = screen(new THREE.Vector3(cx, cy, cz));
          x0 = Math.min(x0, q.x);
          y0 = Math.min(y0, q.y);
          x1 = Math.max(x1, q.x);
          y1 = Math.max(y1, q.y);
        }
    // The person is every pixel that changed (quantised to steps of 8, so skip one-step flickers).
    const mask = new Uint8Array(IW * IH);
    for (let y = Math.max(0, Math.floor(y0) - 3); y <= Math.min(IH - 1, Math.ceil(y1) + 3); y++)
      for (let x = Math.max(0, Math.floor(x0) - 3); x <= Math.min(IW - 1, Math.ceil(x1) + 3); x++) {
        const i = (y * IW + x) * 4;
        const diff =
          Math.abs((px[i] ?? 0) - (base[i] ?? 0)) +
          Math.abs((px[i + 1] ?? 0) - (base[i + 1] ?? 0)) +
          Math.abs((px[i + 2] ?? 0) - (base[i + 2] ?? 0));
        if (diff <= 16) continue;
        mask[y * IW + x] = 1;
        mx0 = Math.min(mx0, x);
        my0 = Math.min(my0, y);
        mx1 = Math.max(mx1, x);
        my1 = Math.max(my1, y);
      }
    frames.push({ px, mask });
  }
  // Out of this frame (or hidden behind something), so nothing to animate.
  if (mx1 < 0 || mx1 - mx0 < 2 || my1 - my0 < 4) return [];
  // One strip of every frame, side by side, each cropped to the box the whole loop needs.
  const fw = mx1 - mx0 + 1;
  const fh = my1 - my0 + 1;
  const [sheet, sg] = canvas2d(fw * n, fh);
  const si = sg.createImageData(fw * n, fh);
  frames.forEach(({ px, mask }, f) => {
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const gi = (my0 + y) * IW + mx0 + x;
        if (!mask[gi]) continue;
        const o = (y * fw * n + f * fw + x) * 4;
        si.data[o] = px[gi * 4] ?? 0;
        si.data[o + 1] = px[gi * 4 + 1] ?? 0;
        si.data[o + 2] = px[gi * 4 + 2] ?? 0;
        si.data[o + 3] = 255;
      }
  });
  sg.putImageData(si, 0, 0);
  return [
    {
      sheet: sheet.toDataURL("image/webp", 0.8),
      w: fw,
      h: fh,
      frames: n,
      left: pct((mx0 / IW) * 100),
      top: pct((my0 / IH) * 100),
      width: pct((fw / IW) * 100),
      t: idle.loop,
      delay: -Math.round(idle.loop * idle.phase * 100) / 100,
    },
  ];
});
renderer.dispose();

document.body.appendChild(plate);
(window as unknown as { __backdrop: unknown }).__backdrop = {
  plate: plate.toDataURL("image/webp", 0.9),
  idlers: sprites,
};
