import type { CurrenciesResponse } from "@shared/schemas/market";
import { useQuery } from "@tanstack/react-query";
import { api } from "@web/lib/api";

/** Supported invoice/reporting fiat currencies (public endpoint, cached server-side). */
export function useCurrencies() {
  return useQuery({
    queryKey: ["currencies"],
    queryFn: () => api<CurrenciesResponse>("/currencies"),
    staleTime: 60 * 60 * 1000,
  });
}
