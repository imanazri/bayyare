import { fileURLToPath, URL } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const alias = {
  "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
  "@web": fileURLToPath(new URL("./src/web", import.meta.url)),
  "@worker": fileURLToPath(new URL("./src/worker", import.meta.url)),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  resolve: { alias },
  // Dev only: allow Cloudflare quick tunnels (https://*.trycloudflare.com) for real-phone testing.
  server: { allowedHosts: [".trycloudflare.com"] },
});
