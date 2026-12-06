// Dev-only break-UI data modes. Every caller guards on import.meta.env.DEV, so production builds
// tree-shake this out entirely.
export const DATA_MODES = ["live", "demo", "worst", "empty", "one", "huge", "error"] as const;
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
