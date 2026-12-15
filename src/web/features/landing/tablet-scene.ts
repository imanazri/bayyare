// Static Three.js café. Render only on resize, asset load or a change to the interactive till.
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
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PMREMGenerator,
  Raycaster,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  VideoTexture,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EXAMPLE_PRODUCTS } from "./content";
import { makeCafe, mulberry32 } from "./stall-props";
import {
  drawScreen,
  hitAreas,
  loadScreenAssets,
  SCREEN,
  type ScreenAssets,
  type ScreenView,
} from "./tablet-screens";
import type { TillAction } from "./till";

export type Rect = { x: number; y: number; w: number; h: number };
export type ScreenMode = "video" | "till";
export type SceneOptions = {
  /** The recorded Sell flow for this device, without extension (public/landing/till-*.mp4/webm). */
  video?: string;
  /** Called when the video can't play (autoplay blocked, decode error): stay on the till. */
  onVideoUnavailable?: () => void;
};

export type TabletScene = {
  /**
   * Size the canvas (CSS px) and fit the device and its stand within `stageHeight`. Returns the
   * device's box on the canvas, in CSS px.
   */
  resize: (w: number, h: number, stageHeight: number) => Rect;
  setView: (view: Omit<ScreenView, "assets" | "device">) => void;
  /** "video" loops the recorded Sell flow on the screen; "till" shows the tappable till. */
  setMode: (mode: ScreenMode) => void;
  /**
   * The till action under a point given in canvas CSS px, if any. While the video plays, any tap
   * on the screen is "wake": it hands the screen to the visitor instead of acting.
   */
  hit: (x: number, y: number) => TillAction | "wake" | null;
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

// Photograph the products before the first frame, sharing the hero's renderer and lighting.
function productPhotos(
  renderer: WebGLRenderer,
  scene: Scene,
  products: ReturnType<typeof makeCafe>["products"],
) {
  const photos: ScreenAssets["photos"] = {};
  renderer.setSize(320, 160, false);
  scene.background = new Color(0xefe7da);
  const camera = new OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 10);
  for (const { id } of EXAMPLE_PRODUCTS) {
    const model = products[id];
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
  scene.background = null;
  return photos;
}

export function createTabletScene(
  canvas: HTMLCanvasElement,
  initial: Omit<ScreenView, "assets">,
  options: SceneOptions = {},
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
  const { products, stand, shadow } = makeCafe(keep);
  let assets: ScreenAssets = { photos: productPhotos(renderer, scene, products) };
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

  // The oak wraps continuously over the eased edge. Oak Veneer 03 by Poly Haven (CC0)
  // https://polyhaven.com/a/oak_veneer_03
  let disposed = false;
  const oak = keep(new MeshStandardMaterial({ color: 0xe7c598, roughness: 0.66 }));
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
  wood.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const tableDepth = 2.72;
  const slab = keep(new RoundedBoxGeometry(40, 0.32, tableDepth, 4, 0.032));
  const pos = slab.getAttribute("position");
  const uv = slab.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / 4 + 0.5, (pos.getY(i) - pos.getZ(i)) / 4 + 0.45);
  }
  const table = new Mesh(slab, oak);
  table.receiveShadow = true;
  scene.add(table);

  const counter = new Group();
  const coffees = new Group();
  coffees.add(products.latte, products.flatWhite);
  counter.add(coffees, stand);
  scene.add(counter);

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

  let view: Omit<ScreenView, "assets"> = initial;
  const screenTex = keep(new CanvasTexture(drawScreen({ ...view, assets })));
  screenTex.colorSpace = SRGBColorSpace;
  const dispW = dev.w - 2 * dev.bezel;
  const dispH = (dispW * SH) / SW;
  const display = keep(new ShapeGeometry(rounded(dispW, dispH, phone ? 0.096 : 0.051)));
  const xy = display.getAttribute("position");
  const coords = display.getAttribute("uv");
  for (let i = 0; i < xy.count; i++) {
    coords.setXY(i, xy.getX(i) / dispW + 0.5, xy.getY(i) / dispH + 0.5);
  }
  const screenMat = keep(new MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  const screen = new Mesh(display, screenMat);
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

  // An elevated, long-lens view exposes the pastries and table while keeping the
  // display almost square to the camera. All sizing below is in world units.
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  const pitch = 0.333;
  camera.position.set(0, Math.sin(pitch) * 10, Math.cos(pitch) * 10);
  camera.lookAt(0, 0, 0);
  const top = dev.y * Math.cos(pitch) + (dev.h / 2) * Math.cos(pitch + unit.rotation.x);
  const bottom = -(depth / 2 + 0.01) * Math.sin(pitch);
  function render() {
    renderer.render(scene, camera);
  }
  function redrawScreen() {
    screenTex.image = drawScreen({ ...view, assets });
    screenTex.needsUpdate = true;
    render();
  }
  // ---------- The recorded Sell flow, looping on the screen until a visitor takes over ----------
  // Rendering stays on demand: one render per decoded video frame while it plays, none when it
  // is paused (till mode, scrolled away, or the tab hidden).
  let mode: ScreenMode = "till";
  let onScreen = true;
  let videoReady = false;
  let video: HTMLVideoElement | null = null;
  let videoTex: VideoTexture | null = null;
  const showingVideo = () => mode === "video" && videoReady && videoTex !== null;
  function applyScreen() {
    const map = showingVideo() && videoTex ? videoTex : screenTex;
    if (screenMat.map !== map) {
      screenMat.map = map;
      screenMat.needsUpdate = true;
    }
    render();
  }
  function onFrame() {
    if (!video || video.paused || disposed) return;
    if (videoTex) videoTex.needsUpdate = true;
    render();
    if (typeof video.requestVideoFrameCallback === "function") {
      video.requestVideoFrameCallback(onFrame);
    } else {
      requestAnimationFrame(onFrame);
    }
  }
  function videoFailed() {
    if (!video) return;
    videoReady = false;
    video.pause();
    video = null;
    applyScreen();
    options.onVideoUnavailable?.();
  }
  function syncPlayback() {
    if (!video) return;
    const want = mode === "video" && onScreen && !document.hidden && !disposed;
    if (want && video.paused) {
      video.play().then(onFrame, videoFailed);
    } else if (!want && !video.paused) {
      video.pause();
    }
  }
  if (options.video) {
    const v = document.createElement("video");
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = "auto";
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    // H.264 where it plays (Safari, most browsers); VP9 for Chromium builds without it.
    const h264 = v.canPlayType('video/mp4; codecs="avc1.640028"') !== "";
    v.src = `${options.video}.${h264 ? "mp4" : "webm"}`;
    v.addEventListener("playing", () => {
      videoReady = true;
      applyScreen();
    });
    v.addEventListener("error", videoFailed);
    video = v;
    videoTex = keep(new VideoTexture(v));
    videoTex.colorSpace = SRGBColorSpace;
  }
  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    syncPlayback();
  });
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", syncPlayback);

  // Redraw once fonts and the USDC logo are in.
  void loadScreenAssets().then((loaded) => {
    if (disposed) return;
    assets = { ...assets, ...loaded };
    redrawScreen();
  });

  let size = { w: 0, h: 0, stageHeight: 0 };
  let deviceBox: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const raycaster = new Raycaster();
  const ndc = new Vector2();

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
      stand.scale.setScalar(propScale);
      stand.position.set(dev.w / 2 + gap + 0.87 * propScale, 0, -0.08);
      coffees.scale.setScalar(propScale);
      coffees.position.x = -dev.w / 2 - gap;
      products.flatWhite.position.set(-0.38, 0, 0.38);
      products.latte.position.set(-Math.min(0.98, side / propScale - 0.36), 0, -0.35);
      renderer.shadowMap.needsUpdate = true;
      render();
      deviceBox = {
        x: left - (dev.w * scale) / 2,
        y: baseline - top * scale,
        w: dev.w * scale,
        h: dev.h * scale * Math.cos(pitch + unit.rotation.x),
      };
      return deviceBox;
    },
    setView(next) {
      view = { ...next, device };
      redrawScreen();
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      if (video && mode === "video") video.currentTime = 0;
      syncPlayback();
      applyScreen();
    },
    hit(x, y) {
      ndc.set((x / size.w) * 2 - 1, -(y / size.h) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const uv = raycaster.intersectObject(screen, false)[0]?.uv;
      if (!uv) return null;
      if (showingVideo()) return "wake";
      const px = uv.x * SW;
      const py = (1 - uv.y) * SH;
      const area = hitAreas(view).find(
        (a) => px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h,
      );
      return area?.action ?? null;
    },
    dispose() {
      disposed = true;
      visibility.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      for (const x of disposables) x.dispose();
      envRT.dispose();
      renderer.dispose();
    },
  };
}
