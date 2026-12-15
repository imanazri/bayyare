// Authentication middleware — docs/PLAN.md §8, §10.
//
// requireSession: verifies `Authorization: Bearer <Privy access token>` and sets c.var.session.
// requireAuth: requireSession + resolve privyUserId → app_users.id (created on first login), sets
// c.var.user. Owner-scoped routes must use requireAuth and c.var.user.userId.
import { createMiddleware } from "hono/factory";
import { createNhostClient, nhostConfigFromEnv } from "../adapters/nhost/client";
import { InvalidPrivyTokenError, verifyPrivyAccessToken } from "../adapters/privy/verify-token";
import type { AppEnv } from "../env";
import { resolveAuthedUser } from "../services/users";
import { AppError } from "./errors";

export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match?.[1]) throw new AppError(401, "unauthenticated", "Sign in required");

  try {
    const claims = await verifyPrivyAccessToken(match[1], c.env.PRIVY_APP_ID);
    c.set("session", { privyUserId: claims.privyUserId, sessionId: claims.sessionId });
  } catch (err) {
    if (err instanceof InvalidPrivyTokenError) {
      throw new AppError(401, "invalid_token", "Session expired or invalid. Please sign in again.");
    }
    throw err;
  }
  await next();
});

/**
 * requireSession + map the Privy DID to an internal app_users row (created on first login).
 * Owner-scoped routes use this and read the owner from c.var.user.userId, never from the request.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  await requireSession(c, async () => {
    const session = c.get("session");
    const db = createNhostClient(nhostConfigFromEnv(c.env));
    c.set("user", await resolveAuthedUser(db, session.privyUserId));
    c.set("db", db);
    await next();
  });
});
