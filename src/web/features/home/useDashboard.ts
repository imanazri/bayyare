import type { DashboardDto } from "@shared/schemas/dashboard";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@web/lib/useApi";

/** Home dashboard. Waits until /me has synced the wallet so balances aren't empty on first login. */
export function useDashboard(enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<DashboardDto>("/dashboard"),
    enabled,
    // Balances and live prices drift; refresh while the page is visible.
    refetchInterval: 60_000,
  });
}
