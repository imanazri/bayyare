import { useEffect, useRef } from "react";
import { type Path, useLocation, useNavigate, useNavigationType } from "react-router";
import { backgroundOf, modalFallbackPath } from "./modal-paths";

/** Background location while a modal URL is open; null on every other URL. See modal-paths.ts. */
export function useModalBackground(): Path | null {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const lastPage = useRef<Path | null>(null);

  const fallback = modalFallbackPath(location.pathname);
  const fromState = backgroundOf(location.state);
  // A plain in-app link (no state): use the page it was clicked on. Only for PUSH, so the browser's
  // back/forward or a `replace` (e.g. returning from "+ New contact") doesn't pick a stale page.
  const fromPush = fallback && !fromState && navigationType === "PUSH" ? lastPage.current : null;

  const { pathname, search, hash, state } = location;
  useEffect(() => {
    if (!fallback) {
      lastPage.current = { pathname, search, hash };
      return;
    }
    // Remember it in history state, so back/forward and a refresh keep the same page behind, and
    // closing knows it can simply go back.
    if (fromPush) {
      const prev = typeof state === "object" && state !== null ? state : {};
      navigate(
        { pathname, search, hash },
        { replace: true, state: { ...prev, backgroundLocation: fromPush } },
      );
    }
  }, [fallback, fromPush, pathname, search, hash, state, navigate]);

  if (!fallback) return null;
  return fromState ?? fromPush ?? { pathname: fallback, search: "", hash: "" };
}
