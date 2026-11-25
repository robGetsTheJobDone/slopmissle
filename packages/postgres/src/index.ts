import type {
  MigrationPlan,
  RelationalColumn,
  RelationalIr,
  RelationalTable,
} from "@slopmissle/relational";
import { applyDatabaseAuthorization, createDatabasePlanManifest, emitProviderSqlExpression, emitProviderSqlQuery, relationalSchemaFingerprint } from "@slopmissle/relational";
import type { DatabasePlanManifest, ProviderSqlExternBinding } from "@slopmissle/relational";
import type { ApplicationIr, Expression, ProviderExpression, ProviderRequirement } from "@slopmissle/ir";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { decodeDatabaseRowValue, decodeDatabaseValue, encodeDatabaseValue, executeDatabaseMutationPlan, materializeDatabaseQueryResult, parseDatabasePlanManifest } from "@slopmissle/relational";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import { MigrationDriftError, migrationStatus, parseMigrationArtifact, validateMigrationChain, type AppliedMigration, type MigrationArtifact, type MigrationStatusEntry } from "@slopmissle/migration";

export const postgresProviderRequirements: ReadonlySet<ProviderRequirement> = new Set([
  "scalarArithmetic",
  "collectionProjection",
  "relationCollection",
  "elementWiseArithmetic",
  "scalarBroadcast",
  "aggregation",
  "conditionals",
  "nativeCalls",
  "nullableProjection",
]);

const postgresProviderDialect = {
  name: "postgres" as const,
  boolean: (value: boolean) => value ? "true" : "false",
  parameter: (index: number) => `$${index}`,
};

export function emitPostgresExpression(
  application: ApplicationIr,
  relational: RelationalIr,
  expression: ProviderExpression,
): string {
  return emitProviderSqlExpression(expression, { application, relational }, postgresProviderDialect);
}

export function emitPostgresQuery(
  application: ApplicationIr,
  relational: RelationalIr,
  queryId: string,
): string {
  return emitProviderSqlQuery(queryId, { application, relational }, postgresProviderDialect);
}

export function createPostgresDatabasePlan(
  application: ApplicationIr,
  relational: RelationalIr,
  persistenceId: string,
  externFunctions?: ReadonlyMap<string, ProviderSqlExternBinding>,
): DatabasePlanManifest {
  return createDatabasePlanManifest(application, relational, {
    persistenceId,
    dialect: postgresProviderDialect,
    ...(externFunctions ? { externFunctions } : {}),
  });
}

export function emitPostgresDatabaseBootstrap(
  input: DatabasePlanManifest,
  options: { connectionStringEnvironmentVariable?: string } = {},
): string {
  const plan = parseDatabasePlanManifest(input);
  if (plan.dialect !== "postgres") throw new Error(`Cannot emit a PostgreSQL bootstrap for a ${plan.dialect} plan`);
  const environmentVariable = options.connectionStringEnvironmentVariable ?? "DATABASE_URL";
  return `// Generated Slopmissle PostgreSQL database bootstrap. Do not edit.
import { Pool } from "pg";
import { createPostgresDatabaseAdapter, type PostgresQueryClient } from "@slopmissle/postgres";
import { createPostgresOutboxAdapter } from "@slopmissle/outbox-postgres";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = ${JSON.stringify(plan, null, 2)} as DatabasePlanManifest;

export async function createDatabaseBootstrap(options: {
  connectionString?: string;
  onQuery?: (event: { statement: string; durationMs: number; rowCount?: number; error?: string }) => void;
} = {}) {
  const connectionString = options.connectionString ?? process.env[${JSON.stringify(environmentVariable)}];
  if (!connectionString) throw new Error("Missing PostgreSQL connection string (${environmentVariable})");
  const pool = new Pool({ connectionString });
  const wrap = (client: { query: Function; release?: () => void }): PostgresQueryClient & { release?: () => void } => ({
    query: (text, values) => client.query(text, values),
    preparedQuery: (name, text, values) => client.query({ name, text, values: [...values] }),
    ...(client.release ? { release: () => client.release!() } : {}),
  });
  const client = {
    ...wrap(pool),
    connect: async () => wrap(await pool.connect()),
  };
  const persistence = createPostgresDatabaseAdapter({ client, plan: databasePlan, ...(options.onQuery ? { onQuery: options.onQuery } : {}) });
  try {
    await persistence.verifySchema();
  } catch (error) {
    await pool.end();
    throw error;
  }
  const outbox = databasePlan.outbox
    ? await createPostgresOutboxAdapter({
        client: pool,
        maxAttempts: databasePlan.outbox.retries + 1,
        backoff: databasePlan.outbox.backoff,
      })
    : undefined;
  return {
    persistence,
    ...(outbox ? { outbox } : {}),
    health: () => persistence.health(),
    close: async () => { await outbox?.close(); await pool.end(); },
  };
}
`;
}

