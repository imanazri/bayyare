import { Hono } from "hono";
import type { AppEnv } from "./env";
import { onError } from "./middleware/errors";
import { currencies } from "./routes/currencies";
import { health } from "./routes/health";
import { me } from "./routes/me";
import { prices } from "./routes/prices";
import { transfers } from "./routes/transfers";

// Mount order: public routes first, then private routers (each applies requireAuth itself).
export const app = new Hono<AppEnv>().basePath("/api");

app.route("/health", health);
app.route("/currencies", currencies);
app.route("/prices", prices);
app.route("/me", me);
app.route("/transfers", transfers);
// TODO(phase 1): profile, contacts, invoices, public, quotes, payments, dashboard

app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found" } }, 404));
app.onError(onError);

export type AppType = typeof app;
