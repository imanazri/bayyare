// Resolves once Privy has started (restored or ruled out a session). The signed-in app renders
// before that for a returning user (features/auth/AuthGate.tsx), so API calls wait on this before
// asking Privy for an access token (lib/useApi.ts). Set by <PrivyReadySignal> in AppProviders.

let started = false;
let resolve: () => void = () => {};
export const privyReady = new Promise<void>((r) => {
  resolve = r;
});

export const markPrivyReady = () => {
  started = true;
  resolve();
};

/** Whether Privy has started. Before that, lib/useApi.ts may use the stored token instead. */
export const isPrivyReady = () => started;
