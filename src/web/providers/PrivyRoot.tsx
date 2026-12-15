import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { CLIENT_NETWORK } from "@web/components/ui/network";
import type { AuthStatus } from "@web/features/auth/auth-context";
import { markPrivyReady } from "@web/lib/privy-ready";
import { type ReactNode, useEffect, useRef } from "react";

// Privy, in its own chunk: AuthRoot (features/auth/AuthRoot.tsx) mounts it lazily, so signed-out
// visitors see the landing without downloading it first. The signed-in app renders as its
// children and uses Privy's hooks directly.

// AppProviders checks this before anything renders.
const privyAppId = import.meta.env.VITE_PRIVY_APP_ID as string;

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
// business users. Module scope so the connectors are created once. Auto-connect restores a wallet
// that was connected before.
const solanaConnectors = toSolanaWalletConnectors({ shouldAutoConnect: true });

/**
 * Mirrors Privy's session state up to AuthRoot, resolves `privyReady` (lib/privy-ready.ts), and
 * opens the login for each sign-in tap (`loginRequest` counts them) once Privy has started and
 * only if no session came back.
 */
function PrivyBridge({
  onStatus,
  loginRequest,
}: {
  onStatus: (status: AuthStatus) => void;
  loginRequest: number;
}) {
  const { ready, authenticated, login } = usePrivy();
  const handled = useRef(0);

  useEffect(() => {
    if (ready) markPrivyReady();
    onStatus({ ready, authenticated });
  }, [ready, authenticated, onStatus]);

  useEffect(() => {
    if (!ready || loginRequest === handled.current) return;
    handled.current = loginRequest;
    if (!authenticated) login();
  }, [ready, authenticated, login, loginRequest]);

  return null;
}

export function PrivyRoot({
  onStatus,
  loginRequest,
  children,
}: {
  onStatus: (status: AuthStatus) => void;
  loginRequest: number;
  children?: ReactNode;
}) {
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
      <PrivyBridge onStatus={onStatus} loginRequest={loginRequest} />
      {children}
    </PrivyProvider>
  );
}
