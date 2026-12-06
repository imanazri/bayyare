import type { ProfileDto, UpdateProfileInput } from "@shared/schemas/profile";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "@web/lib/useApi";

export function useProfile() {
  const api = useApi();
  return useQuery({ queryKey: ["profile"], queryFn: () => api<ProfileDto>("/profile") });
}

export function useUpdateProfile() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) =>
      api<ProfileDto>("/profile", { method: "PATCH", body: JSON.stringify(input) }),
    onSuccess: (profile) => {
      queryClient.setQueryData(["profile"], profile);
    },
  });
}
