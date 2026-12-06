import { ApiRequestError } from "@web/lib/api";

type Issue = { path: ReadonlyArray<PropertyKey>; message: string };

/** zod issues → { "billingDetails.email": "Enter a valid email", "items.0.quantity": "…" }. First issue wins. */
export function issuesToFieldErrors(issues: ReadonlyArray<Issue>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_form";
    out[key] ??= issue.message;
  }
  return out;
}

/** User-facing message for any thrown error (API errors carry a safe message). */
export function errorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (err instanceof ApiRequestError) return err.message;
  return fallback;
}
