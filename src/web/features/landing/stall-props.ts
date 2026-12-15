// Café models share geometry and materials between the counter and the till's thumbnails.
// All products are centred on their base at y = 0.
import {
  BoxGeometry,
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
  NearestFilter,
  NearestMipmapLinearFilter,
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

export function makeStallProps(keep: Keep) {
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
  // Small painted maps keep hard texel edges up close. Mipmaps soften them in till photos.
  function gameTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
    const map = texture(w, h, paint);
    map.magFilter = NearestFilter;
    map.minFilter = NearestMipmapLinearFilter;
    return map;
  }
  const facets = 12;
  const matte = (color: number) =>
    keep(
      new MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 1,
        envMapIntensity: 0.34,
      }),
    );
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
        facets,
      ),
      mat,
    );
  }
  function ring(parent: Group, mat: Material, radius: number, tube: number, y: number) {
    const m = mesh(parent, new TorusGeometry(radius, tube, 4, facets), mat, y);
    m.rotation.x = Math.PI / 2;
    return m;
  }

  // Soft occlusion under each base, including the clothing stack.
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

  const green = matte(0x006042);
  const paper = matte(0xfff5db);
  const lid = matte(0xfbf2df);
  const clear = keep(
    new MeshBasicMaterial({
      color: 0xcceeff,
      transparent: true,
      opacity: 0.33,
      depthWrite: false,
      side: DoubleSide,
    }),
  );

  const mark = new Path2D(
    "M6 7H15L24 16L33 7H42L24 25ZM6 20L10 15.5L24 29L38 15.5L42 20L28 34V41H20V34Z",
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
    const sleeve = matte(0xffffff);
    sleeve.map = gameTexture(128, 32, (ctx) => {
      ctx.fillStyle = black ? "#472430" : "#005536";
      ctx.fillRect(0, 0, 128, 32);
      ctx.fillStyle = "#05122d77";
      ctx.fillRect(0, 29, 128, 3);
      ctx.fillStyle = "#fffbc64d";
      ctx.fillRect(0, 1, 128, 1);
      for (let x = 0; x < 128; x += 2) {
        ctx.fillStyle = "#00052124";
        ctx.fillRect(x, 2, 1, 27);
      }
      ctx.translate(64, 16);
      ctx.scale(0.5, 0.5);
      ctx.translate(-24, -24);
      ctx.fillStyle = "#daff38";
      ctx.fill(mark);
    });
    mesh(cup, new CylinderGeometry(0.34, 0.292, 0.48, facets, 1, true, Math.PI), sleeve, 0.457);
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
    mesh(cup, new BoxGeometry(0.11, 0.006, 0.036), material(0x392721), 0.972, 0.04, 0.301);
    shadow(cup, 1.05, 1.05, 0.64);
    return cup;
  }

  function icedLatte() {
    const glass = new Group();
    const coffee = matte(0xffffff);
    coffee.map = gameTexture(128, 64, (ctx) => {
      // Stagger palette boundaries to dither the espresso into the milk.
      const shades = [
        "#431827",
        "#702419",
        "#9d4020",
        "#be5626",
        "#dd7834",
        "#f39e50",
        "#ffc377",
        "#ffe4aa",
      ] as const;
      for (let x = 0; x < 128; x++) {
        const swirl = 3 * Math.sin(x * 0.4) + 2 * Math.cos(x * 0.8);
        for (let y = 0; y < 64; y++) {
          const level = (y + swirl + ((x + y) % 2) * 3 + rnd() * 2) / 8;
          ctx.fillStyle = shades[Math.max(0, Math.floor(level))] ?? shades[7];
          ctx.fillRect(x, y, 1, 1);
        }
      }
      ctx.fillStyle = "#60252c77";
      ctx.fillRect(0, 61, 128, 3);
    });
    mesh(glass, new CylinderGeometry(0.331, 0.257, 0.94, facets, 1, true), coffee, 0.51);
    mesh(glass, new CylinderGeometry(0.332, 0.331, 0.016, facets), matte(0x5c260f), 0.978);
    const ice = keep(
      new MeshStandardMaterial({
        color: 0xffebcb,
        flatShading: true,
        roughness: 0.8,
        transparent: true,
        opacity: 0.74,
      }),
    );
    for (let i = 0; i < 9; i++) {
      const a = (i * TAU) / 9;
      const cube = mesh(
        glass,
        new BoxGeometry(0.125, 0.14, 0.127),
        ice,
        1 + rnd() * 0.035,
        0.215 * Math.cos(a),
        0.215 * Math.sin(a),
      );
      cube.rotation.set(rnd(), rnd(), rnd());
    }
    // Paint the highlights directly onto the plastic.
    const wall = keep(clear.clone());
    wall.opacity = 0.86;
    wall.map = gameTexture(128, 64, (ctx) => {
      ctx.fillStyle = "#fffbeb1c";
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = "#fffff7a0";
      ctx.fillRect(11, 3, 2, 54);
      ctx.fillRect(15, 6, 1, 18);
      ctx.fillRect(112, 4, 3, 46);
      ctx.fillRect(0, 60, 128, 1);
      for (let i = 0; i < 80; i++) {
        const x = Math.floor(rnd() * 128),
          y = 8 + Math.floor(rnd() * 49);
        ctx.fillStyle = "#46132799";
        ctx.fillRect(x, y, 1, 2);
        ctx.fillStyle = "#ffffdece";
        ctx.fillRect(x, y, 1, 1);
      }
    });
    mesh(
      glass,
      new CylinderGeometry(0.36, 0.276, 1.084, facets, 1, true),
      wall,
      0.568,
    ).renderOrder = 1;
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
      new CylinderGeometry(0.029, 0.029, 0.74, 6),
      green,
      1.286,
      -0.035,
      0.01,
    );
    straw.rotation.z = -0.16;
    const hollow = mesh(glass, new CylinderGeometry(0.022, 0.022, 0.002, 6), material(0x001b0f));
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
    mesh(donut, new TorusGeometry(radius, 0.105, 12, 80), dough, 0.105).rotation.x = Math.PI / 2;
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

  const clothes = new Group();
  shadow(clothes, 2.35, 1.95, 0.6);
  const cotton = gameTexture(64, 32, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 64, 32);
    // Baked shadows in the folds, with short angular creases at the corners.
    ctx.fillStyle = "#25275532";
    ctx.fillRect(0, 26, 64, 6);
    ctx.fillRect(0, 0, 64, 3);
    ctx.fillStyle = "#25275558";
    ctx.fillRect(0, 30, 64, 2);
    for (let i = 0; i < 7; i++) {
      ctx.fillRect(i * 2, 25 - i, 4, 2);
      ctx.fillRect(60 - i * 2, 5 + i, 4, 2);
    }
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = "#30294b1a";
      ctx.fillRect(Math.floor(rnd() * 64), Math.floor(rnd() * 32), 2, 1);
    }
  });
  function fabric(color: number) {
    const mat = matte(color);
    mat.map = cotton;
    return mat;
  }

  // The tucked layer sits inside the larger front fold of each shirt.
  function shirt(color: number, y: number, angle: number, x: number) {
    const folded = new Group();
    folded.position.set(x, y, 0);
    folded.rotation.y = angle;
    clothes.add(folded);
    const cloth = fabric(color);
    const phase = rnd() * TAU;
    function fold(w: number, h: number, d: number, offset: number) {
      const geo = new RoundedBoxGeometry(w, h, d, 1, h * 0.42);
      const pos = geo.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i);
        // Let the edges sag and bunch slightly near the tucked sleeves.
        const wave = Math.sin(10 * x + phase + z * 3);
        pos.setXYZ(
          i,
          x + 0.012 * Math.sin(8 * z + phase),
          y + 0.009 * wave - 0.026 * x * x,
          z + 0.017 * wave + 0.008 * Math.sin(22 * x + phase + y * 6),
        );
      }
      geo.computeVertexNormals();
      mesh(folded, geo, cloth, offset);
    }
    fold(1.36, 0.09, 1.08, 0.055);
    fold(1.46, 0.19, 1.21, 0.175);
    return folded;
  }
  shirt(0x313865, 0, 0.09, 0);
  shirt(0x80aef3, 0.254, -0.065, 0.025);
  const top = shirt(0xfff4dd, 0.508, 0.055, -0.016);
  const tag = matte(0xffffff);
  tag.map = gameTexture(12, 16, (ctx) => {
    ctx.fillStyle = "#00472b";
    ctx.scale(0.125, 0.125);
    ctx.fillRect(0, 0, 96, 128);
    ctx.translate(12, 28);
    ctx.scale(1.5, 1.5);
    ctx.fillStyle = "#daff38";
    ctx.fill(mark);
  });
  mesh(top, new BoxGeometry(0.125, 0.166, 0.025), tag, 0.17, -0.45, 0.621);

  const cap = new Group();
  clothes.add(cap);
  cap.position.set(-0.025, 0.77, -0.09);
  cap.rotation.y = -0.43;
  shadow(cap, 1.44, 1.36, 0.58, 0.01);
  const crown = matte(0xffffff);
  crown.map = gameTexture(192, 48, (ctx) => {
    ctx.fillStyle = "#006043";
    ctx.fillRect(0, 0, 192, 48);
    ctx.fillStyle = "#04153466";
    ctx.fillRect(0, 43, 192, 5);
    for (let x = 16; x < 192; x += 32) {
      ctx.fillStyle = "#002431";
      ctx.fillRect(x, 0, 1, 48);
      ctx.fillRect(x - 1, 12, 3, 3);
      ctx.fillStyle = "#a7ccad88";
      for (let y = 0; y < 48; y += 3) ctx.fillRect(x + 1, y, 1, 2);
    }
    ctx.translate(96, 28);
    ctx.scale(0.56, 0.5);
    ctx.translate(-24, -24);
    ctx.fillStyle = "#daff38";
    ctx.fill(mark);
  });
  const dome = new PlaneGeometry(1, 1, facets, 5);
  const vertices = dome.getAttribute("position");
  const uv = dome.getAttribute("uv");
  for (let i = 0; i < vertices.count; i++) {
    const angle = (uv.getX(i) - 0.5) * TAU;
    const t = Math.sin((uv.getY(i) * Math.PI) / 2);
    uv.setY(i, t);
    const radius = 0.51 * Math.sqrt(1 - t ** 3) * (1 - 0.008 * Math.cos(angle * 6));
    vertices.setXYZ(i, radius * Math.sin(angle), 0.59 * t, radius * Math.cos(angle));
  }
  dome.computeVertexNormals();
  mesh(cap, dome, crown);
  const twill = matte(0x00533a);
  ring(cap, twill, 0.505, 0.012, 0.01);
  mesh(cap, new CylinderGeometry(0.044, 0.05, 0.026, 6), twill, 0.594);
  // Curve the visor across its width and round off the two outer corners.
  const visor = new PlaneGeometry(1, 1, 8, 2);
  const brim = visor.getAttribute("position");
  for (let i = 0; i < brim.count; i++) {
    const u = brim.getX(i) * 2,
      v = 0.5 - brim.getY(i);
    brim.setXYZ(
      i,
      0.465 * u,
      0.14 - 0.079 * u * u - 0.045 * v,
      0.18 + v * (0.32 + 0.43 * Math.sqrt(1 - u * u)),
    );
  }
  visor.computeVertexNormals();
  twill.side = DoubleSide;
  mesh(cap, visor, twill);
  return { products, clothes, shadow };
}
