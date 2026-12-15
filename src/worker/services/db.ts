// Turns Nhost adapter failures into safe AppErrors. Only Hasura error *codes* are logged.
import { NhostError } from "../adapters/nhost/client";
import { AppError } from "../middleware/errors";

export function dbUnavailable(err: unknown): never {
  if (err instanceof AppError) throw err;
  if (err instanceof NhostError) console.warn("Nhost:", err.message);
  else console.warn("Nhost: unexpected failure", err instanceof Error ? err.name : typeof err);
  throw new AppError(
    503,
    "database_unavailable",
    "Couldn't reach the database. Try again shortly.",
  );
}

/** Runs a DB call; known constraint codes can be mapped by `onCodes`, everything else → 503. */
export async function withDb<T>(
  fn: () => Promise<T>,
  onCodes?: (codes: string[]) => AppError | undefined,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof NhostError && onCodes) {
      const mapped = onCodes(err.codes);
      if (mapped) throw mapped;
    }
    dbUnavailable(err);
  }
}
