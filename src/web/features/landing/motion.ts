// GSAP for the landing page only. Never import this from signed-in code: it keeps GSAP out of the
// entry and app chunks.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type RefObject, useLayoutEffect, useRef } from "react";

gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };

/**
 * Runs `setup` once on mount, scoped to `scope` (selector strings resolve inside it), and reverts
 * every tween, ScrollTrigger and inline style it made on unmount. `reduced` is the user's
 * reduced-motion preference: when true, setup must jump to the final frame (no timelines, no
 * pinning). If the preference flips, GSAP reverts and re-runs setup with the new value.
 */
export function useGsap(
  scope: RefObject<HTMLElement | null>,
  setup: (env: { reduced: boolean }) => undefined | (() => void),
) {
  const setupRef = useRef(setup);
  setupRef.current = setup;
  useLayoutEffect(() => {
    const el = scope.current;
    if (!el) return;
    const mm = gsap.matchMedia(el);
    mm.add(
      {
        motion: "(prefers-reduced-motion: no-preference)",
        reduced: "(prefers-reduced-motion: reduce)",
      },
      (context) => {
        const reduced = Boolean((context.conditions as { reduced?: boolean }).reduced);
        return setupRef.current({ reduced });
      },
    );
    return () => mm.revert();
  }, [scope]);
}
