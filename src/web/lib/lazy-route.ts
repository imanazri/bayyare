import { type ComponentType, type LazyExoticComponent, lazy } from "react";

export type LazyRoute<P extends object> = LazyExoticComponent<ComponentType<P>> & {
  /** Start fetching the chunk now, without rendering. Safe to call any number of times. */
  preload: () => void;
};

/**
 * A route component split into its own chunk. Pass a loader that resolves to the component, e.g.
 * `lazyRoute(() => import("./HomePage").then((m) => m.HomePage))`.
 */
export function lazyRoute<P extends object>(loader: () => Promise<ComponentType<P>>): LazyRoute<P> {
  let pending: Promise<ComponentType<P>> | undefined;
  const load = () => {
    pending ??= loader().catch((err: unknown) => {
      pending = undefined; // a failed fetch (offline, new deploy) is retried on the next render
      throw err;
    });
    return pending;
  };
  const Component = lazy(() => load().then((component) => ({ default: component })));
  return Object.assign(Component, {
    preload: () => {
      load().catch(() => {}); // a render retries and surfaces the error
    },
  });
}

/** Fetch chunks once the browser is idle, so the next tap renders without a network wait. */
export function preloadWhenIdle(routes: readonly { preload: () => void }[]): () => void {
  const run = () => {
    for (const route of routes) route.preload();
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(run, 1500);
  return () => clearTimeout(id);
}
