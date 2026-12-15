// Keeps the hero's 3D scene on screen. It owns the canvases (a fresh one per scene: a canvas whose
// context was lost or released can't hand out another) and:
// - swaps scenes only once the new one has drawn its first frame, so a device change never blanks;
// - rebuilds on a fresh canvas when the WebGL context is lost (GPU reset, memory pressure, too many
//   contexts, a backgrounded tab), with backoff, waiting until the tab is visible;
// - keeps a copy of the last good frame (the poster) and shows it only while no scene is on screen,
//   so an outage shows a still of the till instead of an empty table.
// No three.js here: the scene chunk loads on the first build.
import type { SceneView, TabletScene } from "./tablet-scene";
import type { Device } from "./tablet-screens";

const CANVAS_CLASS = "pointer-events-none absolute inset-0 block size-full";
/** First wait before rebuilding after a loss; doubles on each rebuild within the window. */
const REBUILD_MS = 800;
const MAX_REBUILDS = 4;
const REBUILD_WINDOW_MS = 60_000;
/** Copy the frame this long after the last one drawn (a cross-fade draws many). */
const POSTER_MS = 400;

type Entry = { canvas: HTMLCanvasElement; device: Device; scene: TabletScene | null };

export type SceneHostOptions = {
  /** Sizes the canvas. */
  box: HTMLElement;
  /** The device and its stand fit within this element's height. */
  stage: HTMLElement;
  /** Holds the scene canvases. React must not render children into it. */
  layer: HTMLElement;
  /** The last good frame, shown only while no scene is on screen. */
  poster: HTMLCanvasElement;
  device: Device;
  /** The latest view; a new scene starts from it. */
  view: () => SceneView;
  /** No scene could be built and there's no frame to show: show the static fallback. */
  onFail: () => void;
};

export type SceneHost = {
  setDevice: (device: Device) => void;
  setView: (view: SceneView) => void;
  dispose: () => void;
};

export function createSceneHost(o: SceneHostOptions): SceneHost {
  let device = o.device;
  /** The scene on screen. */
  let shown: Entry | null = null;
  /** A scene being built; it replaces `shown` once it has drawn. */
  let next: Entry | null = null;
  let disposed = false;
  let hasPoster = false;
  let waitingForTab = false;
  let rebuildTimer = 0;
  let posterTimer = 0;
  /** When each rebuild after a failure started (ms), within REBUILD_WINDOW_MS. */
  let rebuilds: number[] = [];

  function measure(scene: TabletScene) {
    scene.resize(o.box.clientWidth, o.box.clientHeight, o.stage.clientHeight);
  }

  function showPoster(visible: boolean) {
    o.poster.style.visibility = visible && hasPoster ? "visible" : "";
  }

  function drop(entry: Entry | null) {
    if (!entry) return;
    entry.scene?.dispose();
    entry.scene = null;
    entry.canvas.remove();
    if (entry === shown) shown = null;
    if (entry === next) next = null;
  }

  function build() {
    if (disposed) return;
    drop(next);
    const canvas = document.createElement("canvas");
    canvas.className = CANVAS_CLASS;
    canvas.style.visibility = "hidden";
    o.layer.append(canvas);
    const entry: Entry = { canvas, device, scene: null };
    next = entry;
    import("./tablet-scene").then(
      ({ createTabletScene }) => {
        if (disposed || entry !== next) return;
        try {
          entry.scene = createTabletScene(
            canvas,
            { ...o.view(), device: entry.device },
            {
              onReady: () => promote(entry),
              onFrame: () => {
                if (entry === shown) queuePoster();
              },
              onLost: () => lost(entry),
            },
          );
        } catch {
          failed(entry);
          return;
        }
        measure(entry.scene);
      },
      () => failed(entry),
    );
  }

  // Called from inside the new scene's first render, so the frame and the swap land together.
  function promote(entry: Entry) {
    if (disposed || entry !== next) return;
    drop(shown);
    next = null;
    shown = entry;
    entry.canvas.style.visibility = "";
    showPoster(false);
    queuePoster();
  }

  function lost(entry: Entry) {
    if (disposed) return;
    const wasShown = entry === shown;
    drop(entry);
    if (wasShown) showPoster(true);
    if (!next) scheduleRebuild();
  }

  function failed(entry: Entry) {
    if (disposed) return;
    drop(entry);
    // No WebGL (or no scene chunk) on the first try: the fallback, as before.
    if (!shown && !hasPoster && rebuilds.length === 0) o.onFail();
    else if (!next) scheduleRebuild();
  }

  function scheduleRebuild() {
    window.clearTimeout(rebuildTimer);
    const now = Date.now();
    rebuilds = rebuilds.filter((t) => now - t < REBUILD_WINDOW_MS);
    if (rebuilds.length >= MAX_REBUILDS) {
      // WebGL keeps failing: hold the poster and try again once the window has passed. Without a
      // poster, the fallback.
      if (!shown && !hasPoster) o.onFail();
      else
        rebuildTimer = window.setTimeout(
          scheduleRebuild,
          (rebuilds[0] ?? now) + REBUILD_WINDOW_MS - now,
        );
      return;
    }
    rebuilds.push(now);
    rebuildTimer = window.setTimeout(
      () => {
        if (document.visibilityState === "visible") build();
        else waitingForTab = true;
      },
      REBUILD_MS * 2 ** (rebuilds.length - 1),
    );
  }

  function queuePoster() {
    window.clearTimeout(posterTimer);
    posterTimer = window.setTimeout(() => {
      if (shown?.scene?.snapshot(o.poster)) hasPoster = true;
    }, POSTER_MS);
  }

  const onTab = () => {
    if (document.visibilityState !== "visible" || !waitingForTab) return;
    waitingForTab = false;
    build();
  };
  document.addEventListener("visibilitychange", onTab);

  const ro = new ResizeObserver(() => {
    for (const e of [shown, next]) if (e?.scene) measure(e.scene);
  });
  ro.observe(o.box);
  ro.observe(o.stage);

  build();

  return {
    setDevice(d) {
      if (d === device) return;
      device = d;
      if (shown?.device === d) drop(next);
      else build();
    },
    setView(view) {
      shown?.scene?.setView(view);
      next?.scene?.setView(view);
    },
    dispose() {
      disposed = true;
      window.clearTimeout(rebuildTimer);
      window.clearTimeout(posterTimer);
      document.removeEventListener("visibilitychange", onTab);
      ro.disconnect();
      drop(shown);
      drop(next);
    },
  };
}
