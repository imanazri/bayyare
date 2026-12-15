import { fileURLToPath, URL } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import scootchNotes from "scootch/vite";
import { defineConfig } from "vite";

const alias = {
  "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
  "@web": fileURLToPath(new URL("./src/web", import.meta.url)),
  "@worker": fileURLToPath(new URL("./src/worker", import.meta.url)),
};

export default defineConfig({
  // scootchNotes (dev-only, serves /api/notes) sits before cloudflare() so the Worker never sees that path.
  plugins: [react(), tailwindcss(), scootchNotes(), cloudflare()],
  resolve: { alias },
  server: {
    // Dev only: allow Cloudflare quick tunnels (https://*.trycloudflare.com) for real-phone testing.
    allowedHosts: [".trycloudflare.com"],
    // A tunnel makes the dev server public, so never serve local secrets or scratch files.
    // Replaces Vite's default list, so the defaults are repeated first.
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        ".dev.vars",
        ".dev.vars.*",
        ".secrets",
        "**/.nhost/**",
        "**/.wrangler/**",
        "**/.context/**",
        "**/.notes/**",
        "**/.claude/**",
      ],
    },
  },
});
