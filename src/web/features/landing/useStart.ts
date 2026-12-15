import { usePrivy } from "@privy-io/react-auth";
import { useLocation, useNavigate } from "react-router";

/**
 * The landing CTAs. `start(path)` goes to `path` (still behind the sign-in gate) and opens Privy,
 * so once signed in that page is already open. `signIn()` only opens Privy.
 */
export function useStart() {
  const { login } = usePrivy();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return {
    start: (path: string) => {
      if (pathname !== path) navigate(path);
      login();
    },
    signIn: () => login(),
  };
}
