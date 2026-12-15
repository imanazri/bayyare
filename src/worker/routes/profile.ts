// GET/PATCH /api/profile — the merchant's business name, base currency, country and store tax.
import { updateProfileInput } from "@shared/schemas/profile";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import { marketDepsFromEnv } from "../services/market";
import { getProfile, patchProfile } from "../services/profile";

export const profile = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => c.json(await getProfile(c.var.db, c.var.user)))
  .patch("/", validate("json", updateProfileInput), async (c) =>
    c.json(await patchProfile(c.var.db, marketDepsFromEnv(c.env), c.var.user, c.req.valid("json"))),
  );
