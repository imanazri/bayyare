import { usePrivy } from "@privy-io/react-auth";
import { useCallback } from "react";
import { api } from "./api";

/** `api()` bound to the current Privy session (auto-refreshing access token). */
export function useApi() {
  const { getAccessToken } = usePrivy();
  return useCallback(
    <T>(path: string, init?: RequestInit) => api<T>(path, init, getAccessToken),
    [getAccessToken],
  );
}
