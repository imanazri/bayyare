import { app } from "./app";
import { reconcilePendingPayments } from "./jobs/reconcile";

export default {
  fetch: app.fetch,
  // Cron Trigger (wrangler.jsonc → triggers.crons). Must not depend on any browser staying open.
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(reconcilePendingPayments(env));
  },
} satisfies ExportedHandler<Env>;
