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

export const sqliteProviderRequirements: ReadonlySet<ProviderRequirement> = new Set([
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

const sqliteProviderDialect = {
  name: "sqlite" as const,
  boolean: (value: boolean) => value ? "1" : "0",
  parameter: (index: number) => `?${index}`,
};

export function emitSqliteExpression(
  application: ApplicationIr,
  relational: RelationalIr,
  expression: ProviderExpression,
): string {
  return emitProviderSqlExpression(expression, { application, relational }, sqliteProviderDialect);
}

export function emitSqliteQuery(
  application: ApplicationIr,
  relational: RelationalIr,
  queryId: string,
): string {
  return emitProviderSqlQuery(queryId, { application, relational }, sqliteProviderDialect);
}

export function createSqliteDatabasePlan(
  application: ApplicationIr,
  relational: RelationalIr,
  persistenceId: string,
  externFunctions?: ReadonlyMap<string, ProviderSqlExternBinding>,
): DatabasePlanManifest {
  return createDatabasePlanManifest(application, relational, {
    persistenceId,
    dialect: sqliteProviderDialect,
    ...(externFunctions ? { externFunctions } : {}),
  });
}

export function emitSqliteDatabaseBootstrap(
  input: DatabasePlanManifest,
  options: { pathEnvironmentVariable?: string } = {},
): string {
  const plan = parseDatabasePlanManifest(input);
  if (plan.dialect !== "sqlite") throw new Error(`Cannot emit a SQLite bootstrap for a ${plan.dialect} plan`);
  const environmentVariable = options.pathEnvironmentVariable ?? "DATABASE_PATH";
  return `// Generated Slopmissle SQLite database bootstrap. Do not edit.
import { DatabaseSync } from "node:sqlite";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = ${JSON.stringify(plan, null, 2)} as DatabasePlanManifest;

export async function createDatabaseBootstrap(options: {
  path?: string;
  onQuery?: (event: { statement: string; durationMs: number; rowCount?: number; error?: string }) => void;
} = {}) {
  const path = options.path ?? process.env[${JSON.stringify(environmentVariable)}];
  if (!path) throw new Error("Missing SQLite database path (${environmentVariable})");
  const database = new DatabaseSync(path);
  const persistence = createSqliteDatabaseAdapter({ client: database, plan: databasePlan, ...(options.onQuery ? { onQuery: options.onQuery } : {}) });
  try {
    await persistence.verifySchema();
  } catch (error) {
    database.close();
    throw error;
  }
  const outbox = databasePlan.outbox
    ? await createSqliteOutboxAdapter({
        client: database,
        maxAttempts: databasePlan.outbox.retries + 1,
        backoff: databasePlan.outbox.backoff,
      })
    : undefined;
  return {
    persistence,
    ...(outbox ? { outbox } : {}),
    health: () => persistence.health(),
    close: async () => { await outbox?.close(); database.close(); },
  };
}
`;
}

export interface SqliteStatement {
  all(...values: unknown[]): Record<string, unknown>[];
  get(...values: unknown[]): Record<string, unknown> | undefined;
  run(...values: unknown[]): { changes?: number | bigint };
}

export interface SqliteDatabaseClient {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

const sqliteMigrationLedgerSql = `create table if not exists slopmissle_app_migrations (
  id text primary key,
  sequence integer not null unique,
  name text not null,
  checksum text not null,
  from_fingerprint text,
  to_fingerprint text not null,
  applied_at text not null
)`;

function sqliteAppliedMigrations(database: SqliteDatabaseClient): AppliedMigration[] {
  database.exec(sqliteMigrationLedgerSql);
  return database.prepare("select id, checksum, from_fingerprint, to_fingerprint, applied_at from slopmissle_app_migrations order by sequence").all().map((row) => ({
    id: String(row.id),
    checksum: String(row.checksum),
    fromFingerprint: row.from_fingerprint === null ? null : String(row.from_fingerprint),
    toFingerprint: String(row.to_fingerprint),
    appliedAt: String(row.applied_at),
  }));
}

function sqliteSchemaFingerprint(database: SqliteDatabaseClient): string | null {
  try {
    const row = database.prepare("select fingerprint from slopmissle_app_schema_metadata where id = 'application'").get();
    return row ? String(row.fingerprint) : null;
  } catch {
    return null;
  }
}

export function sqliteMigrationStatus(database: SqliteDatabaseClient, input: readonly MigrationArtifact[]): MigrationStatusEntry[] {
  const artifacts = input.map(parseMigrationArtifact);
  const applied = sqliteAppliedMigrations(database);
  const statuses = migrationStatus(artifacts, applied);
  const appliedIds = new Set(applied.map((entry) => entry.id));
  const expected = [...artifacts].sort((a, b) => a.sequence - b.sequence).filter((artifact) => appliedIds.has(artifact.id)).at(-1)?.toFingerprint
    ?? artifacts[0]?.fromFingerprint
    ?? null;
  const actual = sqliteSchemaFingerprint(database);
  if (actual !== expected) statuses.push({ id: "schema_fingerprint", state: "drifted", expectedChecksum: String(expected), appliedChecksum: String(actual) });
  return statuses;
}

export function applySqliteMigrations(database: SqliteDatabaseClient, input: readonly MigrationArtifact[]): MigrationStatusEntry[] {
  const artifacts = input.map(parseMigrationArtifact).sort((a, b) => a.sequence - b.sequence);
  validateMigrationChain(artifacts);
  database.exec(sqliteMigrationLedgerSql);
  for (const artifact of artifacts) {
    database.exec("begin immediate");
    try {
      const applied = database.prepare("select checksum from slopmissle_app_migrations where id = ?1").get(artifact.id);
      if (applied) {
        if (String(applied.checksum) !== artifact.checksum) throw new MigrationDriftError(`Applied migration ${artifact.id} has a different checksum`);
        database.exec("commit");
        continue;
      }
      const current = sqliteSchemaFingerprint(database);
      if (current !== artifact.fromFingerprint) {
        throw new MigrationDriftError(`Migration ${artifact.id} expects schema ${String(artifact.fromFingerprint)} but database has ${String(current)}`);
      }
      database.exec(artifact.sql);
      const migrated = sqliteSchemaFingerprint(database);
      if (migrated !== artifact.toFingerprint) {
        throw new MigrationDriftError(`Migration ${artifact.id} did not install expected schema ${artifact.toFingerprint}; received ${String(migrated)}`);
      }
      database.prepare("insert into slopmissle_app_migrations (id, sequence, name, checksum, from_fingerprint, to_fingerprint, applied_at) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)").run(
        artifact.id, artifact.sequence, artifact.name, artifact.checksum, artifact.fromFingerprint, artifact.toFingerprint, new Date().toISOString(),
      );
      database.exec("commit");
    } catch (error) {
      try { database.exec("rollback"); } catch { /* transaction already closed */ }
      throw error;
    }
  }
  const finalFingerprint = sqliteSchemaFingerprint(database);
  if (artifacts.length && finalFingerprint !== artifacts.at(-1)!.toFingerprint) {
    throw new MigrationDriftError(`Migration chain ended at schema ${String(finalFingerprint)}, expected ${artifacts.at(-1)!.toFingerprint}`);
  }
  return sqliteMigrationStatus(database, artifacts);
}

export function adoptSqliteMigrations(database: SqliteDatabaseClient, input: readonly MigrationArtifact[]): MigrationStatusEntry[] {
  const artifacts = input.map(parseMigrationArtifact).sort((a, b) => a.sequence - b.sequence);
  validateMigrationChain(artifacts);
  if (artifacts.length === 0) return [];
  database.exec(sqliteMigrationLedgerSql);
  database.exec("begin immediate");
  try {
    if (sqliteAppliedMigrations(database).length > 0) throw new MigrationDriftError("Cannot adopt migrations after the migration ledger has been populated");
    const current = sqliteSchemaFingerprint(database);
    if (current !== artifacts.at(-1)!.toFingerprint) {
      throw new MigrationDriftError(`Cannot adopt migration chain ending at ${artifacts.at(-1)!.toFingerprint}; database has ${String(current)}`);
    }
    const appliedAt = new Date().toISOString();
    for (const artifact of artifacts) {
      database.prepare("insert into slopmissle_app_migrations (id, sequence, name, checksum, from_fingerprint, to_fingerprint, applied_at) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)").run(
        artifact.id, artifact.sequence, artifact.name, artifact.checksum, artifact.fromFingerprint, artifact.toFingerprint, appliedAt,
      );
    }
    database.exec("commit");
  } catch (error) {
    try { database.exec("rollback"); } catch { /* transaction already closed */ }
    throw error;
  }
  return sqliteMigrationStatus(database, artifacts);
}

export interface DatabasePersistenceAdapter {
  query<TResult>(request: { query: string; descriptor: unknown; parameters: Record<string, unknown>; authorization?: { principal: { id: string; roles: string[]; memberships?: Array<{ role: string; resourceId: string }>; [key: string]: unknown }; permission: string; predicate: unknown } }): Promise<TResult>;
  transaction<TResult>(work: () => Promise<TResult>): Promise<TResult>;
  get<TEntity>(entity: string, key: unknown): Promise<TEntity>;
  create<TEntity>(entity: string, values: Record<string, unknown>): Promise<TEntity>;
  update<TEntity>(entity: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity>;
  delete(entity: string, key: unknown): Promise<void>;
  executeMutation<TResult>(mutation: string, input: Record<string, unknown>, context?: { principal?: Readonly<Record<string, unknown>> | undefined }): Promise<TResult>;
  enqueueOutbox(event: string, payload: unknown, options?: { id?: string; maxAttempts?: number; occurredAt?: Date }): Promise<string>;
  verifySchema(): Promise<void>;
  health(): Promise<{ status: "healthy" | "unhealthy"; error?: string }>;
}

const quoteIdentifier = (value: string) => `"${value.replaceAll('"', '""')}"`;

export function createSqliteDatabaseAdapter(options: {
  client: SqliteDatabaseClient;
  plan: DatabasePlanManifest;
  onQuery?: (event: { statement: string; durationMs: number; rowCount?: number; error?: string }) => void;
}): DatabasePersistenceAdapter {
  const plan = parseDatabasePlanManifest(options.plan);
  if (plan.dialect !== "sqlite") throw new Error(`SQLite adapter cannot execute ${plan.dialect} plans`);
  const transactionDepth = new AsyncLocalStorage<number>();
  const statements = new Map<string, SqliteStatement>();
  const prepare = (sql: string) => {
    const cached = statements.get(sql);
    if (cached) return cached;
    const statement = options.client.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };
  const entity = (name: string) => {
    const found = plan.entities.find((candidate) => candidate.name === name || candidate.sourceEntityId === name);
    if (!found) throw new Error(`Unknown database entity ${name}`);
    return found;
  };
  const decodeEntity = <T>(definition: ReturnType<typeof entity>, row: Record<string, unknown>): T =>
    decodeDatabaseRowValue(row, definition.codec, "sqlite") as T;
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
        return encodeDatabaseValue(value, parameter.codec, "sqlite");
      });
      const authorized = applyDatabaseAuthorization(query, request.authorization, sqliteProviderDialect, values.length);
      const started = performance.now();
      let rows: Record<string, unknown>[];
      try {
        rows = prepare(authorized.sql).all(...values, ...authorized.values.map((value) => typeof value === "boolean" ? (value ? 1 : 0) : value));
        options.onQuery?.({ statement: query.statementName, durationMs: performance.now() - started, rowCount: rows.length });
      } catch (error) {
        options.onQuery?.({ statement: query.statementName, durationMs: performance.now() - started, error: error instanceof Error ? error.message : String(error) });
        throw error;
      }
      return materializeDatabaseQueryResult(query, rows, effectiveParameters, "sqlite") as TResult;
    },
    async transaction<TResult>(work: () => Promise<TResult>) {
      if (transactionDepth.getStore()) return transactionDepth.run(transactionDepth.getStore()! + 1, work);
      options.client.exec("begin immediate");
      try {
        const result = await transactionDepth.run(1, work);
        options.client.exec("commit");
        return result;
      } catch (error) {
        try { options.client.exec("rollback"); } catch { /* preserve the work or commit failure */ }
        throw error;
      }
    },
    async get<TEntity>(name: string, key: unknown): Promise<TEntity> {
      const definition = entity(name);
      const row = prepare(`select * from ${quoteIdentifier(definition.table)} where ${quoteIdentifier("id")} = ?1`).get(key);
      if (!row) throw new Error(`Get ${definition.name} matched no row`);
      return decodeEntity<TEntity>(definition, row);
    },
    async create<TEntity>(name: string, values: Record<string, unknown>): Promise<TEntity> {
      const definition = entity(name);
      const supplied: Record<string, unknown> = { id: values.id ?? randomUUID(), ...values };
      const selected = [{ name: "id", column: "id", codec: { kind: "scalar", type: "string" } as const }, ...definition.fields]
        .filter((field) => supplied[field.name] !== undefined);
      const encoded = selected.map((field) => encodeDatabaseValue(supplied[field.name], field.codec, "sqlite"));
      const sql = `insert into ${quoteIdentifier(definition.table)} (${selected.map((field) => quoteIdentifier(field.column)).join(", ")}) values (${selected.map((_, index) => `?${index + 1}`).join(", ")}) returning *`;
      const row = prepare(sql).get(...encoded);
      if (!row) throw new Error(`Create ${definition.name} returned no row`);
      return decodeEntity<TEntity>(definition, row);
    },
    async update<TEntity>(name: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity> {
      const definition = entity(name);
      const selected = definition.fields.filter((field) => changes[field.name] !== undefined);
      if (selected.length === 0) throw new Error(`Update ${definition.name} has no changes`);
      const values = selected.map((field) => encodeDatabaseValue(changes[field.name], field.codec, "sqlite"));
      values.push(key);
      const sql = `update ${quoteIdentifier(definition.table)} set ${selected.map((field, index) => `${quoteIdentifier(field.column)} = ?${index + 1}`).join(", ")} where ${quoteIdentifier("id")} = ?${values.length} returning *`;
      const row = prepare(sql).get(...values);
      if (!row) throw new Error(`Update ${definition.name} matched no row`);
      return decodeEntity<TEntity>(definition, row);
    },
    async delete(name: string, key: unknown): Promise<void> {
      const definition = entity(name);
      const result = prepare(`delete from ${quoteIdentifier(definition.table)} where ${quoteIdentifier("id")} = ?1`).run(key);
      if (result.changes === 0 || result.changes === 0n) throw new Error(`Delete ${definition.name} matched no row`);
    },
    async executeMutation<TResult>(name: string, input: Record<string, unknown>, context: { principal?: Readonly<Record<string, unknown>> | undefined } = {}): Promise<TResult> {
      const mutation = plan.mutations.find((candidate) => candidate.name === name || candidate.sourceMutationId === name);
      if (!mutation) throw new Error(`Unknown database mutation ${name}`);
      return adapter.transaction(async () => executeDatabaseMutationPlan(mutation, input, "sqlite", {
        async all(sql, values) {
          return prepare(sql).all(...values.map((value) =>
            typeof value === "boolean" ? (value ? 1 : 0) : value && typeof value === "object" ? JSON.stringify(value) : value,
          ));
        },
        executeQuery(queryId, parameters) { return adapter.query({ query: queryId, descriptor: null, parameters }); },
        resolveQuery(queryId) { return plan.queries.find((candidate) => candidate.name === queryId || candidate.sourceQueryId === queryId); },
        generateId: randomUUID,
        enqueueOutbox(event, payload, outboxOptions) { return adapter.enqueueOutbox(event, payload, outboxOptions); },
      }, context)) as Promise<TResult>;
    },
    async enqueueOutbox(event, payload, enqueueOptions = {}) {
      const id = enqueueOptions.id ?? randomUUID();
      const maxAttempts = enqueueOptions.maxAttempts ?? 8;
      if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) throw new Error("Outbox maxAttempts must be positive");
      const occurredAt = enqueueOptions.occurredAt ?? new Date();
      prepare(`insert or ignore into slopmissle_outbox_events
        (id, event_name, payload, max_attempts, next_attempt_at, occurred_at)
        values (?1, ?2, ?3, ?4, ?5, ?5)`).run(id, event, JSON.stringify(payload), maxAttempts, occurredAt.toISOString());
      return id;
    },
    async verifySchema() {
      const row = prepare("select fingerprint from slopmissle_app_schema_metadata where id = 'application'").get();
      if (row?.fingerprint !== plan.schemaFingerprint) throw new Error(`Database schema fingerprint mismatch: expected ${plan.schemaFingerprint}, received ${String(row?.fingerprint ?? "missing")}`);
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
    case "literal": return expression.value === null ? "null" : typeof expression.value === "string" ? `'${expression.value.replaceAll("'", "''")}'` : typeof expression.value === "boolean" ? (expression.value ? "1" : "0") : String(expression.value);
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

export const sqliteCapabilities = {
  nativeUuid: false,
  nativeBoolean: false,
  transactionalDdl: true,
  renameColumn: true,
  alterColumnType: false,
} as const;

function sqliteType(column: RelationalColumn): string {
  switch (column.type) {
    case "uuid":
    case "text":
    case "json":
      return "text";
    case "integer":
    case "boolean":
      return "integer";
    case "decimal":
      return "real";
    case "date":
    case "timestamp":
      return "text";
  }
}

function columnSql(column: RelationalColumn): string {
  const booleanCheck =
    column.type === "boolean" ? ` check (${column.name} in (0, 1))` : "";
  const jsonCheck =
    column.type === "json" ? ` check (json_valid(${column.name}))` : "";
  const nullableTemporalPrefix = column.nullable ? `${column.name} is null or ` : "";
  const temporalCheck = column.type === "date"
    ? ` check (${nullableTemporalPrefix}${column.name} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(${column.name}) = ${column.name})`
    : column.type === "timestamp"
      ? ` check (${nullableTemporalPrefix}${column.name} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (${column.name} glob '*Z' or ${column.name} glob '*+[0-9][0-9]:[0-9][0-9]' or ${column.name} glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(${column.name}) is not null)`
      : "";
  const systemDefault = column.systemManaged
    ? " default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"
    : "";
  return `${column.name} ${sqliteType(column)}${column.nullable ? "" : " not null"}${systemDefault}${booleanCheck}${jsonCheck}${temporalCheck}`;
}

function createTableSql(table: RelationalTable): string {
  const primaryKeys = new Set(table.primaryKey);
  const columnNames = new Map(
    table.columns.map((column) => [column.id, column.name]),
  );
  const columns = table.columns.filter((column) => !column.systemManaged).map((column) => {
    if (primaryKeys.has(column.id)) {
      return `  ${column.name} ${sqliteType(column)} primary key`;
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
    ? `create trigger ${table.name}_set_updated_at after update on ${table.name}\nfor each row when new.updated_at = old.updated_at\nbegin\n  update ${table.name} set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;`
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

export function emitSqlite(ir: RelationalIr): string {
  const statements = ir.databases.flatMap((database) =>
    dependencyOrder(database.tables).map(createTableSql),
  );
  return [
    "-- Generated from the relational target IR for SQLite. Do not edit.",
    "pragma foreign_keys = on;",
    "create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);",
    `insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '${relationalSchemaFingerprint(ir)}') on conflict (id) do update set fingerprint = excluded.fingerprint;`,
    ...statements,
    "",
  ].join("\n\n");
}

export function emitSqliteMigration(plan: MigrationPlan): string {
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
        return `alter table ${operation.tableName}\nadd column ${columnSql(operation.column)};${operation.column.systemManaged === "updatedAt" ? `\n\ncreate trigger ${operation.tableName}_set_updated_at after update on ${operation.tableName}\nfor each row when new.updated_at = old.updated_at\nbegin\n  update ${operation.tableName} set updated_at = current_timestamp where rowid = new.rowid;\nend;` : ""}`;
      case "renameColumn":
        return `alter table ${operation.tableName}\nrename column ${operation.from} to ${operation.to};`;
    }
  });
  const statements = [...createTables, ...changes];
  const fingerprint = plan.diagnostics.length === 0
    ? `insert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '${plan.targetSchemaFingerprint}') on conflict (id) do update set fingerprint = excluded.fingerprint;`
    : "";
  return [
    "-- Generated from a relational IR migration plan for SQLite. Review before applying.",
    "pragma foreign_keys = on;",
    "create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);",
    ...statements,
    fingerprint,
    "",
  ].join("\n\n");
}

export interface SqliteNodeApplicationTargetOptions {
  databasePlan: unknown;
  schemaSql: string;
  outboxSql?: string | undefined;
}

/** SQLite's contribution to complete-application generation. */
export function sqliteNodeApplicationTarget(
  options: SqliteNodeApplicationTargetOptions,
): ApplicationTargetContributor {
  return {
    id: "sqlite",
    role: "persistence",
    provides: ["persistence:relational", "persistence:sqlite", "persistence:runtime", "events:runtime"],
    emit: (context) => ({
      dependencies: {
        "@slopmissle/outbox-sqlite": "workspace:*",
        "@slopmissle/relational": "workspace:*",
        "@slopmissle/runtime": "workspace:*",
        "@slopmissle/sqlite": "workspace:*",
      },
      files: [{
        path: "src/persistence.generated.ts",
        contents: `// Generated SQLite target. Do not edit.
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";
${context.application.authentication ? 'import { createGeneratedAuthentication } from "./authentication.generated.js";' : ''}
const databasePlan = ${JSON.stringify(options.databasePlan, null, 2)} as DatabasePlanManifest;
const schemaSql = ${JSON.stringify(options.schemaSql)};
const outboxSql = ${JSON.stringify(options.outboxSql ?? "")};
export async function createGeneratedPersistence(directory: string) {
  const location = resolve(process.env.DATABASE_PATH ?? resolve(directory, ".data/application.sqlite"));
  mkdirSync(dirname(location), { recursive: true });
  const fresh = !existsSync(location);
  const database = new DatabaseSync(location);
  if (fresh) database.exec(schemaSql); else database.exec("pragma foreign_keys = on");
  if (outboxSql) database.exec(outboxSql);
  const persistence = createSqliteDatabaseAdapter({ client: database, plan: databasePlan });
  await persistence.verifySchema();
  const events = databasePlan.outbox
    ? await createSqliteOutboxAdapter({ client: database, initializeSchema: false, pollIntervalMs: 50, maxAttempts: databasePlan.outbox.retries + 1, backoff: databasePlan.outbox.backoff })
    : undefined;
  ${context.application.authentication ? 'const authentication = await createGeneratedAuthentication(location);' : ''}
  return {
    persistence,
    location,
    ...(events ? { events } : {}),
    ${context.application.authentication ? 'authentication,' : ''}
    close: async () => { ${context.application.authentication ? 'authentication.close(); ' : ''}if (events) await events.close(); database.close(); },
  };
}
`,
      }, ...(context.application.authentication ? [{
        path: "src/authentication.generated.ts",
        contents: `// Generated SQLite authentication adapter. Do not edit.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { createAuthenticationRuntime, AuthenticationRuntimeError, type AuthenticationPrincipal, type AuthenticationRuntimeAdapters, type AuthenticationSessionRecord } from "@slopmissle/runtime";
import { manifest } from "./generated.js";

const scrypt = promisify(scryptCallback);
const authentication = manifest.authentication!;
const initialRoles = (process.env.SLOPMISSLE_REGISTRATION_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const json = <T>(value: string): T => JSON.parse(value) as T;

export async function createGeneratedAuthentication(location: string) {
  const database = new DatabaseSync(location);
  database.exec(\`
    pragma foreign_keys = on;
    create table if not exists slopmissle_auth_users (
      id text primary key,
      provider_id text not null,
      identifier text not null,
      password_hash text not null,
      identifier_verified integer not null default 1,
      claims_json text not null default '{}',
      roles_json text not null,
      disabled integer not null default 0 check (disabled in (0, 1)),
      created_at text not null default current_timestamp,
      unique(provider_id, identifier)
    );
    create table if not exists slopmissle_auth_sessions (
      token_hash text primary key,
      id text not null unique,
      user_id text not null references slopmissle_auth_users(id) on delete cascade,
      principal_json text not null,
      issued_at integer not null,
      idle_expires_at integer not null,
      absolute_expires_at integer not null
    );
    create table if not exists slopmissle_auth_tokens (
      token_hash text primary key,
      purpose text not null,
      provider_id text not null,
      user_id text not null references slopmissle_auth_users(id) on delete cascade,
      expires_at integer not null
    );
  \`);
  const authenticationUserColumns = database.prepare("pragma table_info(slopmissle_auth_users)").all() as Array<{ name: string }>;
  if (!authenticationUserColumns.some((column) => column.name === "disabled")) {
    database.exec("alter table slopmissle_auth_users add column disabled integer not null default 0 check (disabled in (0, 1))");
  }
  if (!authenticationUserColumns.some((column) => column.name === "claims_json")) {
    database.exec("alter table slopmissle_auth_users add column claims_json text not null default '{}'");
  }
  for (const row of database.prepare("select id, provider_id, identifier, claims_json from slopmissle_auth_users").all() as Array<Record<string, unknown>>) {
    const claims = json<Record<string, unknown>>(String(row.claims_json));
    if (Object.keys(claims).length > 0) continue;
    const provider = authentication.providers.find((candidate) => candidate.id === String(row.provider_id));
    if (provider?.kind !== "password") continue;
    database.prepare("update slopmissle_auth_users set claims_json = ? where id = ?")
      .run(JSON.stringify({ [provider.identifierClaim]: String(row.identifier) }), String(row.id));
  }

  const passwordHash = async (password: string): Promise<string> => {
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, 64) as Buffer;
    return \`scrypt:\${salt.toString("base64url")}:\${derived.toString("base64url")}\`;
  };
  const verifyPassword = async (password: string, encoded: string): Promise<boolean> => {
    const [, saltText, hashText] = encoded.split(":");
    if (!saltText || !hashText) return false;
    const expected = Buffer.from(hashText, "base64url");
    const actual = await scrypt(password, Buffer.from(saltText, "base64url"), expected.length) as Buffer;
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  };
  const dummyHash = await passwordHash(randomBytes(24).toString("base64url"));
  const principalForUser = (userId: string): AuthenticationPrincipal | undefined => {
    const row = database.prepare("select id, claims_json, roles_json, disabled from slopmissle_auth_users where id = ?").get(userId) as Record<string, unknown> | undefined;
    if (!row || Boolean(row.disabled)) return undefined;
    return {
      id: String(row.id),
      roles: json<string[]>(String(row.roles_json)),
      claims: json<Record<string, unknown>>(String(row.claims_json)),
    };
  };
  const adapters: AuthenticationRuntimeAdapters = {
    identities: {
      async findPasswordIdentity(providerId, identifier) {
        const row = database.prepare("select * from slopmissle_auth_users where provider_id = ? and identifier = ?").get(providerId, identifier) as Record<string, unknown> | undefined;
        return row ? { userId: String(row.id), identifier: String(row.identifier), identifierVerified: Boolean(row.identifier_verified), passwordHash: String(row.password_hash), disabled: Boolean(row.disabled) } : undefined;
      },
      async createPasswordIdentity(input) {
        const id = randomUUID();
        try {
          database.prepare("insert into slopmissle_auth_users (id, provider_id, identifier, password_hash, identifier_verified, claims_json, roles_json) values (?, ?, ?, ?, 1, ?, ?)")
            .run(id, input.providerId, input.identifier, input.passwordHash, JSON.stringify({ [input.identifierClaim]: input.identifier }), JSON.stringify(initialRoles));
        } catch {
          throw new AuthenticationRuntimeError("invalid_request", "An account already exists for this identifier", 409);
        }
        return { userId: id, identifier: input.identifier, identifierVerified: true, passwordHash: input.passwordHash };
      },
      async setIdentifierVerified(userId) { database.prepare("update slopmissle_auth_users set identifier_verified = 1 where id = ?").run(userId); },
      async updatePassword(userId, _providerId, hash) { database.prepare("update slopmissle_auth_users set password_hash = ? where id = ?").run(hash, userId); },
      async findExternalIdentity() { return undefined; },
      async createExternalIdentity() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured by the SQLite adapter", 400); },
      async principalForUser(userId) { return principalForUser(userId); },
    },
    passwords: { dummyHash, hash: passwordHash, verify: verifyPassword },
    sessions: {
      async create(input) {
        const id = randomUUID();
        const token = randomBytes(32).toString("base64url");
        database.prepare("insert into slopmissle_auth_sessions (token_hash, id, user_id, principal_json, issued_at, idle_expires_at, absolute_expires_at) values (?, ?, ?, ?, ?, ?, ?)")
          .run(digest(token), id, input.principal.id, JSON.stringify(input.principal), input.issuedAt, input.idleExpiresAt, input.absoluteExpiresAt);
        return { token, session: { id, ...input } };
      },
      async resolve(token) {
        const row = database.prepare("select * from slopmissle_auth_sessions where token_hash = ?").get(digest(token)) as Record<string, unknown> | undefined;
        if (!row) return undefined;
        return { id: String(row.id), principal: principalForUser(String(row.user_id)) ?? json<AuthenticationPrincipal>(String(row.principal_json)), issuedAt: Number(row.issued_at), idleExpiresAt: Number(row.idle_expires_at), absoluteExpiresAt: Number(row.absolute_expires_at) };
      },
      async touch(id, idleExpiresAt) { database.prepare("update slopmissle_auth_sessions set idle_expires_at = ? where id = ?").run(idleExpiresAt, id); },
      async revoke(token) { database.prepare("delete from slopmissle_auth_sessions where token_hash = ?").run(digest(token)); },
      async revokeUser(userId) { database.prepare("delete from slopmissle_auth_sessions where user_id = ?").run(userId); },
    },
    tokens: {
      async issue(input) { const token = randomBytes(32).toString("base64url"); database.prepare("insert into slopmissle_auth_tokens values (?, ?, ?, ?, ?)").run(digest(token), input.purpose, input.providerId, input.userId, Date.now() + 3600000); return token; },
      async consume(input) { const row = database.prepare("select * from slopmissle_auth_tokens where token_hash = ? and purpose = ? and provider_id = ? and expires_at > ?").get(digest(input.token), input.purpose, input.providerId, Date.now()) as Record<string, unknown> | undefined; if (!row) return undefined; database.prepare("delete from slopmissle_auth_tokens where token_hash = ?").run(digest(input.token)); return { userId: String(row.user_id) }; },
    },
    notifications: { async sendIdentifierVerification() {}, async sendPasswordReset() {} },
    oidc: { async begin() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured", 400); }, async complete() { throw new AuthenticationRuntimeError("provider_not_supported", "OIDC is not configured", 400); } },
  };
  const authRuntime = createAuthenticationRuntime(JSON.parse(JSON.stringify(authentication)), adapters);

  const bootstrapIdentifier = process.env.SLOPMISSLE_BOOTSTRAP_IDENTITY?.trim();
  const bootstrapPassword = process.env.SLOPMISSLE_BOOTSTRAP_PASSWORD;
  const bootstrapRoles = (process.env.SLOPMISSLE_BOOTSTRAP_ROLES ?? "").split(",").map((role: string) => role.trim()).filter(Boolean);
  if (bootstrapIdentifier && bootstrapPassword) {
    const provider = authentication.providers.find((value) => value.kind === "password")!;
    const existing = database.prepare("select id from slopmissle_auth_users where provider_id = ? and identifier = ?").get(provider.id, bootstrapIdentifier);
    if (!existing) database.prepare("insert into slopmissle_auth_users (id, provider_id, identifier, password_hash, identifier_verified, claims_json, roles_json) values (?, ?, ?, ?, 1, ?, ?)")
      .run(randomUUID(), provider.id, bootstrapIdentifier, await passwordHash(bootstrapPassword), JSON.stringify({ [provider.identifierClaim]: bootstrapIdentifier }), JSON.stringify(bootstrapRoles));
  }

  return {
    runtime: authRuntime,
    close() { database.close(); },
  };
}
`,
      }] : [])],
    }),
  };
}
