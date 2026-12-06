import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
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

  // Docs (checked 2026-12-06): https://docs.privy.io/basics/react/setup
  return (
    <PrivyProvider
      appId={privyAppId}
      config={{
        loginMethods: ["google", "email"],
        appearance: { walletChainType: "solana-only", showWalletLoginFirst: false },
        embeddedWallets: {
          solana: { createOnLogin: "users-without-wallets" },
          ethereum: { createOnLogin: "off" },
        },
      }}
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </PrivyProvider>
  );
}
