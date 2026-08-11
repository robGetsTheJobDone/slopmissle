import { describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createMigrationArtifact, type MigrationArtifact } from "@slopmissle/migration";
import {
  adoptPostgresMigrations,
  applyPostgresMigrations,
  createPostgresDatabaseAdapter,
  createPostgresDatabasePlan,
  postgresMigrationStatus,
  type PostgresQueryClient,
} from "@slopmissle/postgres";
import {
  executeDatabaseMutationPlan,
  lowerToRelational,
  type DatabaseMutationPlan,
  type DatabaseQueryPlan,
} from "@slopmissle/relational";
import {
  adoptSqliteMigrations,
  applySqliteMigrations,
  sqliteMigrationStatus,
  type SqliteDatabaseClient,
} from "@slopmissle/sqlite";

const target = "1111111111111111";
const artifact = (dialect: "sqlite" | "postgres") => createMigrationArtifact({
  sequence: 1,
  name: "Verifier Gate",
  dialect,
  fromFingerprint: null,
  plan: { operations: [], diagnostics: [], targetSchemaFingerprint: target },
  sql: "migration sql",
});

const appliedRow = (value: MigrationArtifact, date: string | Date = new Date(0)) => ({
  id: value.id,
  checksum: value.checksum,
  from_fingerprint: value.fromFingerprint,
  to_fingerprint: value.toFingerprint,
  applied_at: date,
});

const rejectionOf = async (run: () => unknown | Promise<unknown>) => {
  try {
    await run();
    return { rejected: false, reason: undefined };
  } catch (reason) {
    return { rejected: true, reason };
  }
};

type SqliteOptions = {
  applied?: Array<Record<string, unknown>>;
  fingerprints?: Array<string | null | "throw">;
  execFailure?: (sql: string) => { fail: true; reason: unknown } | undefined;
};

function sqliteHarness(value: MigrationArtifact, options: SqliteOptions = {}) {
  const calls: string[] = [];
  const applied = [...(options.applied ?? [])];
  const fingerprints = [...(options.fingerprints ?? [null])];
  let fingerprintRead = 0;
  const database: SqliteDatabaseClient = {
    exec(sql) {
      calls.push(sql);
      const failure = options.execFailure?.(sql);
      if (failure?.fail) throw failure.reason;
    },
    prepare(sql) {
      calls.push(sql);
      if (sql.startsWith("select id, checksum")) return {
        all: () => applied,
        get: () => undefined,
        run: () => ({ changes: 0 }),
      };
      if (sql.startsWith("select checksum")) return {
        all: () => [],
        get: () => applied.find((row) => row.id === value.id),
        run: () => ({ changes: 0 }),
      };
      if (sql.startsWith("select fingerprint")) return {
        all: () => [],
        get: () => {
          const fingerprint = fingerprints[Math.min(fingerprintRead++, fingerprints.length - 1)] ?? null;
          if (fingerprint === "throw") throw new Error("metadata missing");
          return fingerprint === null ? undefined : { fingerprint };
        },
        run: () => ({ changes: 0 }),
      };
      if (sql.startsWith("insert into slopmissle_app_migrations")) return {
        all: () => [], get: () => undefined,
        run: () => {
          applied.push(appliedRow(value, "1970-01-01T00:00:00.000Z"));
          return { changes: 1 };
        },
      };
      throw new Error(`Unexpected SQLite prepare: ${sql}`);
    },
  };
  return { database, calls, applied };
}

type PostgresOptions = {
  applied?: Array<Record<string, unknown>>;
  fingerprints?: Array<string | null>;
  queryFailure?: (sql: string) => { fail: true; reason: unknown } | undefined;
  releaseFailure?: { fail: true; reason: unknown } | undefined;
};

