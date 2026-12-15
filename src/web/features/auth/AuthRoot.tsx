import { devDataMode } from "@web/dev/mode";
import { AppRoutes, LandingPage, PrivyRoot } from "@web/pages";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { type Auth, AuthContext, type AuthStatus } from "./auth-context";
import { FullPageLoading } from "./FullPageLoading";
import { mightBeSignedIn } from "./session-hint";

const NOT_STARTED: AuthStatus = { ready: false, authenticated: false };

/** Run `fn` once the page has loaded and the browser is idle. Returns a cancel function. */
function afterLoadIdle(fn: () => void): () => void {
  let cancel = () => {};
  const idle = () => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(fn, { timeout: 4000 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(fn, 1500);
      cancel = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === "complete") {
    idle();
    return () => cancel();
  }
  window.addEventListener("load", idle, { once: true });
  return () => {
    window.removeEventListener("load", idle);
    cancel();
  };
}

/**
 * The landing for signed-out visitors, the app for signed-in merchants.
 *
 * Privy is about 1.4 MB of JS (EVM, WalletConnect, MFA…), so it isn't in the entry. The landing
 * renders outside it and never waits for it; Privy (PrivyRoot) is mounted beside it once the page
 * has loaded and the browser is idle, or as soon as someone taps a sign-in button. A returning
 * merchant (a stored Privy session, session-hint.ts) gets Privy and the app chunks fetched in
 * parallel straight away (pages.ts → preloadForUrl), and the app renders before Privy has started.
 *
 * PrivyRoot sits in its own slot, so it stays mounted when the landing swaps for the app (sign-in)
 * or back (sign-out). The signed-in app renders inside it and may use `usePrivy` directly; the
 * landing uses `useAuth` (auth-context.ts).
 */
export function AuthRoot() {
  const { pathname } = useLocation();
  // Dev only: fixture data modes and the component gallery skip sign-in.
  const devBypass = import.meta.env.DEV && (devDataMode() !== null || pathname.startsWith("/dev/"));
  const [returning] = useState(mightBeSignedIn);
  const [status, setStatus] = useState<AuthStatus>(NOT_STARTED);
  const [privyWanted, setPrivyWanted] = useState(() => returning || devBypass);
  const [loginRequest, setLoginRequest] = useState(0);

  useEffect(() => {
    if (privyWanted) return;
    return afterLoadIdle(() => setPrivyWanted(true));
  }, [privyWanted]);

  const requestLogin = useCallback(() => {
    setPrivyWanted(true);
    setLoginRequest((n) => n + 1);
  }, []);
  const auth = useMemo<Auth>(() => ({ ...status, requestLogin }), [status, requestLogin]);

  // Before Privy has started, trust the stored-session hint, so a returning merchant's app (and
  // its data, lib/useApi.ts) doesn't wait for the SDK.
  const signedIn = devBypass || (status.ready ? status.authenticated : returning);

  // Signing out lands on the bare site URL: drop the app path (/sell, /sales/:id…), query and hash.
  const navigate = useNavigate();
  const wasAuthenticated = useRef(false);
  const authenticated = status.ready && status.authenticated;
  useEffect(() => {
    if (wasAuthenticated.current && !authenticated) void navigate("/", { replace: true });
    wasAuthenticated.current = authenticated;
  }, [authenticated, navigate]);

  return (
    <AuthContext value={auth}>
      {!signedIn && (
        <Suspense fallback={<FullPageLoading />}>
          <LandingPage />
        </Suspense>
      )}
      {privyWanted && (
        <Suspense fallback={signedIn ? <FullPageLoading /> : null}>
          <PrivyRoot onStatus={setStatus} loginRequest={loginRequest}>
            {signedIn && (
              <Suspense fallback={<FullPageLoading />}>
                <AppRoutes />
              </Suspense>
            )}
          </PrivyRoot>
        </Suspense>
      )}
    </AuthContext>
  );
}
