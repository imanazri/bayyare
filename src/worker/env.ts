// Hono context types. `Env` (bindings + vars + secrets) is generated into
// worker-configuration.d.ts by `bun run cf-typegen` — rerun it after editing wrangler.jsonc.

/** Set by requireSession: a verified Privy login. Not yet mapped to an app user. */
export type PrivySession = {
  privyUserId: string;
  sessionId: string | null;
};

export type AuthedUser = {
  /** Internal app_users.id (UUID). The ONLY owner id services may use. */
  userId: string;
  /** Verified Privy DID (token `sub`). */
  privyUserId: string;
};

export type AppEnv = {
  Bindings: Env;
  Variables: {
    session: PrivySession;
    /** Set by requireAuth (requireSession + app_users mapping) once Nhost is wired up. */
    user: AuthedUser;
  };
};
