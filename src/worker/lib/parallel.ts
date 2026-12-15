/**
 * Await independent checks together, but fail as if they had run one after another: when several
 * reject, the earliest in the list wins, so the error a client sees doesn't depend on which
 * round trip happened to finish first.
 */
export async function allInOrder<const T extends readonly unknown[]>(
  tasks: T,
): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  const results = await Promise.allSettled(tasks);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return results.map((r) => (r as PromiseFulfilledResult<unknown>).value) as {
    -readonly [K in keyof T]: Awaited<T[K]>;
  };
}
