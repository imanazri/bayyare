import { useSyncExternalStore } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const reducedMotion = () => window.matchMedia(REDUCE).matches;

/** The user's reduced-motion preference, live. For motion CSS can't gate (SVG in an `<img>`,
 * canvas). Assumes reduced motion when there's no window. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => true);
}
