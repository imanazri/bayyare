import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CLIENT_NETWORK } from "@web/components/ui/network";
import { TooltipProvider } from "@web/components/ui/shadcn/tooltip";
import { ApiRequestError } from "@web/lib/api";
import { markPrivyReady } from "@web/lib/privy-ready";
import { type ReactNode, useEffect, useState } from "react";
import { SkulletProvider } from "skullet/react";

const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

// Used only by Privy's signing UI (transaction preview). Public endpoints on purpose: the Helius
// key stays server-side. Follows VITE_SOLANA_NETWORK, so a Mainnet build doesn't preview on Devnet.
const MAINNET = CLIENT_NETWORK === "mainnet" || CLIENT_NETWORK === "mainnet-beta";
const solanaRpcs = MAINNET
  ? {
      "solana:mainnet": {
        rpc: createSolanaRpc("https://api.mainnet-beta.solana.com"),
        rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.mainnet-beta.solana.com"),
      },
    }
  : {
      "solana:devnet": {
        rpc: createSolanaRpc("https://api.devnet.solana.com"),
        rpcSubscriptions: createSolanaRpcSubscriptions("wss://api.devnet.solana.com"),
      },
    };

// External Solana wallets (Phantom, Solflare, Backpack…) through Privy: Sign-In With Solana for
// business users, and connect-only (no account) for customers paying an invoice link. Module scope
// so the connectors are created once. Auto-connect restores a wallet that was connected before.
const solanaConnectors = toSolanaWalletConnectors({ shouldAutoConnect: true });

/** Skeletons: a neutral bar with a soft shimmer (holds still under reduced motion). */
const SKELETON_THEME = {
  light: { base: "rgb(0 0 0 / 0.06)", highlight: "rgb(255 255 255 / 0.7)" },
  animation: "shimmer",
  speed: "slow",
  radius: "6px",
} as const;

/** Resolves `privyReady` (lib/privy-ready.ts) once Privy has started. */
function PrivyReadySignal() {
  const { ready } = usePrivy();
  useEffect(() => {
    if (ready) markPrivyReady();
  }, [ready]);
  return null;
}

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

  // Docs (checked 2026-12-14): https://docs.privy.io/basics/react/setup and
  // https://docs.privy.io/recipes/react/configuring-external-connectors
  return (
    <PrivyProvider
      appId={privyAppId}
      config={{
        // "wallet" = Sign-In With Solana. Needs the Wallet login method enabled in the dashboard.
        // "passkey": sign back in with Face ID / Touch ID instead of an email code, once added on
        // the Profile page. Needs Passkey enabled in the dashboard's login methods.
        loginMethods: ["google", "email", "passkey", "wallet"],
        appearance: {
          // Step 1 of onboarding (typings checked 2026-12-15: 35 characters or fewer).
          landingHeader: "Sign in or create your store",
          walletChainType: "solana-only",
          showWalletLoginFirst: false,
          walletList: ["phantom", "solflare", "backpack", "detected_solana_wallets"],
        },
        externalWallets: { solana: { connectors: solanaConnectors } },
        // Wallet-login users already have a wallet, so they don't get an embedded one.
        embeddedWallets: {
          solana: { createOnLogin: "users-without-wallets" },
          ethereum: { createOnLogin: "off" },
        },
        solana: { rpcs: solanaRpcs },
      }}
    >
      <PrivyReadySignal />
      <QueryClientProvider client={queryClient}>
        <SkulletProvider mode="light" theme={SKELETON_THEME} reveal="sweep">
          <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        </SkulletProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