export interface PostgresQueryClient {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ rows: Row[]; rowCount?: number | null }>;
  preparedQuery?<Row extends Record<string, unknown> = Record<string, unknown>>(name: string, text: string, values: readonly unknown[]): Promise<{ rows: Row[]; rowCount?: number | null }>;
}

export interface PostgresDatabasePool extends PostgresQueryClient {
  connect?(): Promise<PostgresQueryClient & { release?(): void }>;
}

export interface PostgresMigrationPool extends PostgresQueryClient {
  connect(): Promise<PostgresQueryClient & { release(): void }>;
}

const postgresMigrationLedgerSql = `create table if not exists slopmissle_app_migrations (
  id text primary key,
  sequence integer not null unique,
  name text not null,
  checksum text not null,
  from_fingerprint text,
  to_fingerprint text not null,
  applied_at timestamptz not null
)`;

async function postgresAppliedMigrations(client: PostgresQueryClient): Promise<AppliedMigration[]> {
  await client.query(postgresMigrationLedgerSql);
  const result = await client.query<{ id: string; checksum: string; from_fingerprint: string | null; to_fingerprint: string; applied_at: string | Date }>(
    "select id, checksum, from_fingerprint, to_fingerprint, applied_at from slopmissle_app_migrations order by sequence",
  );
  return result.rows.map((row) => ({
    id: row.id,
    checksum: row.checksum,
    fromFingerprint: row.from_fingerprint,
    toFingerprint: row.to_fingerprint,
    appliedAt: row.applied_at instanceof Date ? row.applied_at.toISOString() : String(row.applied_at),
  }));
}

async function postgresSchemaFingerprint(client: PostgresQueryClient): Promise<string | null> {
  const table = await client.query<{ exists: boolean }>("select to_regclass('slopmissle_app_schema_metadata') is not null as exists");
  if (!table.rows[0]?.exists) return null;
  const result = await client.query<{ fingerprint: string }>("select fingerprint from slopmissle_app_schema_metadata where id = 'application'");
  return result.rows[0]?.fingerprint ?? null;
}

export async function postgresMigrationStatus(pool: PostgresMigrationPool, input: readonly MigrationArtifact[]): Promise<MigrationStatusEntry[]> {
  const artifacts = input.map(parseMigrationArtifact);
  const client = await pool.connect();
  let result: MigrationStatusEntry[] | undefined;
  let failed = false;
  let failure: unknown;
  try {
    const applied = await postgresAppliedMigrations(client);
    const statuses = migrationStatus(artifacts, applied);
    const appliedIds = new Set(applied.map((entry) => entry.id));
    const expected = [...artifacts].sort((a, b) => a.sequence - b.sequence).filter((artifact) => appliedIds.has(artifact.id)).at(-1)?.toFingerprint
      ?? artifacts[0]?.fromFingerprint
      ?? null;
    const actual = await postgresSchemaFingerprint(client);
    if (actual !== expected) statuses.push({ id: "schema_fingerprint", state: "drifted", expectedChecksum: String(expected), appliedChecksum: String(actual) });
    result = statuses;
  } catch (error) {
    failed = true;
    failure = error;
  } finally {
    try { client.release(); } catch (error) {
      if (!failed) {
        failed = true;
        failure = error;
      }
    }
  }
  if (failed) throw failure;
  return result!;
}

