import { type MouseEvent, type Ref, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { EXAMPLE_PRODUCTS, quoteCart } from "./content";
import { QrSvg } from "./QrSvg";
import { qrMatrix } from "./qr-matrix";
import type { Rect, TabletScene } from "./tablet-scene";
import type { Device } from "./tablet-screens";
import { INITIAL_TILL, type TillAction, type TillState, tillReducer } from "./till";

// The device display and the keyboard controls share the same demo cart.
const NETWORK_NAME = "Solana";
const ORIGIN = typeof window === "undefined" ? "" : window.location.origin;
const PHONE_QUERY = "(max-width: 639px)";
const HINT_MS = 1600;

function useDevice(): Device {
  const [phone, setPhone] = useState(
    () => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone ? "phone" : "tablet";
}

export function LandingPosDemo() {
  const sceneBox = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<TabletScene | null>(null);
  const keys = useRef<HTMLFieldSetElement>(null);
  const [fallback, setFallback] = useState(false);
  const [deviceBox, setDeviceBox] = useState<Rect | null>(null);
  const [hint, setHint] = useState(false);
  const device = useDevice();
  const [till, dispatch] = useReducer(tillReducer, INITIAL_TILL);
  const quote = useMemo(() => quoteCart(till.cart), [till.cart]);
  const qr = useMemo(() => qrMatrix(ORIGIN), []);
  const view = { device, screen: till.screen, quote, qr, network: NETWORK_NAME, hint };
  const viewRef = useRef(view);
  viewRef.current = view;

  // Mount the scene (again when the device changes); it reads the latest view when it's ready.
  useEffect(() => {
    const container = sceneBox.current;
    const stageEl = stage.current;
    const canvasEl = canvas.current;
    if (!container || !stageEl || !canvasEl) return;
    let disposed = false;
    const cleanups: (() => void)[] = [];

    import("./tablet-scene")
      .then(({ createTabletScene }) => {
        if (disposed) return;
        let s: TabletScene;
        try {
          s = createTabletScene(canvasEl, { ...viewRef.current, device });
        } catch {
          setFallback(true);
          return;
        }
        sceneRef.current = s;
        const measure = () => {
          const d = s.resize(container.clientWidth, container.clientHeight, stageEl.clientHeight);
          setDeviceBox((prev) =>
            prev &&
            Math.abs(prev.x - d.x) < 0.5 &&
            Math.abs(prev.y - d.y) < 0.5 &&
            Math.abs(prev.w - d.w) < 0.5
              ? prev
              : d,
          );
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(container);
        ro.observe(stageEl);
        cleanups.push(() => ro.disconnect());

        // Taps on the 3D screen. The pointer shows a hand over anything tappable.
        const local = (e: PointerEvent) => {
          const r = canvasEl.getBoundingClientRect();
          return [e.clientX - r.left, e.clientY - r.top] as const;
        };
        // A tap, not the end of a scroll: the pointer must lift near where it went down.
        let down: readonly [number, number] | null = null;
        const onDown = (e: PointerEvent) => {
          down = e.button === 0 ? [e.clientX, e.clientY] : null;
        };
        const onUp = (e: PointerEvent) => {
          const from = down;
          down = null;
          if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) return;
          const action = s.hit(...local(e));
          if (action) dispatch(action);
        };
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse") return;
          canvasEl.style.cursor = s.hit(...local(e)) ? "pointer" : "";
        };
        const onCancel = () => {
          down = null;
        };
        canvasEl.addEventListener("pointercancel", onCancel);
        canvasEl.addEventListener("pointerdown", onDown);
        canvasEl.addEventListener("pointerup", onUp);
        canvasEl.addEventListener("pointermove", onMove);
        cleanups.push(() => {
          canvasEl.removeEventListener("pointercancel", onCancel);
          canvasEl.removeEventListener("pointerdown", onDown);
          canvasEl.removeEventListener("pointerup", onUp);
          canvasEl.removeEventListener("pointermove", onMove);
        });
      })
      .catch(() => {
        if (!disposed) setFallback(true);
      });

    return () => {
      disposed = true;
      for (const fn of cleanups) fn();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [device]);

  // Redraw the screen whenever the till changes.
  useEffect(() => {
    sceneRef.current?.setView({ screen: till.screen, quote, qr, network: NETWORK_NAME, hint });
  }, [till.screen, quote, qr, hint]);

  // "Try me" rings what's tappable for a moment; from the keyboard it opens the till's buttons.
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(false), HINT_MS);
    return () => window.clearTimeout(t);
  }, [hint]);
  const tryMe = (e: MouseEvent) => {
    setHint(true);
    if (e.detail === 0) keys.current?.querySelector("button")?.focus();
  };

  return (
    <section
      id="pos-demo"
      aria-labelledby="pos-demo-title"
      className="relative col-span-full overflow-hidden bg-white"
    >
      <h2
        id="pos-demo-title"
        className="px-5 pt-6 text-center font-semibold text-2xl tracking-tight"
      >
        Try the POS demo
      </h2>

      {/* Fit the terminal above the front edge of the table. */}
      <div ref={sceneBox} className="relative mt-10 pb-12 sm:mt-8 sm:pb-14">
        <div
          ref={stage}
          aria-hidden="true"
          className="h-[min(98vw,26rem)] sm:h-[clamp(19rem,min(46vw,calc(100svh-14rem)),29rem)]"
        >
          {fallback && (
            <div className="flex h-full items-center justify-center">
              <QrSvg value={ORIGIN} label="" className="size-40 p-3 text-neutral-900" />
            </div>
          )}
        </div>
        <div aria-hidden="true" className="absolute inset-0 z-10" hidden={fallback}>
          <canvas ref={canvas} className="block size-full touch-manipulation" />
        </div>

        {!fallback && deviceBox && (
          <button
            type="button"
            onClick={tryMe}
            aria-label="Try me: tap the example register"
            style={{ left: deviceBox.x, top: deviceBox.y }}
            className="absolute z-30 inline-flex min-h-11 -translate-x-1/2 -translate-y-2/3 sm:-translate-x-1/3 sm:-translate-y-1/2 -rotate-6 items-center rounded-full bg-[#dbfa3d] px-4 font-semibold text-neutral-900 text-sm uppercase tracking-wide shadow-[0_6px_16px_rgba(0,0,0,.18)] ring-2 ring-white transition-colors hover:bg-[#e4ff70] focus-visible:outline-2 focus-visible:outline-neutral-900 focus-visible:outline-offset-2"
          >
            Try me
          </button>
        )}
      </div>

      {!fallback && (
        <TillKeys ref={keys} till={till} dispatch={dispatch} summary={describe(till, quote)} />
      )}
    </section>
  );
}

