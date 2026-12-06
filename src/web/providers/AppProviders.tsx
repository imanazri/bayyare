import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );

  const content = <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

  // Lets the shell run before a Privy app exists. Auth-dependent screens must handle this.
  if (!privyAppId) return content;

  // TODO(phase 0): confirm config against current docs.privy.io (Solana embedded wallets, Google login, Devnet).
  return (
    <PrivyProvider
      appId={privyAppId}
      config={{
        loginMethods: ["google"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
      }}
    >
      {content}
    </PrivyProvider>
  );
}
