import { Hono } from "hono";
import type { AppEnv } from "./env";
import { onError } from "./middleware/errors";
import { contacts } from "./routes/contacts";
import { currencies } from "./routes/currencies";
import { dashboard } from "./routes/dashboard";
import { health } from "./routes/health";
import { invoices } from "./routes/invoices";
import { me } from "./routes/me";
import { payments } from "./routes/payments";
import { prices } from "./routes/prices";
import { profile } from "./routes/profile";
import { publicRoutes } from "./routes/public";
import { transfers } from "./routes/transfers";

// Mount order: public routes first, then private routers (each applies requireAuth itself).
export const app = new Hono<AppEnv>().basePath("/api");

app.route("/health", health);
app.route("/currencies", currencies);
app.route("/prices", prices);
app.route("/public", publicRoutes);
app.route("/me", me);
app.route("/transfers", transfers);
app.route("/profile", profile);
app.route("/contacts", contacts);
app.route("/invoices", invoices);
app.route("/payments", payments);
app.route("/dashboard", dashboard);

app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found" } }, 404));
app.onError(onError);

export type AppType = typeof app;
