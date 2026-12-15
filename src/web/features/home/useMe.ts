import type { MeResponse } from "@shared/schemas/me";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@web/lib/useApi";

export function useMe() {
  const api = useApi();
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<MeResponse>("/me"),
    // Right after first login Privy may still be creating the wallet: poll until it appears.
    refetchInterval: (query) => (query.state.data && !query.state.data.wallet ? 2_000 : false),
  });
}
