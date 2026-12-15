import { createContext, useContext } from "react";

/** Privy's session state, mirrored out of the lazy PrivyRoot chunk (providers/PrivyRoot.tsx). */
export type AuthStatus = { ready: boolean; authenticated: boolean };

export type Auth = AuthStatus & {
  /**
   * Open Privy's login for someone who isn't signed in. Safe before Privy has loaded or started:
   * the request waits, and once Privy has restored (or ruled out) a session it opens the login
   * only if there's none. A signed-in merchant is never asked for an email code again.
   */
  requestLogin: () => void;
};

export const AuthContext = createContext<Auth | null>(null);

/**
 * The session state for code outside PrivyRoot (the landing). Code inside it (the signed-in app)
 * keeps using `usePrivy` directly.
 */
export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth outside <AuthRoot>");
  return auth;
}
