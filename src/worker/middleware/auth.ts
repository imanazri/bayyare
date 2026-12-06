// requireAuth middleware — docs/PLAN.md §8 (Nhost integration) and §10.
// 1. Read `Authorization: Bearer <privy access token>`.
// 2. Verify with adapters/privy (ES256 against Privy JWKS; check iss="privy.io", aud=PRIVY_APP_ID, exp).
// 3. Resolve the verified `sub` to app_users.id via adapters/nhost (create on first login).
// 4. c.set("user", { userId, privyUserId }). Services take userId from here — never from the request body.
// TODO(phase 0)
export {};
