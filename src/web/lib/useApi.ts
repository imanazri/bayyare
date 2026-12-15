import { usePrivy } from "@privy-io/react-auth";
import { storedAccessToken } from "@web/features/auth/session-hint";
import { useCallback, useRef } from "react";
import { ApiRequestError, api, apiDownload } from "./api";
import { isPrivyReady, privyReady } from "./privy-ready";

/**
 * Privy's `getAccessToken`, but only once Privy has started: a returning user's pages render (and
 * fetch) before that, and an early call must not go out without a token. Until then a still-valid
 * token Privy stored at the last visit is used, so the first data doesn't wait for the SDK to boot.
 */
function useSessionToken() {
  const { getAccessToken } = usePrivy();
  const latest = useRef(getAccessToken);
  latest.current = getAccessToken;
  return useCallback(async () => {
    if (!isPrivyReady()) {
      const stored = storedAccessToken();
      if (stored) return stored;
    }
    await privyReady;
    return latest.current();
  }, []);
}

/** `api()` bound to the current Privy session (auto-refreshing access token). */
export function useApi() {
  const getToken = useSessionToken();
  return useCallback(
    async <T>(path: string, init?: RequestInit) => {
      const early = !isPrivyReady();
      try {
        return await api<T>(path, init, getToken);
      } catch (err) {
        // A stored token the server turned down (the session ended elsewhere): ask Privy once it
        // has started. Safe for writes too: a 401 means the Worker did nothing.
        if (!early || !(err instanceof ApiRequestError) || err.status !== 401) throw err;
        await privyReady;
        return api<T>(path, init, getToken);
      }
    },
    [getToken],
  );
}

/** `apiDownload()` bound to the current Privy session. */
export function useApiDownload() {
  const getToken = useSessionToken();
  return useCallback((path: string) => apiDownload(path, getToken), [getToken]);
}
