import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createMigrationArtifact } from "@slopmissle/migration";
import { lowerToRelational, planRelationalMigration, relationalSchemaFingerprint, type RelationalIr } from "@slopmissle/relational";
import {
  adoptPostgresMigrations,
  applyPostgresMigrations,
  createPostgresDatabaseAdapter,
  createPostgresDatabasePlan,
  emitPostgres,
  emitPostgresMigration,
  postgresMigrationStatus,
  type PostgresQueryClient,
} from "@slopmissle/postgres";

const source = `app PostgresComplete
entity Record { value: string required }
event Changed { value: string required }
extern handler HandleChanged(value: string): boolean
job HandleChangedJob { handler HandleChanged retries 1 backoff fixed }
workflow ChangedWorkflow { on Changed steps HandleChangedJob failure halt }
persistence Store { stores Record consistency transactional }
outbox Events { using Store retries 2 backoff fixed }
query Records(value:string): many<object { value:string }> {
  from Record as record where record.value == value select { value:record.value }
}
mutation QueryAndEmit(value:string) {
  transaction {
    let rows = query Records(value)
    emit Changed { value:value }
  }
}`;

const application = () => compile(source);
const relational = () => lowerToRelational(application());
const empty = (value: RelationalIr): RelationalIr => ({
  schemaVersion: 1,
  databases: value.databases.map((database) => ({ ...database, tables: [] })),
});
const artifact = () => {
  const target = relational();
  const plan = planRelationalMigration(empty(target), target);
  return createMigrationArtifact({ sequence: 1, name: "Initial", dialect: "postgres", fromFingerprint: null, plan, sql: emitPostgresMigration(plan) });
};
const appliedRow = (migration: ReturnType<typeof artifact>, date: string | Date = new Date(0)) => ({
  id: migration.id, checksum: migration.checksum, from_fingerprint: migration.fromFingerprint,
  to_fingerprint: migration.toFingerprint, applied_at: date,
});
const rejectionOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return { rejected: false, reason: undefined };
  } catch (reason) {
    return { rejected: true, reason };
  }
};

