import { useRef } from "react";
import tape from "./assets/tape.webp";
import { COPY, FEATURES } from "./content";
import { LandingCoins } from "./LandingCoins";
import { gsap, useGsap } from "./motion";

// Features: the dark band that peeks in under the hero. The four areas as faint grey-white cards in a 2×2 grid,
// each with a screenshot of that page of the real app (demo data; the alt text says so) peeking in
// from the card's bottom-right corner; each card fades in once on scroll. The shots come from
// `bun run capture:screens features` (public/landing/features/*.jpg, 1200×750).

export function LandingFeatures() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, ({ reduced }) => {
    if (reduced) return;
    gsap.from(".feature", {
      opacity: 0,
      duration: 0.6,
      stagger: 0.08,
      ease: "power2.out",
      scrollTrigger: { trigger: root.current, start: "top 75%" },
    });
  });

  return (
    <section
      id="features"
      ref={root}
      aria-labelledby="features-title"
      className="grain-dark bg-[#021609] px-5 py-24 text-white lg:px-[8.3%] lg:py-32"
    >
      <h2
        id="features-title"
        className="text-center font-semibold text-[clamp(2.75rem,10vw,60px)] text-brand-400 leading-[1.05] tracking-[-0.04em]"
      >
        Bayyare POS{" "}
        <span className="relative inline-block">
          {/* The hero's strip of clear tape, stuck across "Features". Static. */}
          <img
            src={tape}
            alt=""
            decoding="async"
            className="pointer-events-none absolute top-1/2 left-1/2 block h-[118%] w-[112%] max-w-none -translate-x-1/2 -translate-y-1/2 rotate-[2deg] object-fill [filter:sepia(1)_hue-rotate(75deg)_saturate(2.4)_brightness(0.42)]"
          />
          <span className="relative">Features</span>
        </span>
      </h2>
      <p className="mx-auto mt-5 max-w-xl text-center text-base text-white/70 sm:text-lg">
        {COPY.featuresSub}
      </p>
      <div className="mx-auto mt-16 grid max-w-6xl gap-4 md:grid-cols-2 lg:gap-5">
        <LandingCoins />
        {FEATURES.map((f) => (
          <article
            key={f.key}
            className="feature flex flex-col gap-8 overflow-hidden rounded-3xl bg-[linear-gradient(to_bottom,#ececea,#fff_3.5rem)] pt-6 pl-6 text-ink sm:bg-[linear-gradient(to_bottom,#ececea,#fff_4rem)] sm:pt-8 sm:pl-8"
          >
            <div className="pr-6 sm:pr-8">
              <h3 className="font-semibold text-2xl tracking-[-0.03em]">{f.title}</h3>
              <p className="mt-1 text-neutral-600 text-sm">{f.body}</p>
            </div>
            <div className="mt-auto">
              <img
                src={`/landing/features/${f.key}.jpg`}
                alt={`${f.shot} ${COPY.example} data.`}
                width={1200}
                height={750}
                loading="lazy"
                decoding="async"
                className="block w-full rounded-tl-xl bg-white shadow-[0_-2px_24px_rgba(0,0,0,.08)] ring-1 ring-black/5"
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
