// Dev-only break-UI data modes. Every caller guards on import.meta.env.DEV, so production builds
// tree-shake this out entirely.
// first-run: a new account with no store name yet, so the onboarding flow shows.
export const DATA_MODES = [
  "live",
  "demo",
  "worst",
  "empty",
  "one",
  "huge",
  "first-run",
  "error",
] as const;
export type DataMode = (typeof DATA_MODES)[number];

const KEY = "dev-data-mode";

/** ?data=<mode> wins and is remembered for the tab, so in-app navigation keeps the mode. */
export function devDataMode(): Exclude<DataMode, "live"> | null {
  const fromUrl = new URLSearchParams(window.location.search).get("data");
  if (fromUrl !== null) sessionStorage.setItem(KEY, fromUrl);
  const mode = fromUrl ?? sessionStorage.getItem(KEY);
  return mode && mode !== "live" && (DATA_MODES as readonly string[]).includes(mode)
    ? (mode as Exclude<DataMode, "live">)
    : null;
}

export function setDevDataMode(mode: DataMode) {
  sessionStorage.setItem(KEY, mode);
  const url = new URL(window.location.href);
  url.searchParams.set("data", mode);
  window.location.assign(url); // full reload: clears React Query caches and Privy gating
}

const RECORD_KEY = "dev-record";

/**
 * ?record=1: filming the landing's till video. The fixtures then settle a QR sale a few seconds
 * after checkout, and the app hides dev chrome and shows an "Example" badge instead. Dev only.
 */
export function devRecording(): boolean {
  const fromUrl = new URLSearchParams(window.location.search).get("record");
  if (fromUrl !== null) sessionStorage.setItem(RECORD_KEY, fromUrl);
  return (fromUrl ?? sessionStorage.getItem(RECORD_KEY)) === "1";
}
