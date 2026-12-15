// Mirror the hosted Hasura metadata into nhost/metadata (Hasura metadata v3 directory format).
// The Nhost CLI needs Docker to dump metadata; this uses the admin metadata API instead.
//   bun --env-file=.dev.vars scripts/nhost-export-metadata.ts
// Reads NHOST_GRAPHQL_URL + NHOST_ADMIN_SECRET. Never prints secrets.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const graphqlUrl = process.env.NHOST_GRAPHQL_URL;
const adminSecret = process.env.NHOST_ADMIN_SECRET;
if (!graphqlUrl || !adminSecret)
  throw new Error("NHOST_GRAPHQL_URL and NHOST_ADMIN_SECRET are required");

// https://<sub>.graphql.<region>.nhost.run/v1 -> https://<sub>.hasura.<region>.nhost.run/v1/metadata
const metadataUrl = `${new URL(graphqlUrl).origin.replace(".graphql.", ".hasura.")}/v1/metadata`;

type Table = { table: { schema: string; name: string } } & Record<string, unknown>;
type Fn = { function: { schema: string; name: string } } & Record<string, unknown>;
type Source = { name: string; kind: string; tables?: Table[]; functions?: Fn[] } & Record<
  string,
  unknown
>;
type Metadata = { sources: Source[] } & Record<string, unknown>;

const res = await fetch(metadataUrl, {
  method: "POST",
  headers: { "content-type": "application/json", "x-hasura-admin-secret": adminSecret },
  body: JSON.stringify({ type: "export_metadata", version: 2, args: {} }),
});
if (!res.ok) throw new Error(`export_metadata failed: HTTP ${res.status}`);
const { metadata } = (await res.json()) as { metadata: Metadata };

const root = "nhost/metadata";
const yaml = (v: unknown) => `${Bun.YAML.stringify(v, null, 2).trimEnd()}\n`;
const put = async (path: string, value: unknown) => {
  const file = join(root, path);
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, typeof value === "string" ? value : yaml(value));
};

await rm(root, { recursive: true, force: true });
await put("version.yaml", { version: 3 });

const databases = [];
for (const { tables = [], functions = [], ...source } of metadata.sources) {
  const base = `databases/${source.name}`;
  const tableFiles = tables
    .toSorted((a, b) =>
      `${a.table.schema}_${a.table.name}`.localeCompare(`${b.table.schema}_${b.table.name}`),
    )
    .map((t) => ({ file: `${t.table.schema}_${t.table.name}.yaml`, t }));
  for (const { file, t } of tableFiles) await put(`${base}/tables/${file}`, t);
  await put(
    `${base}/tables/tables.yaml`,
    tableFiles.map(({ file }) => `!include ${file}`),
  );
  const entry: Record<string, unknown> = {
    ...source,
    tables: `!include ${source.name}/tables/tables.yaml`,
  };
  if (functions.length > 0) {
    const fnFiles = functions.map((f) => ({
      file: `${f.function.schema}_${f.function.name}.yaml`,
      f,
    }));
    for (const { file, f } of fnFiles) await put(`${base}/functions/${file}`, f);
    await put(
      `${base}/functions/functions.yaml`,
      fnFiles.map(({ file }) => `!include ${file}`),
    );
    entry.functions = `!include ${source.name}/functions/functions.yaml`;
  }
  databases.push(entry);
}
await put("databases/databases.yaml", databases);

const actions = metadata.actions ?? [];
await put("actions.graphql", "");
await put("actions.yaml", {
  actions,
  custom_types: metadata.custom_types ?? { enums: [], input_objects: [], objects: [], scalars: [] },
});
const rest: Record<string, unknown> = {
  "allow_list.yaml": metadata.allowlist ?? [],
  "api_limits.yaml": metadata.api_limits ?? {},
  "backend_configs.yaml": metadata.backend_configs ?? {},
  "cron_triggers.yaml": metadata.cron_triggers ?? [],
  "graphql_schema_introspection.yaml": metadata.graphql_schema_introspection ?? {},
  "inherited_roles.yaml": metadata.inherited_roles ?? [],
  "metrics_config.yaml": metadata.metrics_config ?? {},
  "network.yaml": metadata.network ?? {},
  "opentelemetry.yaml": metadata.opentelemetry ?? {},
  "query_collections.yaml": metadata.query_collections ?? [],
  "remote_schemas.yaml": metadata.remote_schemas ?? [],
  "rest_endpoints.yaml": metadata.rest_endpoints ?? [],
};
for (const [file, value] of Object.entries(rest)) await put(file, value);

console.log(
  `Wrote ${root}: ${metadata.sources.map((s) => `${s.name} (${s.tables?.length ?? 0} tables)`).join(", ")}`,
);
