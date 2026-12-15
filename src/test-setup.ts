// Vitest resolves some packages' `browser` builds, unlike the production Worker bundle
// (@cloudflare/vite-plugin uses their `workerd` builds). @solana/assertions' browser build throws
// unless `isSecureContext` is true. workerd is a secure (server) context, so declare it.
Object.defineProperty(globalThis, "isSecureContext", { value: true, configurable: true });
