// Rate limiting for public routes (public invoice lookup; quote/verify in Phase 2) — PLAN §12.
// Workers Rate Limiting binding, keyed by client IP + route bucket. 429 in the standard shape.
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";
import { AppError } from "./errors";

export function rateLimit(bucket: string) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ip = c.req.header("cf-connecting-ip") ?? "unknown";
    const { success } = await c.env.PUBLIC_RATE_LIMITER.limit({ key: `${bucket}:${ip}` });
    if (!success) {
      throw new AppError(429, "rate_limited", "Too many requests. Wait a minute and try again.");
    }
    await next();
  });
}