export async function applyPostgresMigrations(pool: PostgresMigrationPool, input: readonly MigrationArtifact[]): Promise<MigrationStatusEntry[]> {
  const artifacts = input.map(parseMigrationArtifact).sort((a, b) => a.sequence - b.sequence);
  validateMigrationChain(artifacts);
  const client = await pool.connect();
  let locked = false;
  let result: MigrationStatusEntry[] | undefined;
  let failed = false;
  let failure: unknown;
  try {
    await client.query("select pg_advisory_lock(hashtext('slopmissle_app_migrations'))");
    locked = true;
    await client.query(postgresMigrationLedgerSql);
    for (const artifact of artifacts) {
      await client.query("begin");
      try {
        const applied = await client.query<{ checksum: string }>("select checksum from slopmissle_app_migrations where id = $1", [artifact.id]);
        if (applied.rows[0]) {
          if (applied.rows[0].checksum !== artifact.checksum) throw new MigrationDriftError(`Applied migration ${artifact.id} has a different checksum`);
          await client.query("commit");
          continue;
        }
        const current = await postgresSchemaFingerprint(client);
        if (current !== artifact.fromFingerprint) {
          throw new MigrationDriftError(`Migration ${artifact.id} expects schema ${String(artifact.fromFingerprint)} but database has ${String(current)}`);
        }
        await client.query(artifact.sql);
        const migrated = await postgresSchemaFingerprint(client);
        if (migrated !== artifact.toFingerprint) {
          throw new MigrationDriftError(`Migration ${artifact.id} did not install expected schema ${artifact.toFingerprint}; received ${String(migrated)}`);
        }
        await client.query(
          "insert into slopmissle_app_migrations (id, sequence, name, checksum, from_fingerprint, to_fingerprint, applied_at) values ($1, $2, $3, $4, $5, $6, $7)",
          [artifact.id, artifact.sequence, artifact.name, artifact.checksum, artifact.fromFingerprint, artifact.toFingerprint, new Date().toISOString()],
        );
        await client.query("commit");
      } catch (error) {
        try { await client.query("rollback"); } catch { /* preserve the migration or commit failure */ }
        throw error;
      }
    }
    const finalFingerprint = await postgresSchemaFingerprint(client);
    if (artifacts.length && finalFingerprint !== artifacts.at(-1)!.toFingerprint) {
      throw new MigrationDriftError(`Migration chain ended at schema ${String(finalFingerprint)}, expected ${artifacts.at(-1)!.toFingerprint}`);
    }
    result = migrationStatus(artifacts, await postgresAppliedMigrations(client));
  } catch (error) {
    failed = true;
    failure = error;
  } finally {
    if (locked) {
      try { await client.query("select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))"); }
      catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    }
    try { client.release(); } catch (error) {
      if (!failed) {
        failed = true;
        failure = error;
      }
    }
  }
  if (failed) throw failure;
  return result!;
}

export async function adoptPostgresMigrations(pool: PostgresMigrationPool, input: readonly MigrationArtifact[]): Promise<MigrationStatusEntry[]> {
  const artifacts = input.map(parseMigrationArtifact).sort((a, b) => a.sequence - b.sequence);
  validateMigrationChain(artifacts);
  if (artifacts.length === 0) return [];
  const client = await pool.connect();
  let locked = false;
  let result: MigrationStatusEntry[] | undefined;
  let failed = false;
  let failure: unknown;
  try {
    await client.query("select pg_advisory_lock(hashtext('slopmissle_app_migrations'))");
    locked = true;
    await client.query("begin");
    try {
      if ((await postgresAppliedMigrations(client)).length > 0) throw new MigrationDriftError("Cannot adopt migrations after the migration ledger has been populated");
      const current = await postgresSchemaFingerprint(client);
      if (current !== artifacts.at(-1)!.toFingerprint) {
        throw new MigrationDriftError(`Cannot adopt migration chain ending at ${artifacts.at(-1)!.toFingerprint}; database has ${String(current)}`);
      }
      const appliedAt = new Date().toISOString();
      for (const artifact of artifacts) {
        await client.query(
          "insert into slopmissle_app_migrations (id, sequence, name, checksum, from_fingerprint, to_fingerprint, applied_at) values ($1, $2, $3, $4, $5, $6, $7)",
          [artifact.id, artifact.sequence, artifact.name, artifact.checksum, artifact.fromFingerprint, artifact.toFingerprint, appliedAt],
        );
      }
      await client.query("commit");
    } catch (error) {
      try { await client.query("rollback"); } catch { /* preserve the adoption or commit failure */ }
      throw error;
    }
    result = migrationStatus(artifacts, await postgresAppliedMigrations(client));
  } catch (error) {
    failed = true;
    failure = error;
  } finally {
    if (locked) {
      try { await client.query("select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))"); }
      catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    }
    try { client.release(); } catch (error) {
      if (!failed) {
        failed = true;
        failure = error;
      }
    }
  }
  if (failed) throw failure;
  return result!;
}

export interface PostgresNodeApplicationTargetOptions {
  databasePlan: unknown;
  schemaSql: string;
  outboxSql?: string | undefined;
}

