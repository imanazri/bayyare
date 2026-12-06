// Server-only Hasura GraphQL client — docs/PLAN.md §8.
// fetch(NHOST_GRAPHQL_URL) with x-hasura-admin-secret. Admin bypasses Hasura permissions, so EVERY
// operation must filter by the owner userId passed in by a service. Never forward client GraphQL.
// Map snake_case rows to camelCase DTOs here. TODO
export {};
