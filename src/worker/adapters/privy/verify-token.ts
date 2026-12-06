// Privy access-token verification — docs/PLAN.md §10.
// jose createRemoteJWKSet(https://auth.privy.io/api/v1/apps/<PRIVY_APP_ID>/jwks.json), ES256,
// issuer "privy.io", audience PRIVY_APP_ID. Verify the exact values against docs.privy.io first. TODO
export {};