function postgresHarness(value: MigrationArtifact, options: PostgresOptions = {}) {
  const calls: string[] = [];
  const applied = [...(options.applied ?? [])];
  const fingerprints = [...(options.fingerprints ?? [null])];
  let fingerprintRead = 0;
  let currentFingerprint: string | null = null;
  const query: PostgresQueryClient["query"] = async <Row extends Record<string, unknown>>(sql: string) => {
    calls.push(sql);
    const failure = options.queryFailure?.(sql);
    if (failure?.fail) throw failure.reason;
    if (sql.startsWith("select id, checksum")) return { rows: applied as Row[] };
    if (sql.startsWith("select checksum")) return { rows: applied.filter((row) => row.id === value.id).map((row) => ({ checksum: row.checksum })) as unknown as Row[] };
    if (sql.includes("to_regclass")) {
      currentFingerprint = fingerprints[Math.min(fingerprintRead, fingerprints.length - 1)] ?? null;
      if (currentFingerprint === null) fingerprintRead += 1;
      return { rows: [{ exists: currentFingerprint !== null }] as unknown as Row[] };
    }
    if (sql.startsWith("select fingerprint")) {
      fingerprintRead += 1;
      return { rows: currentFingerprint === null ? [] : [{ fingerprint: currentFingerprint }] as unknown as Row[] };
    }
    if (sql.startsWith("insert into slopmissle_app_migrations")) {
      applied.push(appliedRow(value));
      return { rows: [] as Row[] };
    }
    return { rows: [] as Row[] };
  };
  const release = vi.fn(() => {
    calls.push("release");
    if (options.releaseFailure?.fail) throw options.releaseFailure.reason;
  });
  const pool = { query, connect: async () => ({ query, release }) };
  return { pool, calls, release, applied };
}

describe("SQLite migration transaction and schema failure contract", () => {
  it("reports pending/applied/schema drift and treats absent metadata as a null fingerprint", () => {
    const value = artifact("sqlite");
    expect(sqliteMigrationStatus(sqliteHarness(value, { fingerprints: ["throw"] }).database, [value]))
      .toEqual([expect.objectContaining({ id: value.id, state: "pending" })]);
    expect(sqliteMigrationStatus(sqliteHarness(value, { applied: [appliedRow(value)], fingerprints: [target] }).database, [value]))
      .toEqual([expect.objectContaining({ id: value.id, state: "applied" })]);
    expect(sqliteMigrationStatus(sqliteHarness(value, { applied: [{ ...appliedRow(value), from_fingerprint: target }], fingerprints: [target] }).database, [value]))
      .toEqual([expect.objectContaining({ id: value.id, state: "applied" })]);
    expect(sqliteMigrationStatus(sqliteHarness(value, { applied: [appliedRow(value)], fingerprints: ["2222222222222222"] }).database, [value]))
      .toContainEqual(expect.objectContaining({ id: "schema_fingerprint", state: "drifted", expectedChecksum: target, appliedChecksum: "2222222222222222" }));
  });

  it("applies fresh/already-applied migrations and rejects checksum/current/result/final drift", () => {
    const value = artifact("sqlite");
    const fresh = sqliteHarness(value, { fingerprints: [null, target, target, target] });
    expect(applySqliteMigrations(fresh.database, [value])).toEqual([expect.objectContaining({ state: "applied" })]);
    expect(fresh.calls).toEqual(expect.arrayContaining(["begin immediate", value.sql, "commit", "rollback"].filter((sql) => sql !== "rollback")));

    const existing = sqliteHarness(value, { applied: [appliedRow(value)], fingerprints: [target, target] });
    expect(applySqliteMigrations(existing.database, [value])).toEqual([expect.objectContaining({ state: "applied" })]);
    expect(existing.calls).not.toContain(value.sql);

    expect(() => applySqliteMigrations(sqliteHarness(value, { applied: [appliedRow({ ...value, checksum: "0".repeat(64) })] }).database, [value])).toThrow("different checksum");
    expect(() => applySqliteMigrations(sqliteHarness(value, { fingerprints: ["2222222222222222"] }).database, [value])).toThrow("expects schema");
    expect(() => applySqliteMigrations(sqliteHarness(value, { fingerprints: [null, "2222222222222222"] }).database, [value])).toThrow("did not install expected schema");
    expect(() => applySqliteMigrations(sqliteHarness(value, { fingerprints: [null, target, "2222222222222222"] }).database, [value])).toThrow("Migration chain ended");
  });

  it("preserves every falsy apply/adopt failure over rollback failure", async () => {
    const value = artifact("sqlite");
    for (const reason of [0, "", null, undefined]) {
      const apply = sqliteHarness(value, { fingerprints: [null], execFailure: (sql) =>
        sql === value.sql ? { fail: true, reason } : sql === "rollback" ? { fail: true, reason: new Error("rollback") } : undefined });
      expect(await rejectionOf(() => applySqliteMigrations(apply.database, [value]))).toEqual({ rejected: true, reason });
      expect(apply.calls.filter((sql) => sql === "rollback")).toHaveLength(1);

      const adopt = sqliteHarness(value, { fingerprints: [target], execFailure: (sql) =>
        sql === "commit" ? { fail: true, reason } : sql === "rollback" ? { fail: true, reason: new Error("rollback") } : undefined });
      expect(await rejectionOf(() => adoptSqliteMigrations(adopt.database, [value]))).toEqual({ rejected: true, reason });
      expect(adopt.calls.filter((sql) => sql === "rollback")).toHaveLength(1);
    }
  });

  it("adopts only matching empty ledgers and rolls back populated or mismatched schemas", () => {
    const value = artifact("sqlite");
    expect(adoptSqliteMigrations(sqliteHarness(value).database, [])).toEqual([]);
    const success = sqliteHarness(value, { fingerprints: [target, target] });
    expect(adoptSqliteMigrations(success.database, [value])).toEqual([expect.objectContaining({ state: "applied" })]);
    expect(success.calls).toContain("commit");
    const populated = sqliteHarness(value, { applied: [appliedRow(value)], fingerprints: [target] });
    expect(() => adoptSqliteMigrations(populated.database, [value])).toThrow("ledger has been populated");
    expect(populated.calls).toContain("rollback");
    const mismatch = sqliteHarness(value, { fingerprints: [null] });
    expect(() => adoptSqliteMigrations(mismatch.database, [value])).toThrow("database has null");
    expect(mismatch.calls).toContain("rollback");
  });
});

