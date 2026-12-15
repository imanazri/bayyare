import type { PayAsset } from "../domain";
import type { SwapToken } from "../swap-tokens";

export type MeResponse = {
  privyUserId: string;
  email: string | null;
  /** Null while Privy is still provisioning the embedded wallet right after first login. */
  wallet: {
    address: string;
    network: string;
    /**
     * embedded: Privy wallet created at sign-in. external: the wallet the user signed in with
     * (Phantom, Solflare…), which signs in its own app or extension.
     */
    kind: "embedded" | "external";
    /** Privy's wallet client type ("privy", "phantom", "solflare"…), for labels. */
    client: string | null;
  } | null;
  /**
   * Balance of each accepted asset as a decimal string at the asset's scale. Null when there's no
   * wallet yet or the RPC lookup failed.
   */
  balances: Partial<Record<PayAsset, string>> | null;
  /** Assets customers can pay in here (an SPL token is offered only when its mint is set). */
  payAssets: PayAsset[];
  /** Curated tokens customers can pay with here, swapped into USDC for the merchant. */
  swapTokens: SwapToken[];
};
