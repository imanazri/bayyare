// Thin fetch wrapper for our own /api routes. The browser never talks to Nhost/Hasura or CoinGecko directly.

export type ApiError = { code: string; message: string };

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly error: ApiError,
  ) {
    super(error.message);
  }
}

type TokenGetter = () => Promise<string | null>;

/** Call with Privy's `getAccessToken` for private routes; omit for public ones. */
export async function api<T>(
  path: string,
  init: RequestInit = {},
  getToken?: TokenGetter,
): Promise<T> {
  if (import.meta.env.DEV) {
    // Dev-only break-UI fixtures (?data=worst|empty|one|huge|error). Tree-shaken from production.
    const { devDataMode } = await import("../dev/mode");
    const mode = devDataMode();
    if (mode) {
      const { devFixture } = await import("../dev/fixtures");
      return (await devFixture(mode, path, init)) as T;
    }
  }
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const token = getToken ? await getToken() : null;
  if (token) headers.set("authorization", `Bearer ${token}`);

  const res = await fetch(`/api${path}`, { ...init, headers });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiRequestError(
      res.status,
      body?.error ?? { code: "network", message: `Request failed (${res.status})` },
    );
  }
  return body as T;
}
