import { PrivyProvider } from "@privy-io/react-auth";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiRequestError } from "@web/lib/api";
import { type ReactNode, useState } from "react";

const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

// Used only by Privy's signing UI (transaction preview). Public Devnet endpoint on purpose:
// the Helius key stays server-side, and our Worker broadcasts the signed transaction.
const solanaRpcs = {
  "solana:devnet": {
    rpc: createSolanaRpc("https://api.devnet.solana.com"),
    rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.devnet.solana.com"),
  },
};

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
        solana: { rpcs: solanaRpcs },
      }}
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </PrivyProvider>
  );
}
