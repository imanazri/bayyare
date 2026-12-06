import { fileURLToPath, URL } from "node:url";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// All tests run inside workerd (same runtime as production), with bindings from wrangler.jsonc.
// Pure src/shared tests run here too — they must not depend on Node or DOM APIs.
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Inert placeholders so tests never need real secrets. Mock outbound fetches in tests.
      miniflare: {
        bindings: {
          NHOST_GRAPHQL_URL: "https://nhost.test/v1/graphql",
          NHOST_ADMIN_SECRET: "test-admin-secret",
          COINGECKO_API_KEY: "test-coingecko-key",
          PRIVY_APP_ID: "test-privy-app-id",
          PRIVY_APP_SECRET: "test-privy-app-secret",
          SOLANA_RPC_URL: "https://solana.test",
          CRON_SECRET: "test-cron-secret",
        },
      },
    }),
  ],
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
      "@worker": fileURLToPath(new URL("./src/worker", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/test-setup.ts"],
  },
});
