import { app } from "./app";
import { runScheduledSalesJobs } from "./jobs/sales";
import { serveNonApi } from "./spa-fallback";

export default {
  // /api/* always runs here first. Anything else reaches the Worker only when no static asset
  // matched (wrangler.jsonc → assets): app routes get index.html, missing files a 404.
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) return app.fetch(request, env, ctx);
    return serveNonApi(request, env.ASSETS);
  },
  // Cron Trigger (wrangler.jsonc → triggers.crons). Must not depend on any browser staying open.
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledSalesJobs(env, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