describe("PostgreSQL migration lock, cleanup, and schema failure contract", () => {
  it("reports pending/applied/drift, converts dates, and releases exactly once", async () => {
    const value = artifact("postgres");
    const pending = postgresHarness(value, { fingerprints: [null] });
    await expect(postgresMigrationStatus(pending.pool, [value])).resolves.toEqual([expect.objectContaining({ state: "pending" })]);
    const applied = postgresHarness(value, { applied: [appliedRow(value, new Date(0))], fingerprints: [target] });
    await expect(postgresMigrationStatus(applied.pool, [value])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    const drift = postgresHarness(value, { applied: [appliedRow(value, "1970-01-01T00:00:00.000Z")], fingerprints: ["2222222222222222"] });
    await expect(postgresMigrationStatus(drift.pool, [value])).resolves.toContainEqual(expect.objectContaining({ id: "schema_fingerprint", state: "drifted" }));
    expect(pending.release).toHaveBeenCalledOnce();
    expect(applied.release).toHaveBeenCalledOnce();
    expect(drift.release).toHaveBeenCalledOnce();

    const missingFingerprintQuery: PostgresQueryClient["query"] = async <Row extends Record<string, unknown>>(sql: string) => {
      if (sql.startsWith("select id, checksum")) return { rows: [] as Row[] };
      if (sql.includes("to_regclass")) return { rows: [{ exists: true }] as unknown as Row[] };
      return { rows: [] as Row[] };
    };
    const missingFingerprintRelease = vi.fn();
    await expect(postgresMigrationStatus({ query: missingFingerprintQuery, connect: async () => ({ query: missingFingerprintQuery, release: missingFingerprintRelease }) }, [value]))
      .resolves.toEqual([expect.objectContaining({ state: "pending" })]);
    expect(missingFingerprintRelease).toHaveBeenCalledOnce();
  });

  it("applies fresh/already-applied migrations and rejects every fingerprint boundary", async () => {
    const value = artifact("postgres");
    const fresh = postgresHarness(value, { fingerprints: [null, target, target] });
    await expect(applyPostgresMigrations(fresh.pool, [value])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(fresh.calls).toEqual(expect.arrayContaining(["select pg_advisory_lock(hashtext('slopmissle_app_migrations'))", "begin", value.sql, "commit", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))", "release"]));
    const existing = postgresHarness(value, { applied: [appliedRow(value)], fingerprints: [target] });
    await expect(applyPostgresMigrations(existing.pool, [value])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(existing.calls).not.toContain(value.sql);
    await expect(applyPostgresMigrations(postgresHarness(value, { applied: [appliedRow({ ...value, checksum: "0".repeat(64) })] }).pool, [value])).rejects.toThrow("different checksum");
    await expect(applyPostgresMigrations(postgresHarness(value, { fingerprints: ["2222222222222222"] }).pool, [value])).rejects.toThrow("expects schema");
    await expect(applyPostgresMigrations(postgresHarness(value, { fingerprints: [null, "2222222222222222"] }).pool, [value])).rejects.toThrow("did not install expected schema");
    await expect(applyPostgresMigrations(postgresHarness(value, { fingerprints: [null, target, "2222222222222222"] }).pool, [value])).rejects.toThrow("Migration chain ended");
  });

  it("preserves falsy primary failures over rollback/unlock/release and cleanup-only failures in order", async () => {
    const value = artifact("postgres");
    for (const reason of [0, "", null, undefined]) {
      const primary = postgresHarness(value, {
        fingerprints: [null],
        queryFailure: (sql) => sql === value.sql
          ? { fail: true, reason }
          : sql === "rollback" || sql.includes("pg_advisory_unlock")
            ? { fail: true, reason: new Error("secondary query cleanup") }
            : undefined,
        releaseFailure: { fail: true, reason: new Error("secondary release") },
      });
      expect(await rejectionOf(() => applyPostgresMigrations(primary.pool, [value]))).toEqual({ rejected: true, reason });
      expect(primary.calls).toEqual(expect.arrayContaining(["rollback", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))", "release"]));
    }

    const unlock = new Error("unlock primary");
    const unlockOnly = postgresHarness(value, { fingerprints: [null], queryFailure: (sql) => sql.includes("pg_advisory_unlock") ? { fail: true, reason: unlock } : undefined, releaseFailure: { fail: true, reason: new Error("release secondary") } });
    await expect(applyPostgresMigrations(unlockOnly.pool, [])).rejects.toBe(unlock);
    const release = new Error("release primary");
    await expect(applyPostgresMigrations(postgresHarness(value, { fingerprints: [null], releaseFailure: { fail: true, reason: release } }).pool, [])).rejects.toBe(release);
    const lock = new Error("lock primary");
    const lockFailure = postgresHarness(value, { queryFailure: (sql) => sql.includes("pg_advisory_lock") ? { fail: true, reason: lock } : undefined });
    await expect(applyPostgresMigrations(lockFailure.pool, [])).rejects.toBe(lock);
    expect(lockFailure.calls).not.toContain("select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))");
  });

  it("adopts only matching empty ledgers and preserves failures through rollback/unlock/release", async () => {
    const value = artifact("postgres");
    await expect(adoptPostgresMigrations(postgresHarness(value).pool, [])).resolves.toEqual([]);
    const success = postgresHarness(value, { fingerprints: [target] });
    await expect(adoptPostgresMigrations(success.pool, [value])).resolves.toEqual([expect.objectContaining({ state: "applied" })]);
    expect(success.calls).toEqual(expect.arrayContaining(["begin", "commit", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))", "release"]));

    const populated = postgresHarness(value, { applied: [appliedRow(value)], fingerprints: [target] });
    await expect(adoptPostgresMigrations(populated.pool, [value])).rejects.toThrow("ledger has been populated");
    expect(populated.calls).toContain("rollback");
    const mismatch = postgresHarness(value, { fingerprints: [null] });
    await expect(adoptPostgresMigrations(mismatch.pool, [value])).rejects.toThrow("database has null");
    expect(mismatch.calls).toContain("rollback");

    const commitFailure = new Error("adopt commit");
    const cleanup = postgresHarness(value, {
      fingerprints: [target],
      queryFailure: (sql) => sql === "commit" ? { fail: true, reason: commitFailure } : sql === "rollback" || sql.includes("pg_advisory_unlock") ? { fail: true, reason: new Error("secondary") } : undefined,
      releaseFailure: { fail: true, reason: new Error("release secondary") },
    });
    await expect(adoptPostgresMigrations(cleanup.pool, [value])).rejects.toBe(commitFailure);
    expect(cleanup.calls).toEqual(expect.arrayContaining(["rollback", "select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))", "release"]));
  });

  it("preserves falsy status/adopt failures and cleanup-only falsy reasons", async () => {
    const value = artifact("postgres");
    for (const reason of [0, "", null, undefined]) {
      const status = postgresHarness(value, { queryFailure: (sql) => sql.startsWith("select id, checksum") ? { fail: true, reason } : undefined, releaseFailure: { fail: true, reason: new Error("secondary") } });
      expect(await rejectionOf(() => postgresMigrationStatus(status.pool, [value]))).toEqual({ rejected: true, reason });

      const statusCleanup = postgresHarness(value, { fingerprints: [null], releaseFailure: { fail: true, reason } });
      expect(await rejectionOf(() => postgresMigrationStatus(statusCleanup.pool, [value]))).toEqual({ rejected: true, reason });

      const adopt = postgresHarness(value, { fingerprints: [target], queryFailure: (sql) => sql === "commit" ? { fail: true, reason } : sql === "rollback" || sql.includes("pg_advisory_unlock") ? { fail: true, reason: new Error("secondary") } : undefined, releaseFailure: { fail: true, reason: new Error("secondary release") } });
      expect(await rejectionOf(() => adoptPostgresMigrations(adopt.pool, [value]))).toEqual({ rejected: true, reason });
    }
  });

  it("makes successful-adoption unlock or release cleanup failures authoritative", async () => {
    const value = artifact("postgres");
    const unlockFailure = new Error("adopt unlock");
    const unlock = postgresHarness(value, {
      fingerprints: [target],
      queryFailure: (sql) => sql.includes("pg_advisory_unlock") ? { fail: true, reason: unlockFailure } : undefined,
      releaseFailure: { fail: true, reason: new Error("secondary release") },
    });
    await expect(adoptPostgresMigrations(unlock.pool, [value])).rejects.toBe(unlockFailure);
    expect(unlock.release).toHaveBeenCalledOnce();

    const releaseFailure = new Error("adopt release");
    const release = postgresHarness(value, { fingerprints: [target], releaseFailure: { fail: true, reason: releaseFailure } });
    await expect(adoptPostgresMigrations(release.pool, [value])).rejects.toBe(releaseFailure);
    expect(release.calls).toContain("select pg_advisory_unlock(hashtext('slopmissle_app_migrations'))");
    expect(release.release).toHaveBeenCalledOnce();
  });
});

describe("adjacent transaction verifier branches", () => {
  it("rejects a query assignment whose codec disappears after resolver validation", async () => {
    const query: DatabaseQueryPlan = {
      id: "database-query:items",
      sourceQueryId: "query.items",
      name: "Items",
      sql: "select value from items",
      parameters: [],
      cardinality: "many",
      resultCodec: { kind: "object", fields: [{ name: "value", codec: { kind: "scalar", type: "string" } }] },
      dependencies: [],
      statementName: "slopmissle_items",
    };
    const step: Extract<DatabaseMutationPlan["steps"][number], { kind: "query" }> = {
      kind: "query",
      location: "assign items",
      queryId: query.sourceQueryId,
      arguments: [],
      assign: "items",
      resultCodec: { kind: "list", item: query.resultCodec },
    };
    const mutation: DatabaseMutationPlan = {
      id: "database-mutation:assign",
      sourceMutationId: "mutation.assign",
      name: "Assign",
      transactional: true,
      inputs: [],
      dependencies: [],
      steps: [step],
    };
    await expect(executeDatabaseMutationPlan(mutation, {}, "postgres", {
      all: vi.fn(),
      resolveQuery: () => query,
      executeQuery: async () => {
        delete step.resultCodec;
        return [{ value: "x" }];
      },
      generateId: () => "id",
    })).rejects.toThrow("query assignment items has no result codec");

    step.resultCodec = { kind: "list", item: query.resultCodec };
    await expect(executeDatabaseMutationPlan(mutation, {}, "postgres", {
      all: vi.fn(),
      resolveQuery: () => query,
      executeQuery: async () => [{ value: "x" }],
      generateId: () => "id",
    })).resolves.toBeUndefined();
  });

  it("commits transactions without a release handle and rejects an exact schema mismatch", async () => {
    const application = compile(`app TransactionVerifier
entity Record { value: string required }
persistence Store { stores Record consistency transactional }
`);
    const plan = createPostgresDatabasePlan(application, lowerToRelational(application), "persistence.store");
    const calls: string[] = [];
    const client: PostgresQueryClient = {
      async query<Row extends Record<string, unknown>>(sql: string) {
        calls.push(sql);
        if (sql.startsWith("select fingerprint")) return { rows: [{ fingerprint: "2222222222222222" }] as unknown as Row[] };
        return { rows: [] as Row[] };
      },
    };
    const adapter = createPostgresDatabaseAdapter({ client, plan });
    await expect(adapter.transaction(async () => "committed")).resolves.toBe("committed");
    expect(calls.slice(0, 2)).toEqual(["begin", "commit"]);
    const workFailure = new Error("work failure without release");
    await expect(adapter.transaction(async () => { throw workFailure; })).rejects.toBe(workFailure);
    expect(calls).toContain("rollback");
    await expect(adapter.verifySchema()).rejects.toThrow(`Database schema fingerprint mismatch: expected ${plan.schemaFingerprint}, received 2222222222222222`);

    const release = vi.fn();
    const acquiredQuery: PostgresQueryClient["query"] = async <Row extends Record<string, unknown>>(_sql: string) => ({ rows: [] as Row[] });
    const releasing = createPostgresDatabaseAdapter({
      plan,
      client: { query: acquiredQuery, connect: async () => ({ query: acquiredQuery, release }) },
    });
    await expect(releasing.transaction(async () => "released")).resolves.toBe("released");
    expect(release).toHaveBeenCalledOnce();

    const missingFingerprint = createPostgresDatabaseAdapter({ client: { query: acquiredQuery }, plan });
    await expect(missingFingerprint.verifySchema()).rejects.toThrow(`Database schema fingerprint mismatch: expected ${plan.schemaFingerprint}, received missing`);
  });
});