/** PostgreSQL's provider-neutral contribution to complete-application generation. */
export function postgresNodeApplicationTarget(
  options: PostgresNodeApplicationTargetOptions,
): ApplicationTargetContributor {
  return {
    id: "postgres",
    role: "persistence",
    provides: ["persistence:relational", "persistence:postgres", "persistence:runtime", "events:runtime"],
    emit: (context) => ({
      dependencies: {
        "@slopmissle/postgres": "workspace:*",
        "@slopmissle/outbox-postgres": "workspace:*",
        "@slopmissle/relational": "workspace:*",
        ...(context.application.authentication ? { "@slopmissle/auth-node": "workspace:*" } : {}),
        pg: "^8.22.0",
      },
      files: [{
        path: "src/persistence.generated.ts",
        contents: `// Generated PostgreSQL target. Do not edit.
import { Pool } from "pg";
import { createPostgresDatabaseAdapter, type PostgresQueryClient } from "@slopmissle/postgres";
import { createPostgresOutboxAdapter } from "@slopmissle/outbox-postgres";
import type { DatabasePlanManifest } from "@slopmissle/relational";
${context.application.authentication ? 'import { createGeneratedAuthentication } from "./authentication.generated.js";' : ''}

const databasePlan = ${JSON.stringify(options.databasePlan, null, 2)} as DatabasePlanManifest;
const schemaSql = ${JSON.stringify(options.schemaSql)};
const outboxSql = ${JSON.stringify(options.outboxSql ?? "")};

export async function createGeneratedPersistence(_directory: string) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing PostgreSQL connection string (DATABASE_URL)");
  const pool = new Pool({ connectionString });
  if (process.env.SLOPMISSLE_AUTO_MIGRATE === "true") {
    await pool.query(schemaSql);
    if (outboxSql) await pool.query(outboxSql);
  }
  const wrap = (client: { query: Function; release?: () => void }): PostgresQueryClient & { release?: () => void } => ({
    query: (text, values) => client.query(text, values),
    preparedQuery: (name, text, values) => client.query({ name, text, values: [...values] }),
    ...(client.release ? { release: () => client.release!() } : {}),
  });
  const client = { ...wrap(pool), connect: async () => wrap(await pool.connect()) };
  const persistence = createPostgresDatabaseAdapter({ client, plan: databasePlan });
  await persistence.verifySchema();
  const events = databasePlan.outbox
    ? await createPostgresOutboxAdapter({ client: pool, initializeSchema: false, maxAttempts: databasePlan.outbox.retries + 1, backoff: databasePlan.outbox.backoff })
    : undefined;
  ${context.application.authentication ? 'const authentication = await createGeneratedAuthentication(pool);' : ''}
  return {
    persistence,
    ...(events ? { events } : {}),
    ${context.application.authentication ? 'authentication,' : ''}
    close: async () => { ${context.application.authentication ? 'authentication.close(); ' : ''}if (events) await events.close(); await pool.end(); },
  };
}
`,
      }, ...(context.application.authentication ? [{
        path: "src/authentication.generated.ts",
        contents: `// Generated PostgreSQL authentication adapter. Do not edit.
import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { createNodeAuthentication, decodeOidcTransactionKey, migratePostgresAuthentication } from "@slopmissle/auth-node";
import { manifest } from "./generated.js";

const authentication = manifest.authentication!;

export async function createGeneratedAuthentication(pool: Pool) {
  await migratePostgresAuthentication(pool);
  const configuredKey = process.env.SLOPMISSLE_OIDC_TRANSACTION_KEY;
  const hasOidc = ${JSON.stringify(context.application.authentication.providers.some((provider) => provider.kind === "oidc"))};
  if (hasOidc && !configuredKey) throw new Error("Missing OIDC transaction key (SLOPMISSLE_OIDC_TRANSACTION_KEY)");
  const identity = await createNodeAuthentication({
    manifest: JSON.parse(JSON.stringify(authentication)),
    pool,
    configuration: process.env,
    oidcTransactionKey: configuredKey ? decodeOidcTransactionKey(configuredKey) : randomBytes(32),
    oidcRedirectUris: (process.env.SLOPMISSLE_OIDC_REDIRECT_URIS ?? "").split(",").map((value: string) => value.trim()).filter(Boolean),
    notifications: { async sendIdentifierVerification() {}, async sendPasswordReset() {} },
    initialRoles: (process.env.SLOPMISSLE_REGISTRATION_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean),
  });
  const bootstrapIdentifier = process.env.SLOPMISSLE_BOOTSTRAP_IDENTITY?.trim();
  const bootstrapPassword = process.env.SLOPMISSLE_BOOTSTRAP_PASSWORD;
  const bootstrapRoles = (process.env.SLOPMISSLE_BOOTSTRAP_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
  if (bootstrapIdentifier && bootstrapPassword) {
    const provider = authentication.providers.find((value) => value.kind === "password");
    if (!provider) throw new Error("Bootstrap identity requires a password provider");
    let existing = await pool.query<{ user_id: string }>("select user_id from slopmissle_auth_password_identities where provider_id = $1 and identifier = $2", [provider.id, bootstrapIdentifier]);
    if (!existing.rows[0]) {
      await identity.runtime.passwordSignUp(provider.name, { identifier: bootstrapIdentifier, password: bootstrapPassword });
      existing = await pool.query<{ user_id: string }>("select user_id from slopmissle_auth_password_identities where provider_id = $1 and identifier = $2", [provider.id, bootstrapIdentifier]);
      await pool.query("update slopmissle_auth_password_identities set identifier_verified = true where provider_id = $1 and user_id = $2", [provider.id, existing.rows[0]!.user_id]);
      await pool.query("update slopmissle_auth_users set roles = $2::jsonb where id = $1", [existing.rows[0]!.user_id, JSON.stringify(bootstrapRoles)]);
    }
  }
  return { runtime: identity.runtime, close() {} };
}
`,
      }] : [])],
    }),
  };
}

