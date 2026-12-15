// Three.js café. Render on resize, asset load, a change to the till's screen, and during the short
// cross-fade between screens. The only things that move on their own are the steam off the hot cup
// and the condensation on the iced latte (cafe-ambience.ts): they tick at 30 fps while the canvas
// is on screen and the tab is visible, and hold still under reduced motion. It also renders again
// when the canvas scrolls back into view and when the tab comes back. A lost WebGL context is
// reported (`onLost`) rather than patched up in place: three.js re-uploads plain textures on
// restore, but the PMREM environment is a render target that comes back empty (the aluminium turns
// black), and a context that's never restored stays blank. `scene-host.ts` builds a fresh scene.
import {
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  NearestMipmapLinearFilter,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TextureLoader,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { makeDrips, makeSteam } from "./cafe-ambience";
import { EXAMPLE_PRODUCTS } from "./content";
import { makePoweredSigns, SIGN } from "./powered-signs";
import { makeSolanaSticker, STICKER } from "./solana-sticker";
import { makeStallProps, mulberry32 } from "./stall-props";
import {
  drawScreen,
  loadScreenAssets,
  SCREEN,
  type ScreenAssets,
  type ScreenView,
} from "./tablet-screens";
import type { ScreenName } from "./till";

export type Rect = { x: number; y: number; w: number; h: number };
/**
 * "demo" shows photos of the real app's Sell screens (taps only wake the till); "till" is the
 * visitor's canvas-drawn till.
 */
export type ScreenMode = "demo" | "till";
export type SceneView = Omit<ScreenView, "assets" | "device"> & { mode: ScreenMode };

export type SceneHooks = {
  /** The first frame is on the canvas. */
  onReady?: () => void;
  /** A frame was drawn (several per cross-fade). */
  onFrame?: () => void;
  /** The WebGL context was lost: this scene won't draw again. */
  onLost?: () => void;
};

export type TabletScene = {
  /**
   * Size the canvas (CSS px) and fit the device and its stand within `stageHeight`. Returns the
   * device's box on the canvas, in CSS px.
   */
  resize: (w: number, h: number, stageHeight: number) => Rect;
  /** A new screen or mode cross-fades in; a change on the same screen redraws in place. */
  setView: (view: SceneView) => void;
  /** Draw the current frame again. */
  redraw: () => void;
  /** Copy the current frame into `into` (resized to match). False if there's nothing to copy. */
  snapshot: (into: HTMLCanvasElement) => boolean;
  dispose: () => void;
};

const DEVICE = {
  tablet: { w: 2.34, h: 1.65, r: 0.119, bezel: 0.093, y: 1.115, foot: 1.05 },
  phone: { w: 0.87, h: 1.668, r: 0.13, bezel: 0.04, y: 1.082, foot: 0.59 },
} as const;

function rounded(w: number, h: number, r: number) {
  const shape = new Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  shape.absarc(x, y, r, 0, Math.PI / 2, false);
  shape.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
  shape.absarc(x, -y, r, Math.PI * 1.5, 2 * Math.PI, false);
  return shape;
}

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

/** Brushed aluminium: fine horizontal grain, with soft reflections. */
function brushed(): HTMLCanvasElement {
  const [c, ctx] = canvasOf(512, 512);
  if (!ctx) return c;
  const rnd = mulberry32(7);
  const g = ctx.createLinearGradient(0, 0, 512, 128);
  g.addColorStop(0, "#8e9097");
  g.addColorStop(0.16, "#f8fafc");
  g.addColorStop(0.52, "#aeafb4");
  g.addColorStop(0.82, "#edeff6");
  g.addColorStop(1, "#a4a6ab");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const g = 186 + Math.floor(rnd() * 60);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 5},${0.07 + rnd() * 0.15})`;
    ctx.fillRect(rnd() * 512 - 60, rnd() * 512, 60 + rnd() * 380, 1);
  }
  return c;
}

/** A screen photo at the screen's size, with an "Example" pill at the top centre. */
function stampExample(img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvasOf(w, h);
  if (!ctx) return c;
  ctx.drawImage(img, 0, 0, w, h);
  const u = w / (w > h ? 1600 : 750); // a hair bigger on the phone, which shows it smaller
  ctx.font = `600 ${Math.round(22 * u)}px "Katagami Text", ui-sans-serif, system-ui, sans-serif`;
  const label = "EXAMPLE";
  const pw = ctx.measureText(label).width + 36 * u;
  const ph = 42 * u;
  const x = (w - pw) / 2;
  const y = 18 * u;
  ctx.fillStyle = "#0b0b0b";
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, ph / 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, w / 2, y + ph / 2 + u);
  return c;
}

// Photograph the products for the canvas-drawn till, in a scene of their own (clones share the
// models' geometry and materials) lit like the hero's, with the hero's renderer at 1×.
function productPhotos(
  renderer: WebGLRenderer,
  env: Scene["environment"],
  lights: DirectionalLight[],
  products: ReturnType<typeof makeStallProps>["products"],
) {
  const photos: ScreenAssets["photos"] = {};
  const scene = new Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.47;
  scene.background = new Color(0xefe7da);
  for (const light of lights) {
    const copy = light.clone();
    copy.castShadow = false;
    scene.add(copy);
  }
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(320, 160, false);
  const camera = new OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 10);
  for (const { id } of EXAMPLE_PRODUCTS) {
    const model = products[id].clone();
    model.position.set(0, 0, 0);
    const tall = id === "latte" || id === "flatWhite" || id === "kopi";
    const height = id === "latte" ? 1.66 : tall ? 1 : id === "croissant" ? 0.28 : 0.21;
    const target = height / 2;
    camera.position.set(0, target + (tall ? 1.1 : 3.6), 4);
    camera.lookAt(0, target, 0);
    camera.zoom = tall ? 0.9 / height : 1.46;
    camera.updateProjectionMatrix();
    scene.add(model);
    renderer.render(scene, camera);
    const [photo, ctx] = canvasOf(320, 160);
    ctx?.drawImage(renderer.domElement, 0, 0);
    photos[id] = photo;
    scene.remove(model);
  }
  renderer.setPixelRatio(ratio);
  return photos;
}

export function createTabletScene(
  canvas: HTMLCanvasElement,
  initial: SceneView & { device: ScreenView["device"] },
  hooks: SceneHooks = {},
): TabletScene {
  const device = initial.device;
  const dev = DEVICE[device];
  const { w: SW, h: SH } = SCREEN[device];
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.47;

  const disposables: { dispose: () => void }[] = [];
  function keep<T extends { dispose: () => void }>(x: T): T {
    disposables.push(x);
    return x;
  }
  const key = new DirectionalLight(0xfff5e9, 2.3);
  key.position.set(-4, 6, 3);
  const rim = new DirectionalLight(0xfff8eb, 0.86);
  rim.position.set(2, 2, -4);
  scene.add(key, rim);
  const { products, clothes, shadow } = makeStallProps(keep);
  // The product photos only feed the canvas-drawn till: made when it's first needed, or when
  // the page goes idle after the first frame (they cost a few hundred ms of shader compiling).
  let assets: ScreenAssets = {};
  const phone = device === "phone";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 1024);
  Object.assign(key.shadow.camera, {
    left: -4,
    right: 4,
    top: 2.6,
    bottom: -2.6,
    near: 1,
    far: 15,
  });
  key.shadow.normalBias = 0.004;
  key.shadow.bias = -0.00025;
  key.shadow.radius = 12;
  key.shadow.intensity = 0.82;
  keep(key.shadow);

  // Low-resolution plank texture adapted from Oak Veneer 03 by Poly Haven (CC0)
  // https://polyhaven.com/a/oak_veneer_03
  let disposed = false;
  const oak = keep(
    new MeshStandardMaterial({
      color: 0xe5ae73,
      roughness: 1,
      flatShading: true,
      envMapIntensity: 0.34,
    }),
  );
  const wood = keep(
    new TextureLoader().load("/landing/oak.webp", () => {
      if (disposed) return;
      oak.color.set(0xfffdf8);
      oak.map = wood;
      oak.needsUpdate = true;
      render();
    }),
  );
  wood.colorSpace = SRGBColorSpace;
  wood.wrapS = wood.wrapT = RepeatWrapping;
  wood.magFilter = NearestFilter;
  wood.minFilter = NearestMipmapLinearFilter;
  const tableDepth = 2.72;
  const slab = keep(new RoundedBoxGeometry(40, 0.32, tableDepth, 1, 0.05));
  const pos = slab.getAttribute("position");
  const uv = slab.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    // Fit four planks across the top and continue the grain over the bevel.
    uv.setXY(
      i,
      pos.getX(i) / (2 * tableDepth) + 0.5,
      (pos.getY(i) - 0.16 - pos.getZ(i)) / tableDepth + 0.5,
    );
  }
  const table = new Mesh(slab, oak);
  table.receiveShadow = true;
  scene.add(table);

  const counter = new Group();
  const coffees = new Group();
  coffees.add(products.latte, products.flatWhite);
  // Kept out of the product groups so the till's product photos stay still lifes.
  const steam = makeSteam(keep);
  const drips = makeDrips(keep);
  coffees.add(steam.group, drips.group);
  const AMBIENT_T0 = 6;
  steam.update(AMBIENT_T0);
  drips.update(AMBIENT_T0);
  counter.add(coffees, clothes);
  scene.add(counter);
  // "Powered by" table tents; their faces repaint once the logos and font are in.
  const signs = makePoweredSigns(keep, shadow);
  counter.add(signs.solanaPay, signs.coingecko);
  // A "WE LOVE SOLANA" sticker on the table in front of the stand.
  const { sticker, ready: stickerReady } = makeSolanaSticker(keep);
  counter.add(sticker);
  void Promise.all([signs.ready, stickerReady]).then(() => {
    if (!disposed) render();
  });

  const grain = keep(new CanvasTexture(brushed()));
  grain.colorSpace = SRGBColorSpace;
  grain.wrapS = grain.wrapT = RepeatWrapping;
  const metal = keep(new MeshStandardMaterial({ map: grain, metalness: 0.7, roughness: 0.3 }));
  const polished = keep(
    new MeshStandardMaterial({ color: 0xefeff2, metalness: 0.93, roughness: 0.16 }),
  );
  const black = keep(
    new MeshStandardMaterial({
      color: 0x08090b,
      metalness: 0.32,
      roughness: 0.59,
      envMapIntensity: 0.042,
    }),
  );
  const unit = new Group();
  // A bevel independent of the corner radius keeps the housing thin even on the phone.
  const body = new Mesh(
    keep(
      new ExtrudeGeometry(rounded(dev.w - 0.03, dev.h - 0.03, dev.r - 0.015), {
        depth: 0.066,
        bevelSize: 0.015,
        bevelThickness: 0.015,
        bevelSegments: 5,
      }),
    ),
    [metal, polished],
  );
  body.position.z = -0.048;
  body.castShadow = true;
  unit.add(body);
  const glassInset = phone ? 0.014 : 0.041;
  const glass = new Mesh(
    keep(
      new ShapeGeometry(
        rounded(dev.w - 2 * glassInset, dev.h - 2 * glassInset, dev.r - glassInset),
      ),
    ),
    black,
  );
  glass.position.z = 0.035;
  unit.add(glass);

  let view: SceneView & { device: ScreenView["device"] } = initial;
  // Everything the screen shows is painted into one canvas of a fixed size.
  const [face, faceCtx] = canvasOf(SW, SH);
  const screenTex = keep(new CanvasTexture(face));
  screenTex.colorSpace = SRGBColorSpace;
  const dispW = dev.w - 2 * dev.bezel;
  const dispH = (dispW * SH) / SW;
  const display = keep(new ShapeGeometry(rounded(dispW, dispH, phone ? 0.096 : 0.051)));
  const xy = display.getAttribute("position");
  const coords = display.getAttribute("uv");
  for (let i = 0; i < xy.count; i++) {
    coords.setXY(i, xy.getX(i) / dispW + 0.5, xy.getY(i) / dispH + 0.5);
  }
  const screen = new Mesh(
    display,
    keep(new MeshBasicMaterial({ map: screenTex, toneMapped: false })),
  );
  screen.position.z = 0.037;
  unit.add(screen);
  const lens = new Mesh(keep(new CircleGeometry(0.012, 24)), polished);
  lens.position.set(0, dev.h / 2 - (phone ? 0.031 : 0.065), 0.039);
  unit.add(lens);
  const pupil = new Mesh(keep(new CircleGeometry(0.008, 24)), black);
  pupil.position.copy(lens.position);
  pupil.position.z += 0.001;
  unit.add(pupil);
  unit.rotation.x = -0.22;
  unit.position.y = dev.y;
  scene.add(unit);

  const depth = phone ? 0.55 : 0.77;
  const base = new Mesh(keep(new RoundedBoxGeometry(dev.foot, 0.06, depth, 5, 0.029)), metal);
  base.position.set(0, 0.038, 0.01);
  base.receiveShadow = base.castShadow = true;
  const rubber = new Mesh(
    keep(new RoundedBoxGeometry(dev.foot - 0.05, 0.016, depth - 0.05, 2, 0.008)),
    black,
  );
  rubber.position.y = 0.008;
  const neck = new Mesh(
    keep(new RoundedBoxGeometry(dev.foot * 0.54, 1.08, 0.105, 4, 0.038)),
    metal,
  );
  neck.position.set(0, 0.54, -0.167);
  neck.rotation.x = 0.105;
  neck.castShadow = neck.receiveShadow = true;
  counter.add(base, rubber, neck);
  shadow(counter, dev.foot * 1.95, depth * 1.85, 0.66);
  shadow(counter, dev.w * 1.6, 1.85, 0.23, 0, 0, -0.1);

  // An elevated, long-lens view exposes the clothing and table while keeping the
  // display almost square to the camera. All sizing below is in world units.
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  const pitch = 0.333;
  camera.position.set(0, Math.sin(pitch) * 10, Math.cos(pitch) * 10);
  camera.lookAt(0, 0, 0);
  const top = dev.y * Math.cos(pitch) + (dev.h / 2) * Math.cos(pitch + unit.rotation.x);
  const bottom = -(depth / 2 + 0.01) * Math.sin(pitch);
  // Compile every shader before the first frame without blocking the page (parallel shader
  // compile where the browser has it); until then a render is a no-op. compileAsync never settles
  // if the context is lost mid-compile (the completion status reads null forever), so a timer also
  // ends the wait: the first render then compiles whatever is left.
  let size = { w: 0, h: 0, stageHeight: 0 };
  let compiled = false;
  let ready = false;
  const gl = renderer.getContext();
  const live = () => !disposed && !gl.isContextLost();
  /** `ambient`: a steam/drip tick. It never draws the first frame and isn't reported. */
  function render(ambient = false) {
    if (!compiled || !live() || (ambient && !ready)) return;
    renderer.render(scene, camera);
    if (!size.w || ambient) return;
    if (!ready) {
      ready = true;
      hooks.onReady?.();
    }
    hooks.onFrame?.();
  }
  const compileDone = () => {
    window.clearTimeout(compileTimer);
    if (compiled) return;
    compiled = true;
    render();
    wakeAmbient();
  };
  const compileTimer = window.setTimeout(compileDone, 2500);
  renderer.compileAsync(scene, camera).then(compileDone, compileDone);
  function ensurePhotos() {
    if (assets.photos || disposed) return;
    assets = {
      ...assets,
      photos: productPhotos(renderer, scene.environment, [key, rim], products),
    };
    // Resizing back clears the canvas: draw the scene again.
    if (size.w) {
      renderer.setSize(size.w, size.h, false);
      render();
    }
  }
  // Photos of the real Sell screens, zoomed in (scripts/capture-landing-screens.ts), each stamped
  // "Example". Until they load, the demo shows the drawn screens.
  // One at a time, the one on screen first, so the first doesn't share the connection.
  const shots: Partial<Record<ScreenName, HTMLCanvasElement>> = {};
  const order: ScreenName[] = ["till", "qr", "paid"];
  order.sort((a, b) => Number(b === initial.screen) - Number(a === initial.screen));
  void (async () => {
    for (const name of order) {
      const img = new Image();
      img.src = `/landing/screens/${device}-${name}.jpg`;
      try {
        await img.decode();
      } catch {
        continue;
      }
      if (disposed) return;
      shots[name] = stampExample(img, SW, SH);
      if (view.mode === "demo" && view.screen === name) show(false);
    }
  })();
  function source(): CanvasImageSource {
    if (view.mode === "demo") return shots[view.screen] ?? drawScreen({ ...view, assets });
    ensurePhotos();
    return drawScreen({ ...view, assets });
  }
  /** Paint `src`, with `prev` on top at `fade` opacity while a cross-fade runs. */
  function paint(src: CanvasImageSource, prev?: CanvasImageSource, fade = 0) {
    if (!faceCtx) return;
    faceCtx.clearRect(0, 0, SW, SH);
    faceCtx.drawImage(src, 0, 0, SW, SH);
    if (prev && fade > 0) {
      faceCtx.globalAlpha = fade;
      faceCtx.drawImage(prev, 0, 0, SW, SH);
      faceCtx.globalAlpha = 1;
    }
    screenTex.needsUpdate = true;
    render();
  }

  // The cross-fade: the last screen fades out over the next one. Colour only; nothing moves.
  const FADE_MS = 480;
  const easeInOut = (t: number) => t * t * (3 - 2 * t);
  let shown: CanvasImageSource = face;
  let fadeFrame = 0;
  function show(crossFade: boolean) {
    cancelAnimationFrame(fadeFrame);
    const next = source();
    const prev = shown;
    shown = next;
    if (!crossFade || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(next);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      if (disposed) return;
      const t = Math.min(1, (now - t0) / FADE_MS);
      paint(next, prev, 1 - easeInOut(t));
      if (t < 1) fadeFrame = requestAnimationFrame(step);
    };
    fadeFrame = requestAnimationFrame(step);
  }
  show(false);

  // Redraw once fonts and the USDC logo are in.
  void loadScreenAssets().then((loaded) => {
    if (disposed) return;
    assets = { ...assets, ...loaded };
    show(false);
  });

  // Steam and drips: 30 fps, only while someone can see them.
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const AMBIENT_MS = 1000 / 30;
  let onScreen = false;
  let ambientFrame = 0;
  let ambientT0 = 0;
  let lastTick = 0;
  let ambientSeconds = AMBIENT_T0;
  const animating = () =>
    compiled && live() && onScreen && document.visibilityState === "visible" && !still.matches;
  function tick(now: number) {
    ambientFrame = 0;
    if (!animating()) return;
    if (now - lastTick >= AMBIENT_MS - 2) {
      lastTick = now;
      ambientSeconds = AMBIENT_T0 + (now - ambientT0) / 1000;
      steam.update(ambientSeconds);
      drips.update(ambientSeconds);
      render(true);
    }
    ambientFrame = requestAnimationFrame(tick);
  }
  function wakeAmbient() {
    if (ambientFrame || !animating()) return;
    // Pick up where it paused rather than jumping ahead by the time it was off screen.
    ambientT0 = performance.now() - (ambientSeconds - AMBIENT_T0) * 1000;
    ambientFrame = requestAnimationFrame(tick);
  }
  still.addEventListener("change", wakeAmbient);

  // Redraw when the canvas scrolls back into view or the tab comes back: browsers may drop an
  // idle canvas's pixels to save GPU memory.
  const onView = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    if (onScreen) {
      render();
      wakeAmbient();
    }
  });
  onView.observe(canvas);
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    render();
    wakeAmbient();
  };
  document.addEventListener("visibilitychange", onVisible);
  const onLost = () => {
    cancelAnimationFrame(fadeFrame);
    cancelAnimationFrame(ambientFrame);
    ambientFrame = 0;
    if (!disposed) hooks.onLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  let photosQueued = false;
  let deviceBox: Rect = { x: 0, y: 0, w: 0, h: 0 };

  return {
    resize(w, h, stageHeight) {
      if (!w || !stageHeight || (size.w === w && size.h === h && size.stageHeight === stageHeight))
        return deviceBox;
      size = { w, h, stageHeight };
      renderer.setSize(w, h, false);

      const scale = Math.min(
        stageHeight / (top - bottom),
        w / (phone ? 1.96 : 4.25),
        phone ? 247 : 295,
      );
      const left = w / 2;
      const baseline = stageHeight + bottom * scale;
      camera.left = -left / scale;
      camera.right = (w - left) / scale;
      camera.top = baseline / scale;
      camera.bottom = (baseline - h) / scale;
      camera.updateProjectionMatrix();
      // Leave a strip of end grain visible below the top, regardless of device scale.
      const front = ((h - baseline) / scale - 0.112) / Math.sin(pitch);
      table.position.set(0, -0.16, front - tableDepth / 2);

      // Compress and stagger the cups on narrow screens, leaving the display clear.
      const side = (w / scale - dev.w) / 2;
      const propScale = Math.min(0.99, Math.max(phone ? 0.48 : 0.68, side / 1.91));
      const gap = Math.min(0.29, Math.max(phone ? 0.035 : 0.07, (side - 1.74 * propScale) * 0.48));
      const stackScale = Math.min(propScale, (side - gap) / 1.68);
      clothes.scale.setScalar(stackScale);
      clothes.position.set(dev.w / 2 + gap + 0.82 * stackScale, 0, -0.08);
      coffees.scale.setScalar(propScale);
      coffees.position.x = -dev.w / 2 - gap;
      products.flatWhite.position.set(-0.38, 0, 0.38);
      products.latte.position.set(-Math.min(0.98, side / propScale - 0.36), 0, -0.35);
      steam.group.position.copy(products.flatWhite.position);
      drips.group.position.copy(products.latte.position);
      // The tents stand under the device's lower corners, either side of the stand (in front of
      // the side props on a phone, where there's no room under it), turned in a little.
      const signScale = phone ? 0.72 : 1;
      const signX = phone
        ? dev.w / 2 + gap + 0.2
        : dev.foot / 2 + 0.07 + (SIGN.w / 2) * Math.cos(0.22);
      const signZ = phone ? 0.5 : 0.3;
      for (const [sign, dir] of [
        [signs.solanaPay, -1],
        [signs.coingecko, 1],
      ] as const) {
        sign.scale.setScalar(signScale);
        sign.position.set(dir * signX, 0, signZ);
        sign.rotation.y = -dir * 0.22;
      }
      // The sticker fills the strip of table between the stand's base and the front edge.
      const baseFront = 0.01 + depth / 2;
      const stickerScale = Math.min(phone ? 0.55 : 1, (front - baseFront - 0.08) / STICKER.d);
      sticker.visible = stickerScale > 0.3;
      sticker.scale.setScalar(Math.max(0.01, stickerScale));
      sticker.position.set(0, 0.002, baseFront + 0.05 + (STICKER.d * stickerScale) / 2);
      sticker.rotation.z = 0.045;
      renderer.shadowMap.needsUpdate = true;
      render();
      if (!photosQueued) {
        photosQueued = true;
        const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1));
        window.setTimeout(() => idle(() => ensurePhotos()), 4000);
      }
      deviceBox = {
        x: left - (dev.w * scale) / 2,
        y: baseline - top * scale,
        w: dev.w * scale,
        h: dev.h * scale * Math.cos(pitch + unit.rotation.x),
      };
      return deviceBox;
    },
    setView(next) {
      const crossFade = next.screen !== view.screen || next.mode !== view.mode;
      view = { ...next, device };
      show(crossFade);
    },
    redraw: () => render(),
    snapshot(into) {
      if (!ready || !live()) return false;
      // Draw and copy in one task: the drawing buffer is only readable until it's composited.
      renderer.render(scene, camera);
      const { width, height } = canvas;
      if (into.width !== width || into.height !== height) {
        into.width = width;
        into.height = height;
      }
      const ctx = into.getContext("2d");
      if (!ctx) return false;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(canvas, 0, 0);
      return true;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(compileTimer);
      cancelAnimationFrame(fadeFrame);
      cancelAnimationFrame(ambientFrame);
      still.removeEventListener("change", wakeAmbient);
      onView.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      // Before forceContextLoss below, which fires "webglcontextlost".
      canvas.removeEventListener("webglcontextlost", onLost);
      for (const x of disposables) x.dispose();
      envRT.dispose();
      renderer.dispose();
      // Free the GL context now rather than at garbage collection (browsers cap live contexts).
      if (!gl.isContextLost()) renderer.forceContextLoss();
    },
  };
}
