// Behind the till: a pre-rendered PS2-style still of a pop-up shop at night with a small crowd
// (faces blurred), from scripts/render-hero-backdrop.ts. Render it in the till's stage box: the
// image hangs from the top of the stage, so the crowd always stands just above the props whatever
// the viewport, and it runs up behind the heading (the hero section clips it). A soft haze keeps
// the heading legible. A soft blur pushes it back behind the till, like a shallow focus; it's scaled
// up a touch about the stage row so the blurred edges never fade to the section colour. Static:
// nothing in it moves.
//
// Width: the tablet still is the mockup's 448-column frame plus 160 columns of extra room each side.
// The middle 448 columns fill the viewport up to 1280 px (no less than 1024 px, cropping the sides
// below that). Past 1280 the image stops growing and the extra columns fill the width instead, so
// wider screens see more of the room at the same scale while the till keeps growing: the view
// zooms out. Only past ~2190 px (1280 × 768 / 448) does it scale up again to cover.
//
// The translate (and the scale origin) is the row where the stage starts in each still, as a share
// of its height: tablet (90 + 0.5395 × 301) / 415 = 60.8%, phone (60 + 0.4739 × 506) / 586 =
// 51.2%. Re-measure if the render script's frames change.

const HAZE =
  "radial-gradient(ellipse min(46rem, 62%) 46% at 50% 62%, rgb(255 248 236 / 0.8), rgb(255 248 236 / 0.38) 58%, rgb(255 248 236 / 0) 82%)";

export function HeroBackdrop() {
  return (
    <>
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
          width={768}
          height={415}
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute top-0 left-1/2 z-0 h-auto w-[max(100%,calc(768/448*clamp(1024px,100%,1280px)))] max-w-none -translate-x-1/2 -translate-y-[60.8%] origin-[50%_60.8%] scale-[1.04] select-none blur-[2px] [image-rendering:pixelated] max-sm:w-[max(100%,390px)] max-sm:-translate-y-[51.2%] max-sm:origin-[50%_51.2%]"
        />
      </picture>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-full z-0 h-[36rem]"
        style={{ backgroundImage: HAZE }}
      />
    </>
  );
}
