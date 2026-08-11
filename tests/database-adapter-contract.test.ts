import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createMigrationArtifact } from "@slopmissle/migration";
import { lowerToRelational, planRelationalMigration, relationalSchemaFingerprint, type RelationalIr } from "@slopmissle/relational";
import { adoptPostgresMigrations, applyPostgresMigrations, createPostgresDatabaseAdapter, createPostgresDatabasePlan, emitPostgres, emitPostgresDatabaseBootstrap, emitPostgresExpression, emitPostgresMigration, emitPostgresQuery, postgresMigrationStatus, postgresNodeApplicationTarget, type PostgresQueryClient } from "@slopmissle/postgres";
import { adoptSqliteMigrations, applySqliteMigrations, createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite, emitSqliteDatabaseBootstrap, emitSqliteExpression, emitSqliteMigration, emitSqliteQuery, sqliteMigrationStatus, sqliteNodeApplicationTarget } from "@slopmissle/sqlite";

const source = `app AdapterContract
entity Record { value: string required }
persistence Store { stores Record consistency transactional }
query Records(value: string): many<object { value: string }> {
  from Record as record
  where record.value == value
  select { value: record.value }
}`;

const plans = () => {
  const application = compile(source);
  const relational = lowerToRelational(application);
  return {
    postgres: createPostgresDatabasePlan(application, relational, "persistence.store"),
    sqlite: createSqliteDatabasePlan(application, relational, "persistence.store"),
  };
};

const empty = (relational: RelationalIr): RelationalIr => ({
  schemaVersion: 1,
  databases: relational.databases.map((database) => ({ ...database, tables: [] })),
});

const withReadMutation = <T extends ReturnType<typeof createSqliteDatabasePlan>>(plan: T): T => ({
  ...plan,
  mutations: [...plan.mutations, {
    id: "database-mutation:read-records",
    sourceMutationId: "mutation.read-records",
    name: "ReadRecords",
    transactional: true,
    inputs: [{ name: "value", index: 1, codec: { kind: "scalar", type: "string" } }],
    dependencies: [],
    steps: [{
      kind: "query",
      location: "read records",
      queryId: "query.records",
      arguments: [{ parameter: "value", source: "input", name: "value", path: [] }],
    }],
  }],
}) as T;

