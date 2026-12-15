import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@web/components/ui/shadcn/tooltip";
import { ApiRequestError } from "@web/lib/api";
import { type ReactNode, useState } from "react";
import { SkulletProvider } from "skullet/react";

const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

// Privy isn't here: it loads in its own chunk (providers/PrivyRoot.tsx, mounted by
// features/auth/AuthRoot.tsx), so the landing doesn't wait for it.

/** Skeletons: a neutral bar with a soft shimmer (holds still under reduced motion). */
const SKELETON_THEME = {
  light: { base: "rgb(0 0 0 / 0.06)", highlight: "rgb(255 255 255 / 0.7)" },
  animation: "shimmer",
  speed: "slow",
  radius: "6px",
} as const;

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Retry once for outages (5xx/network); a 4xx (not found, unauthorised) won't fix itself.
          queries: {
            staleTime: 30_000,
            retry: (count, err) =>
              count < 1 && !(err instanceof ApiRequestError && err.status < 500),
          },
        },
      }),
  );

  if (!privyAppId) {
    return (
      <div className="mx-auto max-w-md p-6 text-sm">
        <p className="font-semibold">Missing VITE_PRIVY_APP_ID</p>
        <p className="mt-1 text-neutral-600">
          Add your Privy App ID to .env and restart the dev server.
        </p>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SkulletProvider mode="light" theme={SKELETON_THEME} reveal="sweep">
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
      </SkulletProvider>
    </QueryClientProvider>
  );
}
