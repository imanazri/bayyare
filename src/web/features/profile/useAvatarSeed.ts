import { useMe } from "@web/features/home/useMe";
import { useProfile } from "./useProfile";

/**
 * The seed of the merchant's Loops avatar: the store icon they picked (see `@shared/store-icons`),
 * or else their own pattern, seeded with the Privy id. null while the profile loads, so the
 * default pattern never flashes before a picked one; if the profile fails, the default shows.
 */
export function useAvatarSeed(): string | null {
  const me = useMe();
  const profile = useProfile();
  if (profile.data?.storeIcon) return profile.data.storeIcon;
  if (profile.isPending) return null;
  return me.data?.privyUserId ?? null;
}
