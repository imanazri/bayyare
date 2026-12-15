import { usePrivy } from "@privy-io/react-auth";
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * The landing CTAs. `start(path)` goes to `path` (still behind the sign-in gate) and opens Privy,
 * so once signed in that page is already open. `signIn()` only opens Privy.
 *
 * Privy is opened only for someone who isn't signed in. The landing renders before Privy has
 * started (AuthGate), so a tap then may come from a merchant whose session Privy is about to
 * restore: that tap waits for Privy and opens the login only if no session came back. A signed-in
 * merchant never gets asked for an email code again.
 */
export function useStart() {
  const { ready, authenticated, login } = usePrivy();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /** A tap made before Privy started, still waiting to learn whether a sign-in is needed. */
  const pending = useRef(false);

  useEffect(() => {
    if (!ready || !pending.current) return;
    pending.current = false;
    // Restored: AuthGate swaps the landing for the app, on the page `start` already opened.
    if (!authenticated) login();
  }, [ready, authenticated, login]);

  const openLogin = () => {
    if (!ready) {
      pending.current = true;
      return;
    }
    if (!authenticated) login();
  };

  return {
    start: (path: string) => {
      if (pathname !== path) navigate(path);
      openLogin();
    },
    signIn: openLogin,
  };
}