describe("database adapter transaction contracts", () => {
  it("preserves SQLite work and commit errors when rollback also fails", async () => {
    const database = new DatabaseSync(":memory:");
    const adapter = createSqliteDatabaseAdapter({ client: database, plan: plans().sqlite });
    const workFailure = new Error("work failed");
    const exec = vi.spyOn(database, "exec");
    exec.mockImplementationOnce(() => undefined).mockImplementationOnce(() => { throw new Error("rollback failed"); });
    await expect(adapter.transaction(async () => { throw workFailure; })).rejects.toBe(workFailure);
    expect(exec.mock.calls.map(([sql]) => sql)).toEqual(["begin immediate", "rollback"]);

    exec.mockReset();
    const commitFailure = new Error("commit failed");
    exec.mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => { throw commitFailure; })
      .mockImplementationOnce(() => { throw new Error("rollback failed"); });
    await expect(adapter.transaction(async () => "value")).rejects.toBe(commitFailure);
    expect(exec.mock.calls.map(([sql]) => sql)).toEqual(["begin immediate", "commit", "rollback"]);
    database.close();
  });

  it("releases PostgreSQL clients exactly once without masking transaction failures", async () => {
    const original = new Error("work failed");
    const releaseFailure = new Error("release failed");
    const query = vi.fn(async (sql: string) => {
      if (sql === "rollback") throw new Error("rollback failed");
      return { rows: [] };
    });
    const release = vi.fn(() => { throw releaseFailure; });
    const acquired: PostgresQueryClient & { release(): void } = { query, release };
    const adapter = createPostgresDatabaseAdapter({
      client: { query, connect: async () => acquired },
      plan: plans().postgres,
    });
    await expect(adapter.transaction(async () => { throw original; })).rejects.toBe(original);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["begin", "rollback"]);
    expect(release).toHaveBeenCalledOnce();

    query.mockReset();
    release.mockClear();
    query.mockResolvedValue({ rows: [] });
    await expect(adapter.transaction(async () => "ok")).rejects.toBe(releaseFailure);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["begin", "commit"]);
    expect(release).toHaveBeenCalledOnce();
  });

  it("releases PostgreSQL clients after BEGIN failure without issuing rollback", async () => {
    const beginFailure = new Error("begin failed");
    const query = vi.fn(async () => { throw beginFailure; });
    const release = vi.fn();
    const adapter = createPostgresDatabaseAdapter({
      client: { query, connect: async () => ({ query, release }) },
      plan: plans().postgres,
    });
    await expect(adapter.transaction(async () => "unreachable")).rejects.toBe(beginFailure);
    expect(query).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
  });

  it("preserves PostgreSQL migration failures while exhausting rollback, unlock, and release", async () => {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const plan = planRelationalMigration(empty(relational), relational);
    const artifact = createMigrationArtifact({ sequence: 1, name: "Cleanup precedence", dialect: "postgres", fromFingerprint: null, plan, sql: emitPostgresMigration(plan) });
    const migrationFailure = new Error("migration failed");
    const release = vi.fn(() => { throw new Error("release failed"); });
    const query = vi.fn(async (sql: string) => {
      if (sql === artifact.sql) throw migrationFailure;
      if (sql === "rollback") throw new Error("rollback failed");
      if (sql.includes("pg_advisory_unlock")) throw new Error("unlock failed");
      if (sql.includes("select checksum")) return { rows: [] };
      if (sql.includes("to_regclass")) return { rows: [{ exists: false }] };
      return { rows: [] };
    });
    const pool = { query: query as PostgresQueryClient["query"], connect: async () => ({ query: query as PostgresQueryClient["query"], release }) };
    await expect(applyPostgresMigrations(pool, [artifact])).rejects.toBe(migrationFailure);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(expect.arrayContaining(["rollback", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))"]));
    expect(release).toHaveBeenCalledOnce();

    query.mockClear();
    release.mockClear();
    await expect(adoptPostgresMigrations(pool, [artifact])).rejects.toThrow(/database has null/);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(expect.arrayContaining(["rollback", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))"]));
    expect(release).toHaveBeenCalledOnce();
  });

  it("defines unlock-only and release-only PostgreSQL migration cleanup precedence", async () => {
    const unlockFailure = new Error("unlock failed");
    const unlockRelease = vi.fn(() => { throw new Error("release failed"); });
    const unlockQuery = vi.fn(async (sql: string) => {
      if (sql.includes("pg_advisory_unlock")) throw unlockFailure;
      if (sql.includes("to_regclass")) return { rows: [{ exists: false }] };
      return { rows: [] };
    });
    await expect(applyPostgresMigrations({
      query: unlockQuery as PostgresQueryClient["query"],
      connect: async () => ({ query: unlockQuery as PostgresQueryClient["query"], release: unlockRelease }),
    }, [])).rejects.toBe(unlockFailure);
    expect(unlockRelease).toHaveBeenCalledOnce();

    const releaseFailure = new Error("release only failed");
    const release = vi.fn(() => { throw releaseFailure; });
    const query = vi.fn(async (sql: string) => sql.includes("to_regclass") ? { rows: [{ exists: false }] } : { rows: [] });
    await expect(applyPostgresMigrations({
      query: query as PostgresQueryClient["query"],
      connect: async () => ({ query: query as PostgresQueryClient["query"], release }),
    }, [])).rejects.toBe(releaseFailure);
    expect(release).toHaveBeenCalledOnce();
  });

  it("enforces dialect, query telemetry, missing inputs, nesting, and malformed rows", async () => {
    const { postgres, sqlite } = plans();
    const sqliteDatabase = new DatabaseSync(":memory:");
    expect(() => createSqliteDatabaseAdapter({ client: sqliteDatabase, plan: postgres as never })).toThrow(/cannot execute postgres/i);
    expect(() => createPostgresDatabaseAdapter({ client: { query: vi.fn() }, plan: sqlite as never })).toThrow(/cannot execute sqlite/i);
    const sqliteEvents: Array<Record<string, unknown>> = [];
    const sqliteAdapter = createSqliteDatabaseAdapter({ client: sqliteDatabase, plan: sqlite, onQuery: (event) => sqliteEvents.push(event) });
    await expect(sqliteAdapter.query({ query: "Records", descriptor: null, parameters: {} })).rejects.toThrow(/Missing query parameter value/);
    await expect(sqliteAdapter.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).rejects.toThrow(/no such table/);
    expect(sqliteEvents).toEqual([expect.objectContaining({ statement: expect.any(String), error: expect.stringContaining("no such table") })]);
    sqliteDatabase.close();

    const events: Array<Record<string, unknown>> = [];
    const query = vi.fn(async (sql: string) => {
      if (sql === "begin" || sql === "commit") return { rows: [] };
      if (sql.includes("select *")) return { rows: [{ id: randomUUID(), value: null }] };
      throw "query failed";
    });
    const adapter = createPostgresDatabaseAdapter({ client: { query: query as PostgresQueryClient["query"] }, plan: postgres, onQuery: (event) => events.push(event) });
    await expect(adapter.query({ query: "Records", descriptor: null, parameters: {} })).rejects.toThrow(/Missing query parameter value/);
    await expect(adapter.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).rejects.toBe("query failed");
    expect(events).toEqual([expect.objectContaining({ error: "query failed" })]);
    await expect(adapter.get("Record", randomUUID())).rejects.toThrow();
    await expect(adapter.create("Record", { value: "x" })).rejects.toBe("query failed");
    await expect(adapter.executeMutation("Unknown", {})).rejects.toThrow(/Unknown database mutation/);
    await expect(adapter.enqueueOutbox!("Event", {}, { maxAttempts: 0 })).rejects.toThrow(/positive/);
    await expect(adapter.enqueueOutbox!("Event", {}, { maxAttempts: Number.MAX_SAFE_INTEGER + 1 })).rejects.toThrow(/positive/);
    await adapter.transaction(async () => adapter.transaction(async () => "nested"));
    expect(query.mock.calls.filter(([sql]) => sql === "begin")).toHaveLength(1);
    expect(query.mock.calls.filter(([sql]) => sql === "commit")).toHaveLength(1);

    const successEvents: Array<Record<string, unknown>> = [];
    const successful = createPostgresDatabaseAdapter({
      client: { query: (async () => ({ rows: [{ value: "x" }] })) as PostgresQueryClient["query"] },
      plan: postgres,
      onQuery: (event) => successEvents.push(event),
    });
    expect(await successful.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).toEqual([{ value: "x" }]);
    expect(successEvents).toEqual([expect.objectContaining({ rowCount: 1 })]);
    await expect(successful.enqueueOutbox!("Event", {})).resolves.toEqual(expect.any(String));
    const noRow = createPostgresDatabaseAdapter({
      client: { query: (async () => ({ rows: [] })) as PostgresQueryClient["query"] }, plan: postgres,
    });
    await expect(noRow.create("Record", { value: "x" })).rejects.toThrow(/returned no row/);
    const errorEvents: Array<Record<string, unknown>> = [];
    const failedWithError = createPostgresDatabaseAdapter({
      client: { query: (async () => { throw new Error("query error"); }) as PostgresQueryClient["query"] },
      plan: postgres,
      onQuery: (event) => errorEvents.push(event),
    });
    await expect(failedWithError.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).rejects.toThrow("query error");
    expect(errorEvents[0]).toMatchObject({ error: "query error" });
    const unhealthy = createPostgresDatabaseAdapter({
      client: { query: (async () => { throw "health failed"; }) as PostgresQueryClient["query"] }, plan: postgres,
    });
    expect(await unhealthy.health()).toEqual({ status: "unhealthy", error: "health failed" });

    const emptyStatement = { all: () => [], get: () => undefined, run: () => ({ changes: 0 }) };
    const emptySqlite = createSqliteDatabaseAdapter({
      client: { exec: () => undefined, prepare: () => emptyStatement }, plan: sqlite,
    });
    await expect(emptySqlite.create("Record", { value: "x" })).rejects.toThrow(/returned no row/);
    await expect(emptySqlite.get("Unknown", "x")).rejects.toThrow(/Unknown database entity/);
    await expect(emptySqlite.query({ query: "Unknown", descriptor: null, parameters: {} })).rejects.toThrow(/Unknown database query/);
    await expect(emptySqlite.enqueueOutbox("Event", {})).resolves.toEqual(expect.any(String));
    expect(await emptySqlite.health()).toMatchObject({ status: "unhealthy", error: expect.stringContaining("missing") });
    const sqliteStringFailures: Array<Record<string, unknown>> = [];
    const stringFailureSqlite = createSqliteDatabaseAdapter({
      client: { exec: () => undefined, prepare: () => ({ ...emptyStatement, all: () => { throw "sqlite failed"; }, get: () => { throw "sqlite health failed"; } }) },
      plan: sqlite,
      onQuery: (event) => sqliteStringFailures.push(event),
    });
    await expect(stringFailureSqlite.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).rejects.toBe("sqlite failed");
    expect(sqliteStringFailures[0]).toMatchObject({ error: "sqlite failed" });
    expect(await stringFailureSqlite.health()).toEqual({ status: "unhealthy", error: "sqlite health failed" });
  });

  it("covers bootstrap and target contributor dialect/authentication boundaries", () => {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const { postgres, sqlite } = plans();
    expect(emitPostgresDatabaseBootstrap(postgres, { connectionStringEnvironmentVariable: "PG_TEST_URL" })).toContain("PG_TEST_URL");
    expect(emitSqliteDatabaseBootstrap(sqlite, { pathEnvironmentVariable: "SQLITE_TEST_PATH" })).toContain("SQLITE_TEST_PATH");
    expect(() => emitPostgresDatabaseBootstrap(sqlite as never)).toThrow(/SQLite plan/i);
    expect(() => emitSqliteDatabaseBootstrap(postgres as never)).toThrow(/postgres plan/i);
    expect(emitPostgres(relational)).toContain("slopmissle_app_schema_metadata");
    expect(emitSqlite(relational)).toContain("pragma foreign_keys = on");
    expect(emitPostgresQuery(application, relational, "query.records")).toContain("$1");
    expect(emitSqliteQuery(application, relational, "query.records")).toContain("?1");
    const literal = { kind: "literal", value: true, valueType: null } as const;
    expect(emitPostgresExpression(application, relational, literal)).toBe("true");
    expect(emitSqliteExpression(application, relational, literal)).toBe("1");
    const before = lowerToRelational(compile(`app RenameContract
entity Record identity "entity.record" { value: string required identity "field.record.value" }
persistence Store { stores Record consistency transactional }`));
    const after = lowerToRelational(compile(`app RenameContract
entity Record identity "entity.record" {
  displayValue: string required identity "field.record.value"
  note: string identity "field.record.note"
}
persistence Store { stores Record consistency transactional }`));
    const additive = planRelationalMigration(before, after);
    expect(emitPostgresMigration(additive)).toContain("rename column value to display_value");
    expect(emitSqliteMigration(additive)).toContain("add column note text");
    const checked = structuredClone(relational);
    const table = checked.databases[0]!.tables[0]!;
    const expressions = [
      { kind: "literal", value: null },
      { kind: "literal", value: "O'Brien" },
      { kind: "literal", value: false },
      { kind: "path", root: "recordValue", segments: [], target: { kind: "parameter", name: "recordValue", ownerId: "function.check" } },
      { kind: "binary", operator: "contains", left: { kind: "path", root: "record", segments: ["value"], target: { kind: "parameter", name: "record", ownerId: "function.check" } }, right: { kind: "literal", value: "x" } },
      { kind: "unary", operator: "not", operand: { kind: "literal", value: false } },
      { kind: "unary", operator: "-", operand: { kind: "literal", value: 1 } },
      ...(["average", "minimum", "maximum", "count"] as const).map((function_) => ({ kind: "aggregate", function: function_, operand: { kind: "literal", value: 1 } })),
    ];
    table.checks = expressions.map((expression, index) => ({
      id: `check:record:${index}`, sourceNodeId: `invariant.record.${index}`, name: `record_check_${index}`, expression,
    })) as never;
    expect(emitPostgres(checked)).toContain("avg(1)");
    expect(emitSqlite(checked)).toContain("(not 0)");
    table.columns.push(
      { id: "column:record:json", sourceNodeId: "field.record.json", name: "json_value", type: "json", nullable: true },
    );
    table.indexes.push({ id: "index:record:value", name: "record_value_unique", columns: [table.columns[1]!.id], unique: true });
    expect(emitPostgres(checked)).toContain("create unique index");
    expect(emitSqlite(checked)).toContain("json_valid(json_value)");
    expect(emitPostgres(empty(relational))).not.toContain("slopmissle_app_set_updated_at");
    expect(emitSqlite(empty(relational))).toContain("slopmissle_app_schema_metadata");
    const reviewed = { ...additive, diagnostics: [{ code: "MANUAL", message: "review", targetId: "field.record.value" }] };
    expect(emitPostgresMigration(reviewed)).not.toContain(`'${reviewed.targetSchemaFingerprint}'`);
    expect(emitSqliteMigration(reviewed)).not.toContain(`'${reviewed.targetSchemaFingerprint}'`);
    const unsupported = structuredClone(checked);
    unsupported.databases[0]!.tables[0]!.checks[0]!.expression = { kind: "conditional" } as never;
    expect(() => emitPostgres(unsupported)).toThrow(/not supported/);
    expect(() => emitSqlite(unsupported)).toThrow(/not supported/);
    for (const operator of ["has", "append"] as const) {
      const unsupportedBinary = structuredClone(checked);
      unsupportedBinary.databases[0]!.tables[0]!.checks[0]!.expression = {
        kind: "binary", operator, left: { kind: "literal", value: 1 }, right: { kind: "literal", value: 2 },
      };
      expect(() => emitPostgres(unsupportedBinary)).toThrow(/not supported/);
      expect(() => emitSqlite(unsupportedBinary)).toThrow(/not supported/);
    }

    const postgresOutput = postgresNodeApplicationTarget({ databasePlan: postgres, schemaSql: "select 1", outboxSql: "select 2" })
      .emit({ application } as never);
    const sqliteOutput = sqliteNodeApplicationTarget({ databasePlan: sqlite, schemaSql: "select 1", outboxSql: "select 2" })
      .emit({ application } as never);
    expect(postgresOutput.files).toHaveLength(1);
    expect(postgresOutput.files?.[0]!.contents).toContain("SLOPMISSLE_AUTO_MIGRATE");
    expect(sqliteOutput.files).toHaveLength(1);
    expect(sqliteOutput.files?.[0]!.contents).toContain("pragma foreign_keys = on");

    const authenticated = compile(`${source}
identity User { claim email: string claim roles: string many }
authentication Members {
  principal User
  provider password Password {
    identifier email
    input email
    verifyIdentifier
    passwordReset
    minimumLength 8
    maximumLength 128
  }
  session Browser {
    transport cookie
    cookieName "adapter_session"
    sameSite lax
    idleTimeoutSeconds 300
    absoluteTimeoutSeconds 3600
    rotateOn login
  }
}`);
    expect(postgresNodeApplicationTarget({ databasePlan: postgres, schemaSql: "" }).emit({ application: authenticated } as never).files)
      .toEqual(expect.arrayContaining([expect.objectContaining({ path: "src/authentication.generated.ts" })]));
    expect(sqliteNodeApplicationTarget({ databasePlan: sqlite, schemaSql: "" }).emit({ application: authenticated } as never).files)
      .toEqual(expect.arrayContaining([expect.objectContaining({ path: "src/authentication.generated.ts" })]));
  });

  it("applies, reports drift, and adopts SQLite migrations against real storage", async () => {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const plan = planRelationalMigration(empty(relational), relational);
    const artifact = createMigrationArtifact({ sequence: 1, name: "Adapter initial", dialect: "sqlite", fromFingerprint: null, plan, sql: emitSqliteMigration(plan) });
    const wrongOrigin = createMigrationArtifact({ sequence: 1, name: "Wrong origin", dialect: "sqlite", fromFingerprint: "0000000000000000", plan, sql: emitSqliteMigration(plan) });
    const wrongResult = createMigrationArtifact({ sequence: 1, name: "Wrong result", dialect: "sqlite", fromFingerprint: null, plan, sql: emitSqliteMigration(plan).replaceAll(plan.targetSchemaFingerprint, "0000000000000000") });
    const database = new DatabaseSync(":memory:");
    expect(sqliteMigrationStatus(database, [artifact])).toContainEqual(expect.objectContaining({ state: "pending" }));
    expect(applySqliteMigrations(database, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
    expect(applySqliteMigrations(database, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
    const adapter = createSqliteDatabaseAdapter({ client: database, plan: createSqliteDatabasePlan(application, relational, "persistence.store") });
    const recordId = randomUUID();
    expect(await adapter.create("Record", { id: recordId, value: "first" })).toMatchObject({ id: recordId, value: "first" });
    expect(await adapter.get("entity.record", recordId)).toMatchObject({ value: "first" });
    expect(await adapter.update("Record", recordId, { value: "second" })).toMatchObject({ value: "second" });
    expect(await adapter.query({ query: "Records", descriptor: null, parameters: { value: "second" } })).toEqual([{ value: "second" }]);
    await expect(createSqliteDatabaseAdapter({ client: database, plan: withReadMutation(createSqliteDatabasePlan(application, relational, "persistence.store")) })
      .executeMutation("ReadRecords", { value: "second" })).resolves.toBeUndefined();
    await expect(adapter.update("Record", recordId, {})).rejects.toThrow(/no changes/);
    await expect(adapter.get("Record", randomUUID())).rejects.toThrow(/matched no row/);
    await expect(adapter.update("Record", randomUUID(), { value: "none" })).rejects.toThrow(/matched no row/);
    await expect(adapter.delete("Record", randomUUID())).rejects.toThrow(/matched no row/);
    await expect(adapter.executeMutation("Unknown", {})).rejects.toThrow(/Unknown database mutation/);
    await expect(adapter.enqueueOutbox("Event", {}, { maxAttempts: 0 })).rejects.toThrow(/positive/);
    await expect(adapter.transaction(async () => adapter.transaction(async () => "nested"))).resolves.toBe("nested");
    await adapter.delete("Record", recordId);
    database.prepare("update slopmissle_app_migrations set checksum = 'wrong'").run();
    expect(() => applySqliteMigrations(database, [artifact])).toThrow(/different checksum/);
    database.close();

    const adopted = new DatabaseSync(":memory:");
    adopted.exec(artifact.sql);
    expect(adoptSqliteMigrations(adopted, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
    expect(() => adoptSqliteMigrations(adopted, [artifact])).toThrow(/ledger has been populated/);
    adopted.close();

    const drifted = new DatabaseSync(":memory:");
    expect(() => applySqliteMigrations(drifted, [wrongOrigin])).toThrow(/expects schema/);
    expect(() => applySqliteMigrations(drifted, [wrongResult])).toThrow(/did not install expected schema/);
    expect(() => adoptSqliteMigrations(drifted, [artifact])).toThrow(/database has/);
    drifted.close();

    const rollbackDatabase = new DatabaseSync(":memory:");
    const rollbackClient = {
      prepare: (sql: string) => rollbackDatabase.prepare(sql),
      exec: (sql: string) => {
        if (sql === "rollback") throw new Error("rollback failed");
        rollbackDatabase.exec(sql);
      },
    };
    expect(() => applySqliteMigrations(rollbackClient, [wrongOrigin])).toThrow(/expects schema/);
    rollbackDatabase.close();
  });

  const postgresUrl = process.env.SLOPMISSLE_POSTGRES_TEST_URL ?? process.env.DATABASE_URL;
  const postgresIt = postgresUrl ? it : it.skip;
  postgresIt("applies, reports drift, and adopts migrations in isolated PostgreSQL schemas", async () => {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const plan = planRelationalMigration(empty(relational), relational);
    const artifact = createMigrationArtifact({ sequence: 1, name: "Adapter initial", dialect: "postgres", fromFingerprint: null, plan, sql: emitPostgresMigration(plan) });
    const wrongOrigin = createMigrationArtifact({ sequence: 1, name: "Wrong origin", dialect: "postgres", fromFingerprint: "0000000000000000", plan, sql: emitPostgresMigration(plan) });
    const wrongResult = createMigrationArtifact({ sequence: 1, name: "Wrong result", dialect: "postgres", fromFingerprint: null, plan, sql: emitPostgresMigration(plan).replaceAll(plan.targetSchemaFingerprint, "0000000000000000") });
    const admin = new Pool({ connectionString: postgresUrl });
    const schema = `adapter_${randomUUID().replaceAll("-", "")}`;
    await admin.query(`create schema "${schema}"`);
    const pool = new Pool({ connectionString: postgresUrl, options: `-c search_path=${schema}` });
    try {
      expect(await postgresMigrationStatus(pool, [artifact])).toContainEqual(expect.objectContaining({ state: "pending" }));
      expect(await applyPostgresMigrations(pool, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
      expect(await applyPostgresMigrations(pool, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
      const adapter = createPostgresDatabaseAdapter({ client: pool, plan: createPostgresDatabasePlan(application, relational, "persistence.store") });
      expect(await adapter.health()).toEqual({ status: "healthy" });
      const recordId = randomUUID();
      expect(await adapter.create("Record", { id: recordId, value: "first" })).toMatchObject({ id: recordId, value: "first" });
      expect(await adapter.get("entity.record", recordId)).toMatchObject({ value: "first" });
      expect(await adapter.update("Record", recordId, { value: "second" })).toMatchObject({ value: "second" });
      expect(await adapter.query({ query: "Records", descriptor: null, parameters: { value: "second" } })).toEqual([{ value: "second" }]);
      await expect(createPostgresDatabaseAdapter({ client: pool, plan: withReadMutation(createPostgresDatabasePlan(application, relational, "persistence.store")) })
        .executeMutation("ReadRecords", { value: "second" })).resolves.toBeUndefined();
      await expect(adapter.update("Record", recordId, {})).rejects.toThrow(/no changes/);
      await expect(adapter.get("Record", randomUUID())).rejects.toThrow(/matched no row/);
      await expect(adapter.update("Record", randomUUID(), { value: "none" })).rejects.toThrow(/matched no row/);
      await expect(adapter.delete("Record", randomUUID())).rejects.toThrow(/matched no row/);
      await adapter.delete("Record", recordId);
      await expect(adapter.get("Unknown", recordId)).rejects.toThrow(/Unknown database entity/);
      await expect(adapter.query({ query: "Unknown", descriptor: null, parameters: {} })).rejects.toThrow(/Unknown database query/);
      await pool.query("update slopmissle_app_schema_metadata set fingerprint = '0000000000000000'");
      expect(await postgresMigrationStatus(pool, [artifact])).toContainEqual(expect.objectContaining({ id: "schema_fingerprint", state: "drifted" }));
      expect(await adapter.health()).toMatchObject({ status: "unhealthy", error: expect.stringContaining("fingerprint mismatch") });

      await pool.end();
      await admin.query(`drop schema "${schema}" cascade`);
      await admin.query(`create schema "${schema}"`);
      const adoptionPool = new Pool({ connectionString: postgresUrl, options: `-c search_path=${schema}` });
      try {
        await expect(applyPostgresMigrations(adoptionPool, [wrongOrigin])).rejects.toThrow(/expects schema/);
        await expect(applyPostgresMigrations(adoptionPool, [wrongResult])).rejects.toThrow(/did not install expected schema/);
        await expect(adoptPostgresMigrations(adoptionPool, [artifact])).rejects.toThrow(/database has/);
        await adoptionPool.query(artifact.sql);
        expect(await adoptPostgresMigrations(adoptionPool, [artifact])).toContainEqual(expect.objectContaining({ state: "applied" }));
        await expect(adoptPostgresMigrations(adoptionPool, [artifact])).rejects.toThrow(/ledger has been populated/);
      } finally {
        await adoptionPool.end();
      }
    } finally {
      if (!pool.ended) await pool.end();
      await admin.query(`drop schema if exists "${schema}" cascade`);
      await admin.end();
    }
  });
});
