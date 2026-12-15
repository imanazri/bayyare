// Café models share geometry and materials between the counter and the till's thumbnails.
// All products are centred on their base at y = 0.
import {
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { ExampleProductId } from "./content";

type Keep = <T extends { dispose: () => void }>(x: T) => T;

export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;

// Sweep a tapered roll along a crescent. The raised seams and fine ridges follow the
// curve of the dough, with darker baked tops and pale layers at the folds.
function croissantGeometry() {
  const geometry = new PlaneGeometry(1, 1, 160, 36);
  const pos = geometry.getAttribute("position");
  const colors: number[] = [];
  const rnd = mulberry32(10);
  const crust = new Color(0x963004);
  const crumb = new Color(0xffbd59);
  const color = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) * 2;
    const a = pos.getY(i) * TAU;
    const bend = t * 1.25;
    const fold = 3.7 * t + 0.13 * Math.sin(a) + 0.06 * Math.sin(4 * a + 3 * t);
    const seam = Math.abs(Math.cos(Math.PI * fold));
    const flakes = Math.cos(39 * fold) * 0.014 + rnd() * 0.022;
    const thickness = (1 - Math.abs(t) ** 1.65) ** 0.65;
    const radius = 0.167 * thickness * (0.79 + 0.21 * Math.sqrt(seam) + flakes);
    const arc = 0.357 + radius * Math.cos(a);
    const y = 0.022 + 0.094 * thickness + radius * Math.sin(a) * 0.94;
    pos.setXYZ(i, arc * Math.sin(bend), Math.max(0, y), 0.235 - arc * Math.cos(bend));
    const toast = 0.54 * seam + 0.22 * Math.sin(a) + 0.25 * rnd() + flakes;
    color.copy(crumb).lerp(crust, Math.min(1, Math.max(0, toast)));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeCafe(keep: Keep) {
  const rnd = mulberry32(82);
  function texture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) paint(ctx);
    const t = keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  }
  const material = (color: number, roughness = 0.42, metalness = 0) =>
    keep(new MeshStandardMaterial({ color, roughness, metalness }));
  function mesh(parent: Group, geometry: BufferGeometry, mat: Material, y = 0, x = 0, z = 0) {
    const m = new Mesh(keep(geometry), mat);
    m.position.set(x, y, z);
    m.castShadow = !mat.transparent;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function turned(parent: Group, mat: Material, profile: [number, number][]) {
    return mesh(
      parent,
      new LatheGeometry(
        profile.map(([r, y]) => new Vector2(r, y)),
        80,
      ),
      mat,
    );
  }
  function ring(parent: Group, mat: Material, radius: number, tube: number, y: number) {
    const m = mesh(parent, new TorusGeometry(radius, tube, 12, 80), mat, y);
    m.rotation.x = Math.PI / 2;
    return m;
  }

  // Soft occlusion under each base, including the pastries on both plates.
  const shade = texture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.45, "#ffffffcc");
    g.addColorStop(0.75, "#ffffff32");
    g.addColorStop(1, "#ffffff00");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  function shadow(
    parent: Group,
    width: number,
    depth: number,
    opacity: number,
    y = 0,
    x = 0,
    z = 0,
  ) {
    const mat = keep(
      new MeshBasicMaterial({
        map: shade,
        color: 0x351906,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    const plane = mesh(parent, new PlaneGeometry(width, depth), mat, y + 0.002, x, z);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = -1;
  }

  const porcelain = material(0xfff8e9, 0.22);
  const gold = material(0xe8b56b, 0.26, 0.88);
  const green = material(0x00472b, 0.52);
  const paper = material(0xfffcf2, 0.65);
  const lid = material(0xf5efe2, 0.34);
  const clear = keep(
    new MeshStandardMaterial({
      color: 0xe7f4ff,
      roughness: 0.12,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      side: DoubleSide,
    }),
  );

  function hotCoffee(black: boolean) {
    const cup = new Group();
    turned(cup, paper, [
      [0, 0],
      [0.253, 0],
      [0.262, 0.012],
      [0.273, 0.12],
      [0.349, 0.89],
      [0.34, 0.91],
      [0, 0.91],
    ]);
    ring(cup, paper, 0.259, 0.007, 0.014);
    const sleeve = material(0xffffff, 0.68);
    sleeve.map = texture(1024, 256, (ctx) => {
      ctx.fillStyle = black ? "#38221b" : "#00472b";
      ctx.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 1024; i += 4) {
        ctx.fillStyle = "#00000018";
        ctx.fillRect(i, 0, 1.5, 256);
        ctx.fillStyle = "#ffffff0b";
        ctx.fillRect(i + 2, 0, 1, 256);
      }
      ctx.translate(512, 128);
      ctx.scale(3.6, 3.6);
      ctx.translate(-24, -24);
      ctx.fillStyle = "#daff38";
      // Bayyare mark, in the same 48 × 48 viewBox as the favicon.
      ctx.fill(
        new Path2D("M6 7H15L24 16L33 7H42L24 25ZM6 20L10 15.5L24 29L38 15.5L42 20L28 34V41H20V34Z"),
      );
    });
    mesh(cup, new CylinderGeometry(0.34, 0.292, 0.48, 96, 1, true, Math.PI), sleeve, 0.457);
    const edge = black ? sleeve : green;
    ring(cup, edge, 0.289, 0.005, 0.218);
    ring(cup, edge, 0.336, 0.005, 0.696);
    turned(cup, lid, [
      [0.337, 0.857],
      [0.372, 0.857],
      [0.377, 0.865],
      [0.377, 0.9],
      [0.369, 0.91],
      [0.35, 0.91],
      [0.341, 0.962],
      [0.333, 0.972],
      [0.268, 0.972],
      [0.25, 0.948],
      [0, 0.948],
    ]);
    ring(cup, lid, 0.371, 0.006, 0.892);
    ring(cup, lid, 0.237, 0.004, 0.948);
    mesh(
      cup,
      new RoundedBoxGeometry(0.094, 0.004, 0.032, 3, 0.01),
      material(0x392721),
      0.972,
      0.04,
      0.301,
    );
    shadow(cup, 1.05, 1.05, 0.64);
    return cup;
  }

  function icedLatte() {
    const glass = new Group();
    const coffee = material(0xffffff, 0.32);
    coffee.map = texture(512, 512, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, "#341507");
      g.addColorStop(0.18, "#793514");
      g.addColorStop(0.43, "#b96a35");
      g.addColorStop(0.72, "#eebd84");
      g.addColorStop(1, "#fce1b5");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
      // Thin streams of espresso feathering into milk.
      for (let i = 0; i < 120; i++) {
        const x = rnd() * 512;
        const y = 110 + 260 * rnd();
        const streak = ctx.createLinearGradient(x, 20, x, y);
        streak.addColorStop(0, "#4a190c00");
        streak.addColorStop(0.6, "#63270830");
        streak.addColorStop(1, "#d7834000");
        ctx.fillStyle = streak;
        ctx.beginPath();
        ctx.ellipse(x, y / 2, 4 + rnd() * 23, y / 2, 0.14 * Math.sin(x / 25), 0, TAU);
        ctx.fill();
      }
    });
    mesh(glass, new CylinderGeometry(0.331, 0.257, 0.94, 80, 1, true), coffee, 0.51);
    mesh(glass, new CylinderGeometry(0.332, 0.331, 0.016, 80), material(0x5c260f, 0.15), 0.978);
    const ice = keep(
      new MeshStandardMaterial({
        color: 0xffe6c6,
        roughness: 0.12,
        transparent: true,
        opacity: 0.46,
      }),
    );
    for (let i = 0; i < 9; i++) {
      const a = (i * TAU) / 9;
      const cube = mesh(
        glass,
        new RoundedBoxGeometry(0.125, 0.14, 0.127, 2, 0.023),
        ice,
        1 + rnd() * 0.035,
        0.215 * Math.cos(a),
        0.215 * Math.sin(a),
      );
      cube.rotation.set(rnd(), rnd(), rnd());
    }
    // Reflections along the tumbler and tiny beads of condensation.
    const wall = keep(clear.clone());
    wall.opacity = 0.68;
    wall.map = texture(1024, 512, (ctx) => {
      ctx.fillStyle = "#ffffff28";
      ctx.fillRect(0, 0, 1024, 512);
      for (const [x, w] of [
        [130, 28],
        [106, 6],
        [936, 13],
        [824, 45],
      ] as const) {
        const light = ctx.createLinearGradient(x, 0, x + w, 0);
        light.addColorStop(0, "#ffffff07");
        light.addColorStop(1, "#ffffff94");
        ctx.fillStyle = light;
        ctx.fillRect(x, 12, w, 470);
      }
      for (let i = 0; i < 540; i++) {
        const x = rnd() * 1024;
        const y = 65 + rnd() * 410;
        const r = rnd() ** 2 * 4 + 0.8;
        ctx.fillStyle = "#48200642";
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 1.16, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffffffc0";
        ctx.beginPath();
        ctx.arc(x - r / 3, y - r / 3, r * 0.59, 0, TAU);
        ctx.fill();
      }
    });
    mesh(glass, new CylinderGeometry(0.36, 0.276, 1.084, 80, 1, true), wall, 0.568).renderOrder = 1;
    turned(glass, clear, [
      [0, 0.002],
      [0.265, 0.002],
      [0.276, 0.026],
    ]);
    ring(glass, clear, 0.268, 0.014, 0.024);
    ring(glass, clear, 0.36, 0.016, 1.116);
    turned(glass, clear, [
      [0.37, 1.09],
      [0.375, 1.131],
      [0.333, 1.136],
      [0.31, 1.164],
      [0, 1.164],
    ]);
    const straw = mesh(
      glass,
      new CylinderGeometry(0.029, 0.029, 0.74, 24),
      green,
      1.286,
      -0.035,
      0.01,
    );
    straw.rotation.z = -0.16;
    const hollow = mesh(glass, new CylinderGeometry(0.022, 0.022, 0.002, 24), material(0x001b0f));
    hollow.position.copy(straw.position);
    hollow.rotation.copy(straw.rotation);
    hollow.translateY(0.37);
    shadow(glass, 1.04, 1.04, 0.54);
    return glass;
  }

  const croissant = new Group();
  const pastry = material(0xffffff, 0.5);
  pastry.vertexColors = true;
  pastry.side = DoubleSide;
  mesh(croissant, croissantGeometry(), pastry);
  shadow(croissant, 0.98, 0.62, 0.66);

  function donut(berry: boolean) {
    const donut = new Group();
    const dough = material(0xd98435, 0.76);
    const glaze = material(berry ? 0xfa92a0 : 0x552115, 0.27);
    const radius = 0.19;
    ring(donut, dough, radius, 0.105, 0.105);
    // Let the icing run a little further down the outside at irregular intervals.
    const icing = new TorusGeometry(radius, 0.11, 20, 80);
    const pos = icing.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const a = icing.getAttribute("uv").getX(i) * TAU;
      const v = icing.getAttribute("uv").getY(i);
      const drip = 0.62 * Math.sin(5 * a + Math.sin(3 * a)) ** 8;
      const b = (Math.PI + 0.15) * v - (1 - v) * (0.08 + drip + 0.11 * Math.cos(13 * a));
      const r = radius + 0.11 * Math.cos(b);
      pos.setXYZ(i, r * Math.cos(a), r * Math.sin(a), 0.11 * Math.sin(b));
    }
    icing.computeVertexNormals();
    mesh(donut, icing, glaze, 0.105).rotation.x = -Math.PI / 2;
    const bits = keep(
      new InstancedMesh(keep(new CylinderGeometry(0.006, 0.006, 0.037, 6)), material(0xffffff), 52),
    );
    const bit = new Object3D();
    const colors = berry ? [0xfff7df, 0xf13c53, 0xffdf63] : [0xfff1ce, 0xb66734];
    for (let i = 0; i < bits.count; i++) {
      const a = TAU * rnd();
      const b = 0.48 + rnd() * 2.15;
      const r = radius + 0.112 * Math.cos(b);
      bit.position.set(r * Math.cos(a), 0.105 + 0.112 * Math.sin(b), r * Math.sin(a));
      bit.rotation.set(0, -a, b);
      bit.rotateX(rnd() * Math.PI);
      bit.updateMatrix();
      bits.setMatrixAt(i, bit.matrix);
      bits.setColorAt(i, new Color(colors[i % colors.length]));
    }
    donut.add(bits);
    shadow(donut, 0.77, 0.77, 0.44);
    return donut;
  }

  const products: Record<ExampleProductId, Group> = {
    latte: icedLatte(),
    flatWhite: hotCoffee(false),
    kopi: hotCoffee(true),
    croissant,
    berry: donut(true),
    chocolate: donut(false),
  };
  const stand = new Group();
  turned(stand, porcelain, [
    [0, 0],
    [0.314, 0],
    [0.332, 0.015],
    [0.331, 0.041],
    [0.29, 0.06],
    [0.2, 0.075],
    [0.128, 0.116],
    [0.1, 0.2],
  ]);
  shadow(stand, 1.24, 1.24, 0.52);
  mesh(stand, new CylinderGeometry(0.024, 0.024, 1.23, 32), gold, 0.79);
  ring(stand, gold, 0.123, 0.018, 1.515).rotation.x = 0;
  function tier(r: number, y: number) {
    turned(stand, porcelain, [
      [0, y - 0.085],
      [r * 0.7, y - 0.061],
      [r * 0.88, y - 0.042],
      [r, y + 0.013],
      [r, y + 0.042],
      [r - 0.014, y + 0.055],
      [r * 0.88, y],
      [0, y],
    ]);
    ring(stand, gold, r, 0.008, y + 0.041);
    turned(stand, gold, [
      [0.082, y],
      [0.076, y + 0.022],
      [0.042, y + 0.033],
      [0.035, y + 0.071],
      [0.024, y + 0.077],
    ]);
  }
  tier(0.87, 0.26);
  tier(0.68, 0.91);
  function place(id: ExampleProductId, x: number, y: number, z: number, ry: number, scale: number) {
    const item = products[id].clone();
    item.traverse((child) => {
      if (child instanceof InstancedMesh) keep(child);
    });
    item.position.set(x, y, z);
    item.rotation.y = ry;
    item.scale.setScalar(scale);
    stand.add(item);
  }
  for (let i = 0; i < 4; i++) {
    const a = (TAU * i) / 4 + 0.62;
    place("croissant", Math.sin(a) * 0.494, 0.26, Math.cos(a) * 0.494, a - 0.2, 1.04);
    place(
      i % 2 === 0 ? "berry" : "chocolate",
      Math.sin(a) * 0.376,
      0.91,
      Math.cos(a) * 0.376,
      a,
      0.86,
    );
  }
  return { products, stand, shadow };
}