export interface DatabasePersistenceAdapter {
  query<TResult>(request: { query: string; descriptor: unknown; parameters: Record<string, unknown>; authorization?: { principal: { id: string; roles: string[]; memberships?: Array<{ role: string; resourceId: string }>; [key: string]: unknown }; permission: string; predicate: unknown } }): Promise<TResult>;
  transaction<TResult>(work: () => Promise<TResult>): Promise<TResult>;
  get<TEntity>(entity: string, key: unknown): Promise<TEntity>;
  create<TEntity>(entity: string, values: Record<string, unknown>): Promise<TEntity>;
  update<TEntity>(entity: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity>;
  delete(entity: string, key: unknown): Promise<void>;
  executeMutation<TResult>(mutation: string, input: Record<string, unknown>, context?: { principal?: Readonly<Record<string, unknown>> | undefined }): Promise<TResult>;
  enqueueOutbox?(event: string, payload: unknown, options?: { id?: string; maxAttempts?: number; occurredAt?: Date }): Promise<string>;
  verifySchema(): Promise<void>;
  health(): Promise<{ status: "healthy" | "unhealthy"; error?: string }>;
}

const quoteIdentifier = (value: string) => `"${value.replaceAll('"', '""')}"`;

const preparedStatementName = (base: string, sql: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < sql.length; index += 1) hash = Math.imul(hash ^ sql.charCodeAt(index), 0x01000193) >>> 0;
  return `${base.slice(0, 53)}_${hash.toString(16).padStart(8, "0")}`;
};

