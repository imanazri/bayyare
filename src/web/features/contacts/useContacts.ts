import type {
  ContactDto,
  ContactsResponse,
  CreateContactInput,
  UpdateContactInput,
} from "@shared/schemas/contact";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@web/lib/useApi";

export type ContactRoleFilter = "all" | "customer" | "supplier";

export function useContacts(role: ContactRoleFilter = "all") {
  const api = useApi();
  return useQuery({
    queryKey: ["contacts", role],
    queryFn: () => api<ContactsResponse>(role === "all" ? "/contacts" : `/contacts?role=${role}`),
  });
}

export function useContact(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: ["contact", id],
    queryFn: () => api<ContactDto>(`/contacts/${encodeURIComponent(id ?? "")}`),
    enabled: Boolean(id),
  });
}

export function useSaveContact(id?: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateContactInput | UpdateContactInput) =>
      id
        ? api<ContactDto>(`/contacts/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify(input),
          })
        : api<ContactDto>("/contacts", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (contact) => {
      queryClient.setQueryData(["contact", contact.id], contact);
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
}

export function useDeleteContact(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<null>(`/contacts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["contact", id] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
}
