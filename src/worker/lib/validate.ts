import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { ZodType } from "zod";

/** zValidator that answers in the standard error shape: 400 { error: { code: "invalid_request", message } }. */
export function validate<T extends ZodType, Target extends keyof ValidationTargets>(
  target: Target,
  schema: T,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const message = result.error.issues.map((i) => i.message).join("; ");
      return c.json({ error: { code: "invalid_request", message } }, 400);
    }
  });
}