export function createPostgresDatabaseAdapter(options: {
  client: PostgresDatabasePool;
  plan: DatabasePlanManifest;
  onQuery?: (event: { statement: string; durationMs: number; rowCount?: number; error?: string }) => void;
}): DatabasePersistenceAdapter {
  const plan = parseDatabasePlanManifest(options.plan);
  if (plan.dialect !== "postgres") throw new Error(`PostgreSQL adapter cannot execute ${plan.dialect} plans`);
  const transactionClient = new AsyncLocalStorage<PostgresQueryClient>();
  const client = () => transactionClient.getStore() ?? options.client;
  const entity = (name: string) => {
    const found = plan.entities.find((candidate) => candidate.name === name || candidate.sourceEntityId === name);
    if (!found) throw new Error(`Unknown database entity ${name}`);
    return found;
  };
  const decodeEntity = <T>(definition: ReturnType<typeof entity>, row: Record<string, unknown>): T =>
    decodeDatabaseRowValue(row, definition.codec, "postgres") as T;
  const adapter: DatabasePersistenceAdapter = {
    async query<TResult>(request: Parameters<DatabasePersistenceAdapter["query"]>[0]): Promise<TResult> {
      const query = plan.queries.find((candidate) => candidate.name === request.query || candidate.sourceQueryId === request.query);
      if (!query) throw new Error(`Unknown database query ${request.query}`);
      const effectiveParameters = Object.fromEntries(query.parameters.map((parameter) => [
        parameter.name,
        Object.prototype.hasOwnProperty.call(request.parameters, parameter.name) ? request.parameters[parameter.name] : parameter.defaultValue,
      ]));
      const values = query.parameters.map((parameter) => {
        const value = effectiveParameters[parameter.name];
        if (value === undefined) throw new Error(`Missing query parameter ${parameter.name}`);
        return encodeDatabaseValue(value, parameter.codec, "postgres");
      });
      const authorized = applyDatabaseAuthorization(query, request.authorization, postgresProviderDialect, values.length);
      const started = performance.now();
      let result: { rows: Record<string, unknown>[]; rowCount?: number | null };
      try {
        const active = client();
        result = active.preparedQuery
          ? await active.preparedQuery(preparedStatementName(query.statementName, authorized.sql), authorized.sql, [...values, ...authorized.values])
          : await active.query(authorized.sql, [...values, ...authorized.values]);
        options.onQuery?.({ statement: query.statementName, durationMs: performance.now() - started, rowCount: result.rows.length });
      } catch (error) {
        options.onQuery?.({ statement: query.statementName, durationMs: performance.now() - started, error: error instanceof Error ? error.message : String(error) });
        throw error;
      }
      return materializeDatabaseQueryResult(query, result.rows, effectiveParameters, "postgres") as TResult;
    },
    async transaction<TResult>(work: () => Promise<TResult>) {
      if (transactionClient.getStore()) return work();
      const acquired = options.client.connect ? await options.client.connect() : options.client;
      let began = false;
      let result: TResult | undefined;
      let failed = false;
      let failure: unknown;
      try {
        await acquired.query("begin");
        began = true;
        result = await transactionClient.run(acquired, work);
        await acquired.query("commit");
      } catch (error) {
        failed = true;
        failure = error;
        if (began) {
          try { await acquired.query("rollback"); } catch { /* preserve the work or commit failure */ }
        }
      } finally {
        if ("release" in acquired && typeof acquired.release === "function") {
          try { acquired.release(); } catch (error) {
            if (!failed) {
              failed = true;
              failure = error;
            }
          }
        }
      }
      if (failed) throw failure;
      return result as TResult;
    },
    async enqueueOutbox(event, payload, enqueueOptions = {}) {
      const id = enqueueOptions.id ?? randomUUID();
      const occurredAt = enqueueOptions.occurredAt ?? new Date();
      const maxAttempts = enqueueOptions.maxAttempts ?? 8;
      if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) throw new Error("Outbox maxAttempts must be positive");
      await client().query(
        `insert into slopmissle_outbox_events (id, event_name, payload, max_attempts, next_attempt_at, occurred_at)
         values ($1, $2, $3::jsonb, $4, $5::timestamptz, $5::timestamptz)
         on conflict (id) do nothing`,
        [id, event, JSON.stringify(payload), maxAttempts, occurredAt.toISOString()],
      );
      return id;
    },
    async get<TEntity>(name: string, key: unknown): Promise<TEntity> {
      const definition = entity(name);
      const result = await client().query<Record<string, unknown>>(
        `select * from ${quoteIdentifier(definition.table)} where ${quoteIdentifier("id")} = $1`,
        [key],
      );
      const row = result.rows[0];
      if (!row) throw new Error(`Get ${definition.name} matched no row`);
      return decodeEntity<TEntity>(definition, row);
    },
    async create<TEntity>(name: string, values: Record<string, unknown>): Promise<TEntity> {
      const definition = entity(name);
      const supplied: Record<string, unknown> = { id: values.id ?? randomUUID(), ...values };
      const selected = [{ name: "id", column: "id", codec: { kind: "scalar", type: "string" } as const }, ...definition.fields]
        .filter((field) => supplied[field.name] !== undefined);
      const encoded = selected.map((field) => encodeDatabaseValue(supplied[field.name], field.codec, "postgres"));
      const sql = `insert into ${quoteIdentifier(definition.table)} (${selected.map((field) => quoteIdentifier(field.column)).join(", ")}) values (${selected.map((_, index) => `$${index + 1}`).join(", ")}) returning *`;
      const result = await client().query(sql, encoded);
      if (!result.rows[0]) throw new Error(`Create ${definition.name} returned no row`);
      return decodeEntity<TEntity>(definition, result.rows[0]);
    },
    async update<TEntity>(name: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity> {
      const definition = entity(name);
      const selected = definition.fields.filter((field) => changes[field.name] !== undefined);
      if (selected.length === 0) throw new Error(`Update ${definition.name} has no changes`);
      const values = selected.map((field) => encodeDatabaseValue(changes[field.name], field.codec, "postgres"));
      values.push(key);
      const sql = `update ${quoteIdentifier(definition.table)} set ${selected.map((field, index) => `${quoteIdentifier(field.column)} = $${index + 1}`).join(", ")} where ${quoteIdentifier("id")} = $${values.length} returning *`;
      const result = await client().query(sql, values);
      if (!result.rows[0]) throw new Error(`Update ${definition.name} matched no row`);
      return decodeEntity<TEntity>(definition, result.rows[0]);
    },
    async delete(name: string, key: unknown): Promise<void> {
      const definition = entity(name);
      const result = await client().query(`delete from ${quoteIdentifier(definition.table)} where ${quoteIdentifier("id")} = $1`, [key]);
      if (result.rowCount === 0) throw new Error(`Delete ${definition.name} matched no row`);
    },
    async executeMutation<TResult>(name: string, input: Record<string, unknown>, context: { principal?: Readonly<Record<string, unknown>> | undefined } = {}): Promise<TResult> {
      const mutation = plan.mutations.find((candidate) => candidate.name === name || candidate.sourceMutationId === name);
      if (!mutation) throw new Error(`Unknown database mutation ${name}`);
      return adapter.transaction(async () => executeDatabaseMutationPlan(mutation, input, "postgres", {
        async all(sql, values) { return (await client().query(sql, values)).rows; },
        executeQuery(queryId, parameters) { return adapter.query({ query: queryId, descriptor: null, parameters }); },
        resolveQuery(queryId) { return plan.queries.find((candidate) => candidate.name === queryId || candidate.sourceQueryId === queryId); },
        generateId: randomUUID,
        enqueueOutbox(event, payload, outboxOptions) { return adapter.enqueueOutbox!(event, payload, outboxOptions); },
      }, context)) as Promise<TResult>;
    },
    async verifySchema() {
      const result = await client().query<{ fingerprint: string }>("select fingerprint from slopmissle_app_schema_metadata where id = 'application'");
      if (result.rows[0]?.fingerprint !== plan.schemaFingerprint) throw new Error(`Database schema fingerprint mismatch: expected ${plan.schemaFingerprint}, received ${result.rows[0]?.fingerprint ?? "missing"}`);
    },
    async health() {
      try { await adapter.verifySchema(); return { status: "healthy" }; }
      catch (error) { return { status: "unhealthy", error: error instanceof Error ? error.message : String(error) }; }
    },
  };
  return adapter;
}