function describe(till: TillState, quote: ReturnType<typeof quoteCart>): string {
  if (till.screen === "qr")
    return `Example checkout for ${quote.usdcLabel} (≈ ${quote.totalLabel}).`;
  if (till.screen === "paid") return `Paid: ${quote.usdcLabel} (≈ ${quote.totalLabel}). Example.`;
  if (quote.count === 0) return "Cart empty.";
  return `Cart: ${quote.count} ${quote.count === 1 ? "item" : "items"}, ${quote.totalLabel}.`;
}

/**
 * The till for keyboard and screen-reader users: the same actions as the 3D screen, as buttons.
 * Hidden until one is focused; the live region reads out what the screen shows.
 */
function TillKeys({
  ref,
  till,
  dispatch,
  summary,
}: {
  ref: Ref<HTMLFieldSetElement>;
  till: TillState;
  dispatch: (a: TillAction) => void;
  summary: string;
}) {
  const key =
    "min-h-11 rounded-full bg-white px-4 text-sm font-medium text-neutral-900 shadow-sm ring-1 ring-neutral-200 focus-visible:outline-2 focus-visible:outline-neutral-900";
  return (
    <fieldset
      ref={ref}
      aria-label="Try the till (example)"
      className="sr-only z-40 m-0 border-0 p-0 focus-within:not-sr-only focus-within:absolute focus-within:inset-x-5 focus-within:bottom-28 focus-within:flex focus-within:flex-wrap focus-within:justify-center focus-within:gap-2"
    >
      <p aria-live="polite" className="sr-only">
        {summary}
      </p>
      {till.screen === "till" && (
        <>
          {EXAMPLE_PRODUCTS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={key}
              onClick={() => dispatch({ type: "add", id: p.id })}
            >
              Add {p.name}
            </button>
          ))}
          {till.cart.length > 0 && (
            <>
              <button type="button" className={key} onClick={() => dispatch({ type: "showQr" })}>
                Show QR
              </button>
              <button type="button" className={key} onClick={() => dispatch({ type: "clear" })}>
                Clear cart
              </button>
            </>
          )}
        </>
      )}
      {till.screen === "qr" && (
        <>
          <button type="button" className={key} onClick={() => dispatch({ type: "pay" })}>
            Customer pays (demo)
          </button>
          <button type="button" className={key} onClick={() => dispatch({ type: "cancel" })}>
            Cancel
          </button>
        </>
      )}
      {till.screen === "paid" && (
        <button type="button" className={key} onClick={() => dispatch({ type: "newSale" })}>
          New sale
        </button>
      )}
    </fieldset>
  );
}
