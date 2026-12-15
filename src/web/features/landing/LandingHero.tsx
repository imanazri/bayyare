import { Logo } from "@web/components/layout/Logo";
import { NETWORK_NAME } from "@web/components/ui/network";
import { useReducedMotion } from "@web/lib/useReducedMotion";
import { cn } from "@web/lib/utils";
import { type Ref, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import tape from "./assets/tape.webp";
import { COPY, EXAMPLE_CART, EXAMPLE_PRODUCTS, quoteCart } from "./content";
import { HeroBackdrop } from "./HeroBackdrop";
import { QrSvg } from "./QrSvg";
import { qrMatrix } from "./qr-matrix";
import { StartButton } from "./StartButton";
import { createSceneHost, type SceneHost } from "./scene-host";
import type { ScreenMode } from "./tablet-scene";
import type { Device } from "./tablet-screens";
import {
  INITIAL_TILL,
  type ScreenName,
  type TillAction,
  type TillState,
  tillReducer,
} from "./till";
import { useStart } from "./useStart";

// Hero (Figma: hakatun, Frame 32): centred heading, sub and Start selling, then a café table
// with the till on it: a brushed-aluminium tablet facing the viewer (a phone on small screens).
// The screen cycles photos of the real app's Sell screens, zoomed in (the cart, the QR, Paid;
// labelled "Example"), cross-fading between them. The 3D till ignores clicks and taps. Keyboard and
// screen-reader users can still drive it with hidden till keys (add products, Show QR, mark it paid
// as a labelled demo, New sale): the first key hands the screen over, and it goes back to the
// cycle after IDLE_MS without input (no cycle under reduced motion). A live region says what the
// screen shows. The scene is its own chunk, loaded after this paints. `scene-host.ts` keeps it on
// screen through device changes and lost WebGL contexts; without WebGL a QR of this site stands in.
// Every amount is an example at a fixed rate, and the QR only ever encodes the site's origin.
// Behind the table, a still of a pop-up crowd (HeroBackdrop) replaces the plain white.

const ORIGIN = typeof window === "undefined" ? "" : window.location.origin;
const PHONE_QUERY = "(max-width: 639px)";
const IDLE_MS = 20_000;
/** The demo cycle: each screen and how long it holds (ms). */
const DEMO: readonly { screen: ScreenName; ms: number }[] = [
  { screen: "till", ms: 3200 },
  { screen: "qr", ms: 3200 },
  { screen: "paid", ms: 2600 },
];
const DEMO_QUOTE = quoteCart(EXAMPLE_CART);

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

export function LandingHero() {
  const { start, signIn } = useStart();
  const sceneBox = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLCanvasElement>(null);
  const host = useRef<SceneHost | null>(null);
  const keys = useRef<HTMLFieldSetElement>(null);
  const [fallback, setFallback] = useState(false);
  const device = useDevice();
  const reducedMotion = useReducedMotion();
  const [mode, setMode] = useState<ScreenMode>(reducedMotion ? "till" : "demo");
  const [demoStep, setDemoStep] = useState(0);
  /** When the visitor last used the till (ms); the idle clock runs from here. */
  const [touched, setTouched] = useState(0);
  /** The visitor is using the till: show it, and restart the idle clock. */
  const wake = useCallback(() => {
    setMode("till");
    setTouched(Date.now());
  }, []);
  const act = useCallback(
    (a: TillAction) => {
      wake();
      dispatch(a);
    },
    [wake],
  );
  const [till, dispatch] = useReducer(tillReducer, INITIAL_TILL);
  const demo = mode === "demo";
  const tillQuote = useMemo(() => quoteCart(till.cart), [till.cart]);
  const quote = demo ? DEMO_QUOTE : tillQuote;
  const screen = demo ? (DEMO[demoStep]?.screen ?? "till") : till.screen;
  const qr = useMemo(() => qrMatrix(ORIGIN), []);
  const view = { device, screen, quote, qr, network: NETWORK_NAME, mode };
  const viewRef = useRef(view);
  viewRef.current = view;

  // The scene host lives as long as the hero; it reads the latest view when it builds a scene.
  useEffect(() => {
    const box = sceneBox.current;
    const stageEl = stage.current;
    const layerEl = layer.current;
    const posterEl = poster.current;
    if (!box || !stageEl || !layerEl || !posterEl) return;
    const h = createSceneHost({
      box,
      stage: stageEl,
      layer: layerEl,
      poster: posterEl,
      device: viewRef.current.device,
      view: () => viewRef.current,
      onFail: () => setFallback(true),
    });
    host.current = h;
    return () => {
      h.dispose();
      host.current = null;
    };
  }, []);

  // A phone or tablet scene; the current one stays up until the new one has drawn.
  useEffect(() => {
    host.current?.setDevice(device);
  }, [device]);

  // Redraw the screen whenever the till or the demo step changes.
  useEffect(() => {
    host.current?.setView({ screen, quote, qr, network: NETWORK_NAME, mode });
  }, [screen, quote, qr, mode]);

  // The demo cycle: each step holds, then the next screen cross-fades in.
  useEffect(() => {
    if (!demo) return;
    const t = window.setTimeout(
      () => setDemoStep((i) => (i + 1) % DEMO.length),
      DEMO[demoStep]?.ms ?? 3000,
    );
    return () => window.clearTimeout(t);
  }, [demo, demoStep]);

  // Back to the demo after a quiet spell, unless a till key still has focus.
  useEffect(() => {
    if (mode !== "till" || reducedMotion) return;
    const t = window.setTimeout(
      () => {
        if (keys.current?.contains(document.activeElement)) setTouched(Date.now());
        else {
          setDemoStep(0);
          setMode("demo");
        }
      },
      Math.max(0, touched + IDLE_MS - Date.now()),
    );
    return () => window.clearTimeout(t);
  }, [mode, touched, reducedMotion]);

  return (
    <section
      aria-labelledby="hero-title"
      className="relative flex flex-col overflow-hidden bg-[#b1aca4]"
    >
      {/* A soft white fade behind the nav lifts it off the backdrop. */}
      <header className="relative z-30 flex items-center justify-between gap-4 px-5 pt-5 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-bottom-16 before:-z-10 before:bg-linear-to-b before:from-white/70 before:via-white/30 before:to-transparent lg:px-[8.3%]">
        <Logo />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={signIn}
            className="inline-flex min-h-11 items-center rounded-pill px-4 font-medium text-sm hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-ink"
          >
            {COPY.signIn}
          </button>
          <StartButton className="min-h-11 px-5 text-sm" onClick={() => start("/sell")} />
        </div>
      </header>

      <div className="relative z-30 flex flex-col items-center px-5 pt-10 text-center">
        <h1
          id="hero-title"
          className="font-semibold text-[clamp(2.5rem,9vw,88px)] leading-[1] tracking-[-0.045em]"
        >
          Sell anywhere
          <br />
          with{" "}
          <span className="relative inline-block">
            {/* A strip of clear tape stuck across the name. Tinted green with
                filters. Static. */}
            <img
              src={tape}
              alt=""
              decoding="async"
              className="pointer-events-none absolute top-1/2 left-1/2 block h-[118%] w-[108%] max-w-none -translate-x-1/2 -translate-y-1/2 rotate-[-2.5deg] object-fill [filter:sepia(1)_hue-rotate(40deg)_saturate(2.2)_drop-shadow(0_4px_10px_rgba(5,46,20,0.12))]"
            />
            <span className="relative">Bayyare POS</span>
          </span>
        </h1>
        <p className="mt-6 max-w-[34rem] text-base text-neutral-700">{COPY.sub}</p>
        <StartButton className="mt-8" onClick={() => start("/sell")} />
      </div>

      {/* Fit the terminal above the front edge of the table. */}
      <div ref={sceneBox} className="relative mt-10 pb-12 sm:mt-8 sm:pb-14">
        <HeroBackdrop />
        <div
          ref={stage}
          aria-hidden="true"
          className="h-[min(98vw,26rem)] sm:h-[clamp(19rem,min(46vw,calc(100svh-30rem)),36rem)]"
        >
          {fallback && (
            <div className="flex h-full items-center justify-center">
              <QrSvg value={ORIGIN} label="" className="size-40 p-3 text-ink" />
            </div>
          )}
        </div>
        <div
          aria-hidden="true"
          className={cn("pointer-events-none absolute inset-0 z-10", fallback && "hidden")}
        >
          {/* The last good frame, shown only while the scene is being rebuilt. */}
          <canvas ref={poster} className="invisible absolute inset-0 block size-full" />
          {/* The scene host adds a canvas per scene here. */}
          <div ref={layer} className="absolute inset-0" />
        </div>
      </div>

      {!fallback && (
        <TillKeys
          ref={keys}
          till={till}
          dispatch={act}
          onFocus={wake}
          summary={demo ? COPY.tillDemo : describe(till, quote)}
        />
      )}
    </section>
  );
}

function describe(till: TillState, quote: ReturnType<typeof quoteCart>): string {
  if (till.screen === "qr") return `Example QR for ${quote.usdcLabel} (≈ ${quote.totalLabel}).`;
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
  onFocus,
  summary,
}: {
  ref: Ref<HTMLFieldSetElement>;
  till: TillState;
  dispatch: (a: TillAction) => void;
  onFocus: () => void;
  summary: string;
}) {
  const key =
    "min-h-11 rounded-pill bg-white px-4 text-sm font-medium text-ink shadow-sm ring-1 ring-neutral-200 focus-visible:outline-2 focus-visible:outline-ink";
  return (
    <fieldset
      ref={ref}
      onFocus={onFocus}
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
