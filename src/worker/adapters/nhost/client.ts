// Server-only Hasura GraphQL client — docs/PLAN.md §8.
// The admin secret bypasses Hasura permissions, so EVERY operation built on this must filter by an
// owner userId passed in by a service. Only static query documents + variables; never forward
// client-supplied GraphQL. Raw GraphQL errors are never logged or returned (they can echo data).

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type NhostConfig = { graphqlUrl: string; adminSecret: string };

export class NhostError extends Error {
  constructor(
    message: string,
    /** Hasura `extensions.code` values (e.g. "constraint-violation"), safe to log. */
    public readonly codes: string[] = [],
  ) {
    super(message);
    this.name = "NhostError";
  }
}

export type NhostClient = {
  request<T>(query: string, variables?: Record<string, unknown>): Promise<T>;
};

export function nhostConfigFromEnv(env: Env): NhostConfig {
  return { graphqlUrl: env.NHOST_GRAPHQL_URL, adminSecret: env.NHOST_ADMIN_SECRET };
}

type GraphQLResponse<T> = {
  data?: T | null;
  errors?: { extensions?: { code?: unknown } }[];
};

export function createNhostClient(config: NhostConfig, fetchFn: FetchFn = fetch): NhostClient {
  return {
    async request<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
      let res: Response;
      try {
        res = await fetchFn(config.graphqlUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hasura-admin-secret": config.adminSecret,
          },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(8_000),
        });
      } catch (err) {
        throw new NhostError(`Nhost request failed: ${(err as Error).name}`);
      }
      if (!res.ok) throw new NhostError(`Nhost HTTP ${res.status}`);

      const body = (await res.json().catch(() => null)) as GraphQLResponse<T> | null;
      if (!body) throw new NhostError("Nhost returned a non-JSON response");
      if (body.errors?.length) {
        const codes = body.errors.map((e) => String(e.extensions?.code ?? "unknown"));
        throw new NhostError(`Nhost GraphQL error: ${codes.join(", ")}`, codes);
      }
      if (body.data == null) throw new NhostError("Nhost returned no data");
      return body.data;
    },
  };
}
