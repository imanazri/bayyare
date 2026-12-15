import { fileURLToPath, URL } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import scootchNotes from "scootch/vite";
import { defineConfig, type Plugin } from "vite";

const alias = {
  "@shared": fileURLToPath(new URL("./src/shared", import.meta.url)),
  "@web": fileURLToPath(new URL("./src/web", import.meta.url)),
  "@worker": fileURLToPath(new URL("./src/worker", import.meta.url)),
};

/**
 * Production only: start the signed-out landing's downloads from index.html instead of after the
 * app's entry and Privy's chunk have loaded and run. A tiny inline script checks for a stored
 * Privy session (the same keys as `mightBeSignedIn` in features/auth/session-hint.ts); with none,
 * it modulepreloads the landing chunk, preloads the hero's tape image, and fetches the 3D scene's
 * chunk at low priority. Signed-in visitors download none of it.
 */
function landingPreload(): Plugin {
  return {
    name: "landing-preload",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        const entry = chunks.find((c) => c.isEntry);
        const byModule = (end: string) => chunks.find((c) => c.facadeModuleId?.endsWith(end));
        const landing = byModule("features/landing/LandingPage.tsx");
        const scene = byModule("features/landing/tablet-scene.ts");
        const tape = Object.values(bundle).find(
          (a) => a.type === "asset" && a.names.some((n) => n === "tape.webp"),
        );
        if (!entry || !landing || !scene) return html;
        // A chunk and its static imports, minus what the entry loads anyway.
        const skip = new Set([entry.fileName, ...entry.imports]);
        const graph = (fileName: string, seen = new Set<string>()): string[] => {
          if (seen.has(fileName) || skip.has(fileName)) return [];
          seen.add(fileName);
          const chunk = chunks.find((c) => c.fileName === fileName);
          for (const dep of chunk?.imports ?? []) graph(dep, seen);
          return [...seen];
        };
        const base = "/";
        const urls = (files: string[]) => JSON.stringify(files.map((f) => base + f));
        const script = `(function(){try{if(/(?:^|;\\s*)privy-session=/.test(document.cookie))return;for(var i=0;i<localStorage.length;i++){if(/^privy:(?:.+:)?(?:refresh_)?token$/.test(localStorage.key(i)||""))return}}catch(e){return}function l(r,h,p,as){var e=document.createElement("link");e.rel=r;e.href=h;if(p)e.fetchPriority=p;if(as)e.as=as;if(r==="modulepreload")e.crossOrigin="";document.head.appendChild(e)}${urls(graph(landing.fileName))}.forEach(function(h){l("modulepreload",h)});${tape ? `l("preload",${JSON.stringify(base + tape.fileName)},"high","image");` : ""}${urls(graph(scene.fileName))}.forEach(function(h){l("modulepreload",h,"low")})})()`;
        return { html, tags: [{ tag: "script", children: script, injectTo: "head" }] };
      },
    },
  };
}

/**
 * Production builds fail without the client env. Without VITE_PRIVY_APP_ID the app ships a
 * "Missing VITE_PRIVY_APP_ID" screen instead of signing in, which happened on 2026-12-15 when a
 * deploy was built from a fresh checkout with no `.env`.
 */
function requireClientEnv(): Plugin {
  return {
    name: "require-client-env",
    apply: "build",
    configResolved(config) {
      const missing = ["VITE_PRIVY_APP_ID"].filter((k) => !String(config.env[k] ?? "").trim());
      if (missing.length > 0) {
        throw new Error(`${missing.join(", ")} missing: copy .env.example to .env and fill it in.`);
      }
    },
  };
}

export default defineConfig({
  // scootchNotes (dev-only, serves /api/notes) sits before cloudflare() so the Worker never sees that path.
  plugins: [
    requireClientEnv(),
    react(),
    tailwindcss(),
    scootchNotes(),
    cloudflare(),
    landingPreload(),
  ],
  resolve: { alias },
  // 10-character hashes instead of the default 8, so every client file got a new URL once
  // (2026-12-15). Browsers and edges that cached index.html in place of a chunk during a deploy
  // kept that for a year (decisions.md: "Missing files are a 404"); new names skip those entries.
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            entryFileNames: "assets/[name]-[hash:10].js",
            chunkFileNames: "assets/[name]-[hash:10].js",
            assetFileNames: "assets/[name]-[hash:10][extname]",
          },
        },
      },
    },
  },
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
