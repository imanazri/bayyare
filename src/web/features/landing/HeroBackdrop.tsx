// Behind the till: a pre-rendered PS2-style still of a pop-up shop at night with a small crowd
// (faces blurred), from scripts/render-hero-backdrop.ts. Render it in the till's stage box: the
// image hangs from the top of the stage, so the crowd always stands just above the props whatever
// the viewport, and it runs up behind the heading (the hero section clips it). A soft haze keeps
// the heading legible. A soft blur pushes it back behind the till, like a shallow focus; it's scaled
// up a touch about the stage row so the blurred edges never fade to the section colour. Film grain
// sits on top, sharp at screen resolution (the still's own grain is softened by the blur): a
// monotone noise tile in overlay blend, so it darkens and lightens the scene without greying it.
// The crowd idles in place (user request, 2026-12-15; the one exception to "shapes stay still"):
// a few shoppers sip a drink, look around, shift their weight or nod along, nobody walks. Each one
// is a flip-book strip cut from the render (hero-backdrop-crowd.ts, generated with the stills),
// stepped through at 8 frames a second by a transform, so it costs no repaints. Reduced motion
// shows each strip's first frame, the rest pose.
//
// Width: the tablet still is the mockup's 448-column frame plus 272 columns of extra room each side.
// The middle 448 columns span 1024 px, at every viewport from 1024 up (narrower ones crop the
// sides). Past 1024 the image stops growing and the extra columns fill the width instead, so wider
// screens see more of the room at the same scale while the till keeps growing: the view zooms out.
// Only past ~2270 px (1024 × 992 / 448) does it scale up again to cover.
//
// The translate (and the scale origin) is the row where the stage starts in each still, as a share
// of its height: tablet (90 + 0.5395 × 301) / 415 = 60.8%, phone (60 + 0.4739 × 506) / 586 =
// 51.2%. Re-measure if the render script's frames change.

import { cn } from "@web/lib/utils";
import type { CSSProperties } from "react";
import { type BackdropIdler, IDLERS } from "./hero-backdrop-crowd";

const HAZE =
  "radial-gradient(ellipse min(46rem, 62%) 46% at 50% 62%, rgb(255 248 236 / 0.8), rgb(255 248 236 / 0.38) 58%, rgb(255 248 236 / 0) 82%)";

// A 200 px fractal-noise tile, grey and stretched to nearly full range (1.8r − 0.4), opaque.
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='g' x='0' y='0' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='1.8 0 0 0 -0.4 1.8 0 0 0 -0.4 1.8 0 0 0 -0.4 0 0 0 0 1'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E\")";

export function HeroBackdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 z-0 w-[max(100%,calc(992/448*1024px))] -translate-x-1/2 -translate-y-[60.8%] select-none max-sm:w-[max(100%,390px)] max-sm:-translate-y-[51.2%]"
      >
        <picture>
          <source
            media="(max-width: 639px)"
            srcSet="/landing/backdrop/phone.webp"
            width={234}
            height={586}
          />
          <img
            src="/landing/backdrop/tablet.webp"
            alt=""
            width={992}
            height={415}
            decoding="async"
            draggable={false}
            className="block h-auto w-full max-w-none origin-[50%_60.8%] scale-[1.04] blur-[2px] [image-rendering:pixelated] max-sm:origin-[50%_51.2%]"
          />
        </picture>
        <Idlers idlers={IDLERS.tablet} className="origin-[50%_60.8%] max-sm:hidden" />
        <Idlers idlers={IDLERS.phone} className="hidden origin-[50%_51.2%] max-sm:block" />
        <div
          className="absolute inset-0 opacity-35 mix-blend-overlay"
          style={{ backgroundImage: GRAIN }}
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-full z-0 h-[36rem]"
        style={{ backgroundImage: HAZE }}
      />
    </>
  );
}

/** One still's idlers, laid over it (same box, same scale-up as the still). Each strip sits in a
 * window one frame wide and slides left a frame at a time. Lazy, so the hidden device's strips
 * never load. */
function Idlers({ idlers, className }: { idlers: readonly BackdropIdler[]; className: string }) {
  return (
    <div className={cn("absolute inset-0 scale-[1.04]", className)}>
      {idlers.map((d) => (
        <span
          key={d.src}
          className="absolute overflow-hidden blur-[2px]"
          style={{
            left: `${d.left}%`,
            top: `${d.top}%`,
            width: `${d.width}%`,
            aspectRatio: `${d.w} / ${d.h}`,
          }}
        >
          <img
            src={d.src}
            alt=""
            width={d.w * d.frames}
            height={d.h}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="backdrop-idle block h-full max-w-none [image-rendering:pixelated]"
            style={
              {
                width: `${d.frames * 100}%`,
                "--idle-t": `${d.t}s`,
                "--idle-n": d.frames,
                "--idle-delay": `${d.delay}s`,
              } as CSSProperties
            }
          />
        </span>
      ))}
    </div>
  );
}
