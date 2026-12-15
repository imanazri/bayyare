import { Hono } from "hono";
import type { AppEnv } from "./env";
import { onError } from "./middleware/errors";
import { rateLimit } from "./middleware/rate-limit";
import { analytics } from "./routes/analytics";
import { currencies } from "./routes/currencies";
import { exportsRouter } from "./routes/exports";
import { health } from "./routes/health";
import { me } from "./routes/me";
import { pay } from "./routes/pay";
import { prices } from "./routes/prices";
import { products } from "./routes/products";
import { profile } from "./routes/profile";
import { sales } from "./routes/sales";

// Mount order: public routes first, then private routers (each applies requireAuth itself).
export const app = new Hono<AppEnv>().basePath("/api");

app.route("/health", health);
// Public data routes (no session): rate-limited per client IP. They serve cached CoinGecko data.
app.use("/currencies/*", rateLimit("currencies"));
app.use("/prices/*", rateLimit("prices"));
app.route("/currencies", currencies);
app.route("/prices", prices);
// Solana Pay transaction requests for swap payments: public (the customer's wallet has no session),
// rate-limited, and scoped to one unpaid request by its random reference (routes/pay.ts).
app.route("/pay", pay);
app.route("/me", me);
app.route("/profile", profile);
app.route("/products", products);
app.route("/sales", sales);
app.route("/analytics", analytics);
app.route("/exports", exportsRouter);

app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found" } }, 404));
app.onError(onError);

export type AppType = typeof app;