function sqlExpression(expression: Expression): string {
  switch (expression.kind) {
    case "literal": return expression.value === null ? "null" : typeof expression.value === "string" ? `'${expression.value.replaceAll("'", "''")}'` : String(expression.value);
    case "path": return expression.segments.at(-1) ?? expression.root.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
    case "binary": {
      if (expression.operator === "has" || expression.operator === "append") throw new Error(`Expression ${expression.operator} is not supported in a SQL check constraint`);
      return `(${sqlExpression(expression.left)} ${{ and: "and", or: "or", "==": "=", "!=": "<>", contains: "like", "+": "+", "-": "-", "*": "*", "/": "/", "<": "<", "<=": "<=", ">": ">", ">=": ">=" }[expression.operator]} ${sqlExpression(expression.right)})`;
    }
    case "unary": return expression.operator === "not" ? `(not ${sqlExpression(expression.operand)})` : `(-${sqlExpression(expression.operand)})`;
    case "aggregate": return `${expression.function === "average" ? "avg" : expression.function === "minimum" ? "min" : expression.function === "maximum" ? "max" : expression.function}(${sqlExpression(expression.operand)})`;
    default: throw new Error(`Expression ${expression.kind} is not supported in a SQL check constraint`);
  }
}

function columnSql(column: RelationalColumn): string {
  const type = column.type === "json" ? "jsonb" : column.type === "timestamp" ? "timestamptz" : column.type;
  return `${column.name} ${type}${column.nullable ? "" : " not null"}${column.systemManaged ? " default current_timestamp" : ""}`;
}

