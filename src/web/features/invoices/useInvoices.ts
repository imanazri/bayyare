import type { InvoiceDirection } from "@shared/domain";
import type {
  CreateInvoiceInput,
  InvoiceDto,
  InvoicesResponse,
  UpdateInvoiceInput,
} from "@shared/schemas/invoice";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@web/lib/useApi";

export function useInvoices(direction: InvoiceDirection) {
  const api = useApi();
  return useQuery({
    queryKey: ["invoices", direction],
    queryFn: () => api<InvoicesResponse>(`/invoices?direction=${direction}`),
  });
}

export function useInvoice(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: ["invoice", id],
    queryFn: () => api<InvoiceDto>(`/invoices/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
  });
}

function storeInvoice(queryClient: QueryClient, invoice: InvoiceDto) {
  queryClient.setQueryData(["invoice", invoice.id], invoice);
  void queryClient.invalidateQueries({ queryKey: ["invoices", invoice.direction] });
}

export function useCreateInvoice() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateInvoiceInput) =>
      api<InvoiceDto>("/invoices", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (invoice) => storeInvoice(queryClient, invoice),
  });
}

export function useUpdateInvoice(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateInvoiceInput) =>
      api<InvoiceDto>(`/invoices/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    onSuccess: (invoice) => storeInvoice(queryClient, invoice),
  });
}

/** POST /invoices/:id/issue or /void. */
export function useInvoiceTransition(id: string, action: "issue" | "void") {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<InvoiceDto>(`/invoices/${encodeURIComponent(id)}/${action}`, { method: "POST" }),
    onSuccess: (invoice) => storeInvoice(queryClient, invoice),
  });
}

export function useDeleteInvoice(id: string, direction: InvoiceDirection) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<null>(`/invoices/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["invoice", id] });
      void queryClient.invalidateQueries({ queryKey: ["invoices", direction] });
    },
  });
}
