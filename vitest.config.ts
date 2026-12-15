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
          // A made-up mint so MYRC is offered in tests (never a real account on any network).
          MYRC_MINT: "kgERWXbLfq6MHcWLd86a5dpmSvM86QhQrQjL2gGPbnD",
          // A made-up Devnet lookalike JUP and its Orca pool (never real accounts), so swap
          // payments are offered in tests (src/worker/test/harness.ts has the matching fakes).
          DEVNET_SWAP_TOKENS: JSON.stringify({
            JUP: {
              mint: "6NuVr3ywXFuWK9gdwQVfsV2qbY4fuW4A3QUwE4PevL56",
              pool: "99PvQmNPYN85mfiHgAD5xV88oZugyTAtnnq9cnM1BJzU",
            },
          }),
        },
      },
    }),
  ],
  resolve: {
    alias: {
      "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
      "@worker": fileURLToPath(new URL("./src/worker", import.meta.url)),
      // Pure web helpers (display formatting) are unit-tested here too.
      "@web": fileURLToPath(new URL("./src/web", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/test-setup.ts"],
  },
});
