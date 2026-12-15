import type { Path } from "react-router";

/**
 * Routed modals open over a page ("background location" pattern): Profile & settings
 * (`/profile`), the product editor (`/products/new`, `/products/:id`) and a sale's details
 * (`/sales/:id`). The URL stays the modal's, so deep links and refreshes work.
 *
 * Background, in order: `state.backgroundLocation` (a Link that sets it, or one we stored), the
 * page the user was on when they navigated here in-app (any plain Link), else Home (a direct
 * visit).
 */
export type ModalRouteState = { backgroundLocation?: Path };

/** Page to show behind a modal on a direct visit, or null when `pathname` isn't a modal URL. */
export function modalFallbackPath(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/profile") return "/";
  if (/^\/products\/[^/]+$/.test(path)) return "/products";
  if (/^\/sales\/[^/]+$/.test(path)) return "/sales";
  return null;
}

export function backgroundOf(state: unknown): Path | null {
  const bg = (state as ModalRouteState | null)?.backgroundLocation;
  return bg && typeof bg.pathname === "string" ? bg : null;
}