describe("complete PostgreSQL migration boundaries", () => {
  it("reports applied, pending, and schema drift while releasing clients", async () => {
    const migration = artifact();
    const releases: string[] = [];
    const statusPool = (rows: Record<string, unknown>[], exists: boolean, fingerprint?: string) => ({
      query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
      connect: async () => ({
        async query<Row extends Record<string, unknown>>(sql: string) {
          if (sql.startsWith("select id, checksum")) return { rows: rows as Row[] };
          if (sql.includes("to_regclass")) return { rows: [{ exists }] as unknown as Row[] };
          if (sql.startsWith("select fingerprint")) return { rows: (fingerprint === undefined ? [] : [{ fingerprint }]) as unknown as Row[] };
          return { rows: [] as Row[] };
        },
        release() { releases.push("release"); },
      }),
    });
    await expect(postgresMigrationStatus(statusPool([appliedRow(migration)], true, migration.toFingerprint), [migration]))
      .resolves.toEqual([expect.objectContaining({ id: migration.id, state: "applied" })]);
    await expect(postgresMigrationStatus(statusPool([], false), [migration])).resolves.toEqual([
      expect.objectContaining({ id: migration.id, state: "pending" }),
    ]);
    await expect(postgresMigrationStatus(statusPool([appliedRow(migration, "1970-01-01T00:00:00.000Z")], true, "wrong"), [migration]))
      .resolves.toContainEqual(expect.objectContaining({ id: "schema_fingerprint", state: "drifted", appliedChecksum: "wrong" }));
    expect(releases).toEqual(["release", "release", "release"]);

    const primary = new Error("primary query");
    const secondary = new Error("release secondary");
    let primaryReleases = 0;
    const failingPool = {
      query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
      connect: async () => ({
        query: (async () => { throw primary; }) as PostgresQueryClient["query"],
        release() { primaryReleases++; throw secondary; },
      }),
    };
    await expect(postgresMigrationStatus(failingPool, [migration])).rejects.toBe(primary);
    expect(primaryReleases).toBe(1);

    let releaseOnlyCount = 0;
    const releaseOnlyPool = {
      query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
      connect: async () => ({
        async query<Row extends Record<string, unknown>>(sql: string) {
          if (sql.startsWith("select id, checksum")) return { rows: [] as Row[] };
          if (sql.includes("to_regclass")) return { rows: [{ exists: false }] as unknown as Row[] };
          return { rows: [] as Row[] };
        },
        release() { releaseOnlyCount++; throw secondary; },
      }),
    };
    await expect(postgresMigrationStatus(releaseOnlyPool, [migration])).rejects.toBe(secondary);
    expect(releaseOnlyCount).toBe(1);
  });

  it("applies fresh and already-applied migrations and detects every fingerprint boundary", async () => {
    const migration = artifact();
    const run = (options: { checksum?: string; fingerprints: Array<string | null>; appliedRows?: Record<string, unknown>[] }) => {
      const calls: string[] = [];
      let fingerprint = 0;
      const query = async <Row extends Record<string, unknown>>(sql: string) => {
        calls.push(sql);
        if (sql.includes("select checksum")) return { rows: (options.checksum === undefined ? [] : [{ checksum: options.checksum }]) as unknown as Row[] };
        if (sql.includes("to_regclass")) {
          const exists = options.fingerprints[fingerprint] !== null;
          if (!exists) fingerprint++;
          return { rows: [{ exists }] as unknown as Row[] };
        }
        if (sql.startsWith("select fingerprint")) return { rows: [{ fingerprint: options.fingerprints[fingerprint++] }] as unknown as Row[] };
        if (sql.startsWith("select id, checksum")) return { rows: (options.appliedRows ?? [appliedRow(migration)]) as Row[] };
        return { rows: [] as Row[] };
      };
      return { calls, pool: { query: query as PostgresQueryClient["query"], connect: async () => ({ query: query as PostgresQueryClient["query"], release() { calls.push("release"); } }) } };
    };

    const fresh = run({ fingerprints: [null, migration.toFingerprint, migration.toFingerprint] });
    await expect(applyPostgresMigrations(fresh.pool, [migration])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(fresh.calls).toEqual(expect.arrayContaining([migration.sql, "begin", "commit", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))", "release"]));

    const existing = run({ checksum: migration.checksum, fingerprints: [migration.toFingerprint] });
    await expect(applyPostgresMigrations(existing.pool, [migration])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(existing.calls.filter((sql) => sql === migration.sql)).toEqual([]);

    await expect(applyPostgresMigrations(run({ checksum: "wrong", fingerprints: [] }).pool, [migration])).rejects.toThrow("different checksum");
    await expect(applyPostgresMigrations(run({ fingerprints: ["wrong"] }).pool, [migration])).rejects.toThrow("expects schema");
    await expect(applyPostgresMigrations(run({ fingerprints: [null, "wrong"] }).pool, [migration])).rejects.toThrow("did not install expected schema");
    await expect(applyPostgresMigrations(run({ fingerprints: [null, migration.toFingerprint, "wrong"] }).pool, [migration])).rejects.toThrow("Migration chain ended");
  });

  it("adopts a matching chain, rejects populated or mismatched databases, and handles empty input", async () => {
    const migration = artifact();
    await expect(adoptPostgresMigrations({ query: async () => ({ rows: [] }), connect: async () => { throw new Error("must not connect"); } }, []))
      .resolves.toEqual([]);
    const run = (populated: boolean, fingerprint: string | null) => {
      let ledgerReads = 0;
      const calls: string[] = [];
      const query = async <Row extends Record<string, unknown>>(sql: string) => {
        calls.push(sql);
        if (sql.startsWith("select id, checksum")) return { rows: ((ledgerReads++ === 0 && populated) || ledgerReads > 1 ? [appliedRow(migration)] : []) as unknown as Row[] };
        if (sql.includes("to_regclass")) return { rows: [{ exists: fingerprint !== null }] as unknown as Row[] };
        if (sql.startsWith("select fingerprint")) return { rows: [{ fingerprint }] as unknown as Row[] };
        return { rows: [] as Row[] };
      };
      return { calls, pool: { query: query as PostgresQueryClient["query"], connect: async () => ({ query: query as PostgresQueryClient["query"], release() { calls.push("release"); } }) } };
    };
    const successful = run(false, migration.toFingerprint);
    await expect(adoptPostgresMigrations(successful.pool, [migration])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(successful.calls.some((sql) => sql.startsWith("insert into slopmissle_app_migrations"))).toBe(true);
    await expect(adoptPostgresMigrations(run(true, migration.toFingerprint).pool, [migration])).rejects.toThrow("ledger has been populated");
    await expect(adoptPostgresMigrations(run(false, "wrong").pool, [migration])).rejects.toThrow("database has wrong");
  });

  it("preserves every falsy primary and cleanup failure across status, apply, and adopt", async () => {
    const migration = artifact();
    for (const reason of [0, "", null, undefined]) {
      let releases = 0;
      const statusPrimary = {
        query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
        connect: async () => ({
          query: (async () => { throw reason; }) as PostgresQueryClient["query"],
          release() { releases++; throw new Error("secondary release"); },
        }),
      };
      expect(await rejectionOf(() => postgresMigrationStatus(statusPrimary, [migration]))).toEqual({ rejected: true, reason });
      expect(releases).toBe(1);

      const statusRelease = {
        query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
        connect: async () => ({
          async query<Row extends Record<string, unknown>>(sql: string) {
            if (sql.startsWith("select id, checksum")) return { rows: [] as Row[] };
            if (sql.includes("to_regclass")) return { rows: [{ exists: false }] as unknown as Row[] };
            return { rows: [] as Row[] };
          },
          release() { throw reason; },
        }),
      };
      expect(await rejectionOf(() => postgresMigrationStatus(statusRelease, [migration]))).toEqual({ rejected: true, reason });

      const migrationPool = (mode: "apply" | "adopt") => ({
        query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
        connect: async () => ({
          async query<Row extends Record<string, unknown>>(sql: string) {
            if (sql.includes("pg_advisory_lock")) return { rows: [] as Row[] };
            if (mode === "adopt" && sql === "begin") return { rows: [] as Row[] };
            if (sql === "rollback" || sql.includes("pg_advisory_unlock")) throw new Error("secondary cleanup");
            throw reason;
          },
          release() { throw new Error("secondary release"); },
        }),
      });
      expect(await rejectionOf(() => applyPostgresMigrations(migrationPool("apply"), [migration]))).toEqual({ rejected: true, reason });
      expect(await rejectionOf(() => adoptPostgresMigrations(migrationPool("adopt"), [migration]))).toEqual({ rejected: true, reason });
    }
  });
});

describe("complete PostgreSQL adapter and emitter boundaries", () => {
  it("executes prepared queries, CRUD, nested transactions, query/outbox mutations, and health", async () => {
    const app = application();
    const ir = lowerToRelational(app);
    const plan = createPostgresDatabasePlan(app, ir, "persistence.store");
    const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
    let deleteCount = 1;
    const rowsFor = (sql: string, values: readonly unknown[]): Record<string, unknown>[] => {
      if (sql.startsWith("select fingerprint")) return [{ fingerprint: plan.schemaFingerprint }];
      if (/insert into "record"/i.test(sql) || /update "record"/i.test(sql) || /select \* from "record"/i.test(sql)) return [{ id: "record-1", value: values.at(-1) ?? "x" }];
      if (/select .* as "value"/is.test(sql)) return [{ value: values[0] ?? "x" }];
      if (/from "record"/i.test(sql)) return [{ value: values[0] ?? "x" }];
      return [];
    };
    const query: PostgresQueryClient["query"] = async <Row extends Record<string, unknown>>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      return { rows: rowsFor(sql, values) as Row[], ...(sql.startsWith("delete") ? { rowCount: deleteCount } : {}) };
    };
    const preparedNames: string[] = [];
    const prepared: NonNullable<PostgresQueryClient["preparedQuery"]> = async <Row extends Record<string, unknown>>(name: string, sql: string, values: readonly unknown[]) => {
      preparedNames.push(name);
      return { rows: rowsFor(sql, values) as Row[] };
    };
    const releases: string[] = [];
    const adapter = createPostgresDatabaseAdapter({
      plan,
      client: { query, preparedQuery: prepared, connect: async () => ({ query, preparedQuery: prepared, release() { releases.push("release"); } }) },
    });
    await expect(adapter.query({ query: "Records", descriptor: null, parameters: { value: "x" } })).resolves.toEqual([{ value: "x" }]);
    expect(preparedNames[0]).toMatch(/^slopmissle_postgres_query_records_[0-9a-f]{8}$/);
    await expect(adapter.get("Record", "record-1")).resolves.toEqual({ id: "record-1", value: "record-1" });
    await expect(adapter.get("Unknown", "x")).rejects.toThrow("Unknown database entity");
    await expect(adapter.create("Record", { id: "record-1", value: "created" })).resolves.toEqual({ id: "record-1", value: "created" });
    await expect(adapter.update("Record", "record-1", {})).rejects.toThrow("has no changes");
    await expect(adapter.update("Record", "record-1", { value: "updated" })).resolves.toEqual({ id: "record-1", value: "record-1" });
    await expect(adapter.delete("Record", "record-1")).resolves.toBeUndefined();
    deleteCount = 0;
    await expect(adapter.delete("Record", "missing")).rejects.toThrow("matched no row");
    await expect(adapter.executeMutation("QueryAndEmit", { value: "x" })).resolves.toBeUndefined();
    expect(calls.some(({ sql }) => sql.includes("slopmissle_outbox_events"))).toBe(true);
    await expect(adapter.transaction(async () => adapter.transaction(async () => "nested"))).resolves.toBe("nested");
    expect(releases).toEqual(["release", "release"]);
    await expect(adapter.verifySchema()).resolves.toBeUndefined();
    await expect(adapter.health()).resolves.toEqual({ status: "healthy" });
  });

  it("closes no-row, schema, identifier, and SQL expression alternatives", async () => {
    const app = application();
    const ir = lowerToRelational(app);
    const plan = createPostgresDatabasePlan(app, ir, "persistence.store");
    const emptyClient = { query: (async () => ({ rows: [], rowCount: 0 })) as PostgresQueryClient["query"] };
    const adapter = createPostgresDatabaseAdapter({ plan, client: emptyClient });
    await expect(adapter.get("Record", "missing")).rejects.toThrow("matched no row");
    await expect(adapter.create("Record", { value: "x" })).rejects.toThrow("returned no row");
    await expect(adapter.update("Record", "missing", { value: "x" })).rejects.toThrow("matched no row");
    await expect(adapter.verifySchema()).rejects.toThrow(`received missing`);
    expect(await adapter.health()).toMatchObject({ status: "unhealthy", error: expect.stringContaining("received missing") });

    const emittedIr = relational();
    const table = emittedIr.databases[0]!.tables[0]!;
    const idColumn = table.primaryKey[0]!;
    table.columns[0] = { ...table.columns[0]!, type: "json" };
    table.columns.push({ id: "column.coverage.updated", name: "updatedAt", type: "timestamp", nullable: false, systemManaged: "updatedAt" });
    table.indexes.push({ id: "index.coverage.unique", name: "coverage_unique", columns: [idColumn], unique: true });
    table.foreignKeys.push({
      id: "foreign-key.coverage.self", sourceNodeId: "relation.coverage.self", name: "self_fk", columns: [idColumn],
      targetTableId: table.id, targetTableName: table.name, targetColumns: [idColumn], targetColumnNames: ["id"],
    });
    table.checks.push(
      { id: "check.coverage.literal", sourceNodeId: "invariant.coverage.literal", name: "literal_check", expression: { kind: "literal", value: "O'Reilly" } },
      { id: "check.coverage.unary", sourceNodeId: "invariant.coverage.unary", name: "unary_check", expression: { kind: "unary", operator: "not", operand: { kind: "literal", value: false } } },
      { id: "check.coverage.aggregate", sourceNodeId: "invariant.coverage.aggregate", name: "aggregate_check", expression: { kind: "aggregate", function: "average", operand: { kind: "literal", value: 1 } }, },
    );
    const emitted = emitPostgres(emittedIr);
    expect(emitted).toContain("jsonb primary key");
    expect(emitted).toContain("create unique index");
    expect(emitted).toContain("set_updated_at");
    expect(emitted).toContain("O''Reilly");
  });

  it("preserves falsy transaction failures over rollback and release failures", async () => {
    const app = application();
    const plan = createPostgresDatabasePlan(app, lowerToRelational(app), "persistence.store");
    for (const reason of [0, "", null, undefined]) {
      const adapter = createPostgresDatabaseAdapter({
        plan,
        client: {
          query: (async () => ({ rows: [] })) as PostgresQueryClient["query"],
          connect: async () => ({
            query: (async (sql: string) => {
              if (sql === "begin") return { rows: [] };
              throw new Error("secondary rollback");
            }) as PostgresQueryClient["query"],
            release() { throw new Error("secondary release"); },
          }),
        },
      });
      expect(await rejectionOf(() => adapter.transaction(async () => { throw reason; }))).toEqual({ rejected: true, reason });
    }
  });
});
