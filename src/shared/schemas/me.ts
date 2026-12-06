export type MeResponse = {
  privyUserId: string;
  email: string | null;
  /** Null while Privy is still provisioning the embedded wallet right after first login. */
  wallet: { address: string; network: string; usdcMint: string } | null;
  /** Decimal strings. Null when there's no wallet yet or the RPC lookup failed. */
  balances?: { sol: string; usdc: string; usdcBaseUnits: string } | null;
};
