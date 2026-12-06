// Hono context types. `Env` (bindings + vars + secrets) is generated into
// worker-configuration.d.ts by `bun run cf-typegen` — rerun it after editing wrangler.jsonc.

export type AuthedUser = {
  /** Internal app_users.id (UUID). The ONLY owner id services may use. */
  userId: string;
  /** Verified Privy DID (token `sub`). */
  privyUserId: string;
};

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: AuthedUser;
  };
};