function createTableSql(table: RelationalTable): string {
  const primaryKeys = new Set(table.primaryKey);
  const columnNames = new Map(
    table.columns.map((column) => [column.id, column.name]),
  );
  const columns = table.columns.filter((column) => !column.systemManaged).map((column) => {
    if (primaryKeys.has(column.id)) {
      return `  ${column.name} ${column.type === "json" ? "jsonb" : column.type} primary key`;
    }
    return `  ${columnSql(column)}`;
  });
  const foreignKeys = table.foreignKeys.map(
    (foreignKey) =>
      `  constraint ${foreignKey.name} foreign key (${foreignKey.columns.map((column) => columnNames.get(column)).join(", ")}) references ${foreignKey.targetTableName} (${foreignKey.targetColumnNames.join(", ")})`,
  );
  const checks = table.checks.map(
    (check) =>
      `  constraint ${check.name} check ${sqlExpression(check.expression)}`,
  );
  const create = `create table ${table.name} (\n${[...columns, ...foreignKeys, ...checks].join(",\n")}\n);`;
  const indexes = table.indexes.map(
    (index) =>
      `create${index.unique ? " unique" : ""} index ${index.name} on ${table.name} (${index.columns.map((column) => columnNames.get(column)).join(", ")});`,
  );
  const managedColumns = table.columns.filter((column) => column.systemManaged).map((column) => `alter table ${table.name}\nadd column ${columnSql(column)};`);
  const updateTrigger = table.columns.some((column) => column.systemManaged === "updatedAt")
    ? `create trigger ${table.name}_set_updated_at before update on ${table.name}\nfor each row execute function slopmissle_app_set_updated_at();`
    : "";
  return [create, ...managedColumns, ...indexes, updateTrigger].filter(Boolean).join("\n\n");
}

function dependencyOrder(tables: RelationalTable[]): RelationalTable[] {
  const byId = new Map(tables.map((table) => [table.id, table]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: RelationalTable[] = [];
  const visit = (table: RelationalTable) => {
    if (visited.has(table.id)) return;
    if (visiting.has(table.id)) return;
    visiting.add(table.id);
    for (const foreignKey of table.foreignKeys) {
      if (foreignKey.targetTableId !== table.id) {
        const target = byId.get(foreignKey.targetTableId);
        if (target) visit(target);
      }
    }
    visiting.delete(table.id);
    visited.add(table.id);
    ordered.push(table);
  };
  for (const table of tables) visit(table);
  return ordered;
}

export function emitPostgres(ir: RelationalIr): string {
  const statements = ir.databases.flatMap((database) =>
    dependencyOrder(database.tables).map(createTableSql),
  );
  return [
    "-- Generated from the relational target IR. Do not edit.",
    "create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);",
    `insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '${relationalSchemaFingerprint(ir)}') on conflict (id) do update set fingerprint = excluded.fingerprint;`,
    ...(statements.length ? ["create or replace function slopmissle_app_set_updated_at() returns trigger as $$\nbegin\n  new.updated_at = current_timestamp;\n  return new;\nend;\n$$ language plpgsql;"] : []),
    ...statements,
    "",
  ].join("\n\n");
}

export function emitPostgresMigration(plan: MigrationPlan): string {
  const createTables = dependencyOrder(
    plan.operations
      .filter((operation) => operation.kind === "createTable")
      .map((operation) => operation.table),
  ).map(createTableSql);
  const changes = plan.operations
    .filter((operation) => operation.kind !== "createTable")
    .map((operation) => {
    switch (operation.kind) {
      case "addColumn":
        return `alter table ${operation.tableName}\nadd column ${columnSql(operation.column)};${operation.column.systemManaged === "updatedAt" ? `\n\ncreate trigger ${operation.tableName}_set_updated_at before update on ${operation.tableName}\nfor each row execute function slopmissle_app_set_updated_at();` : ""}`;
      case "renameColumn":
        return `alter table ${operation.tableName}\nrename column ${operation.from} to ${operation.to};`;
    }
  });
  const statements = [...createTables, ...changes];
  const fingerprint = plan.diagnostics.length === 0
    ? `insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '${plan.targetSchemaFingerprint}') on conflict (id) do update set fingerprint = excluded.fingerprint;`
    : "";
  return [
    "-- Generated from a relational IR migration plan. Review before applying.",
    "create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);",
    ...(createTables.length || plan.operations.some((operation) => operation.kind === "addColumn" && operation.column.systemManaged === "updatedAt") ? ["create or replace function slopmissle_app_set_updated_at() returns trigger as $$\nbegin\n  new.updated_at = current_timestamp;\n  return new;\nend;\n$$ language plpgsql;"] : []),
    ...statements,
    fingerprint,
    "",
  ].join("\n\n");
}
