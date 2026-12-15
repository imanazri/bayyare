import { useAuth } from "@web/features/auth/auth-context";
import { useLocation, useNavigate } from "react-router";

/**
 * The landing CTAs. `start(path)` goes to `path` (still behind the sign-in gate) and opens Privy,
 * so once signed in that page is already open. `signIn()` only opens Privy.
 *
 * The landing renders before Privy has loaded (features/auth/AuthRoot.tsx), so a tap may come from
 * a merchant whose session Privy is about to restore: `requestLogin` waits for Privy and opens the
 * login only if no session came back. A signed-in merchant never gets asked for an email code again.
 */
export function useStart() {
  const { requestLogin } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return {
    start: (path: string) => {
      if (pathname !== path) navigate(path);
      requestLogin();
    },
    signIn: requestLogin,
  };
}
