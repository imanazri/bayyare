// Rate limiting for public routes (public invoice lookup, quote, verify) — docs/PLAN.md §12.
// Prefer the Workers Rate Limiting binding (add `ratelimits` to wrangler.jsonc) keyed by IP + token.
// TODO(phase 2)
export {};
