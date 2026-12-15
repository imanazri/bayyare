import { app } from "./app";
import { runScheduledSalesJobs } from "./jobs/sales";

export default {
  fetch: app.fetch,
  // Cron Trigger (wrangler.jsonc → triggers.crons). Must not depend on any browser staying open.
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledSalesJobs(env, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
