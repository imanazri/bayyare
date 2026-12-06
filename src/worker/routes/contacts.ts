// GET/POST /api/contacts, GET/PATCH/DELETE /api/contacts/:id — owner-scoped (§12).
import { createContactInput, listContactsQuery, updateContactInput } from "@shared/schemas/contact";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { validate } from "../lib/validate";
import { requireAuth } from "../middleware/auth";
import {
  type ContactDeps,
  createOwnContact,
  deleteOwnContact,
  getOwnContact,
  listOwnContacts,
  toContactDto,
  updateOwnContact,
} from "../services/contacts";
import { marketDepsFromEnv } from "../services/market";

const idParam = z.object({ id: z.uuid("Contact not found") });
const deps = (c: { env: Env; var: { db: ContactDeps["db"] } }): ContactDeps => ({
  db: c.var.db,
  market: marketDepsFromEnv(c.env),
});

export const contacts = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", validate("query", listContactsQuery), async (c) =>
    c.json({
      contacts: await listOwnContacts(deps(c), c.var.user.userId, c.req.valid("query").role),
    }),
  )
  .post("/", validate("json", createContactInput), async (c) =>
    c.json(await createOwnContact(deps(c), c.var.user.userId, c.req.valid("json")), 201),
  )
  .get("/:id", validate("param", idParam), async (c) =>
    c.json(toContactDto(await getOwnContact(deps(c), c.var.user.userId, c.req.valid("param").id))),
  )
  .patch("/:id", validate("param", idParam), validate("json", updateContactInput), async (c) =>
    c.json(
      await updateOwnContact(
        deps(c),
        c.var.user.userId,
        c.req.valid("param").id,
        c.req.valid("json"),
      ),
    ),
  )
  .delete("/:id", validate("param", idParam), async (c) => {
    await deleteOwnContact(deps(c), c.var.user.userId, c.req.valid("param").id);
    return c.body(null, 204);
  });
