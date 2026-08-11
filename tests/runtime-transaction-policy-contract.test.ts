import { describe, expect, it, vi } from "vitest";
import {
  executeDatabaseMutationPlan,
  type DatabaseMutationPlan,
  type DatabaseMutationRunner,
  type DatabasePlanManifest,
} from "@slopmissle/relational";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createPostgresDatabaseAdapter, type PostgresQueryClient } from "@slopmissle/postgres";

const scalar = { kind: "scalar" as const, type: "string" as const };
const integer = { kind: "scalar" as const, type: "integer" as const };
const base = (overrides: Partial<DatabaseMutationPlan> = {}): DatabaseMutationPlan => ({
  id: "database-mutation:exact",
  sourceMutationId: "mutation.exact",
  name: "Exact",
  transactional: true,
  inputs: [],
  steps: [],
  dependencies: [],
  ...overrides,
});
const manifest = (dialect: "sqlite" | "postgres"): DatabasePlanManifest => ({
  schemaVersion: 1, dialect, applicationId: "application.test", persistenceId: "persistence.test",
  schemaFingerprint: "0123456789abcdef", entities: [], queries: [], mutations: [base()], externFunctions: [],
});
const runner = (overrides: Partial<DatabaseMutationRunner> = {}): DatabaseMutationRunner => ({
  all: vi.fn(async () => []),
  executeQuery: vi.fn(async () => undefined),
  generateId: vi.fn(() => "generated"),
  ...overrides,
});

describe("runtime database mutation transaction policies", () => {
  it("rejects duplicate physical input indices and reports codec input paths before SQL", async () => {
    const duplicate = base({ inputs: [
      { name: "first", index: 1, codec: scalar },
      { name: "second", index: 1, codec: scalar },
    ] });
    await expect(executeDatabaseMutationPlan(duplicate, { first: "a", second: "b" }, "sqlite", runner()))
      .rejects.toThrow("Mutation Exact has duplicate input index 1");

    const typed = base({ inputs: [{ name: "count", index: 1, codec: integer }] });
    await expect(executeDatabaseMutationPlan(typed, { count: "bad" }, "sqlite", runner()))
      .rejects.toThrow("$input.count");
  });

  it("resolves generated IDs separately from local values and preserves nested missing-value paths", async () => {
    const all = vi.fn(async (_sql: string, values: unknown[]) => [{ value: values[0] }]);
    const generateId = vi.fn(() => "generated");
    const generated = base({ resultCodec: scalar, steps: [{
      kind: "return", location: "return", sql: "select", resultCodec: scalar,
      parameters: [{ index: 1, source: "local", name: "$generatedId", path: [] }],
    }] });
    await expect(executeDatabaseMutationPlan(generated, {}, "sqlite", runner({ all, generateId }))).resolves.toBe("generated");
    expect(generateId).toHaveBeenCalledOnce();
    expect(all).toHaveBeenCalledWith("select", ["generated"]);

    const missing = base({ steps: [{
      kind: "sql", location: "missing", sql: "select", assign: "next",
      resultCodec: scalar, resultShape: "value",
      parameters: [{ index: 1, source: "local", name: "prior", path: ["nested", "value"] }],
    }] });
    await expect(executeDatabaseMutationPlan(missing, {}, "sqlite", runner()))
      .rejects.toThrow("Missing mutation local value prior");

    const namedLikeGenerated = base({
      inputs: [{ name: "$generatedId", index: 1, codec: scalar }], resultCodec: scalar,
      steps: [{ kind: "return", location: "return", sql: "select", resultCodec: scalar,
        parameters: [{ index: 1, source: "input", name: "$generatedId", path: [] }] }],
    });
    await expect(executeDatabaseMutationPlan(namedLikeGenerated, { $generatedId: "supplied" }, "sqlite", runner({ all, generateId }))).resolves.toBe("supplied");
    expect(generateId).toHaveBeenCalledOnce();

    const nestedCodec = { kind: "object" as const, fields: [{ name: "nested", codec: { kind: "object" as const, fields: [{ name: "value", codec: scalar }] } }] };
    const badPath = base({ inputs: [{ name: "config", index: 1, codec: nestedCodec }], steps: [{
      kind: "sql", location: "bad path", sql: "select", parameters: [{ index: 1, source: "input", name: "config", path: ["nested", "missing"] }],
    }] });
    await expect(executeDatabaseMutationPlan(badPath, { config: { nested: { value: "ok" } } }, "sqlite", runner()))
      .rejects.toThrow("config.nested.missing");
  });

  it("stores query assignments with their declared result codec for later bindings", async () => {
    const rowCodec = { kind: "object" as const, fields: [{ name: "value", codec: scalar }] };
    const resultCodec = { kind: "list" as const, item: rowCodec };
    const query = {
      id: "database-query:items", sourceQueryId: "query.items", name: "Items", sql: "select value from items",
      parameters: [], cardinality: "many" as const, resultCodec: rowCodec, dependencies: [], statementName: "items",
    };
    const plan = base({ resultCodec, steps: [
      { kind: "query", location: "query", queryId: "query.items", arguments: [], assign: "items", resultCodec },
      { kind: "return", location: "return", sql: "return", parameters: [{ index: 1, source: "local", name: "items", path: [] }], resultCodec },
    ] });
    const all = vi.fn(async (_sql: string, values: unknown[]) => [{ value: values[0] }]);
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner({
      all, resolveQuery: () => query, executeQuery: vi.fn(async () => [{ value: "a" }, { value: "b" }]),
    }))).resolves.toEqual([{ value: "a" }, { value: "b" }]);
    expect(all).toHaveBeenCalledWith("return", ['[{"value":"a"},{"value":"b"}]']);
  });

  it("enforces outbox availability, field rows, decoded payloads, and retry options", async () => {
    const plan = base({ steps: [{
      kind: "outbox", location: "emit", event: "Changed", maxAttempts: 7,
      fields: [{ name: "count", sql: "select", parameters: [], resultCodec: integer }],
    }] });
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner()))
      .rejects.toThrow("Mutation Exact emits Changed, but this database adapter has no transactional outbox");
    const enqueueOutbox = vi.fn(async () => "id");
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner({ enqueueOutbox })))
      .rejects.toThrow("Mutation Exact outbox field count produced no row");
    await executeDatabaseMutationPlan(plan, {}, "sqlite", runner({
      all: vi.fn(async () => [{ value: 9 }]), enqueueOutbox,
    }));
    expect(enqueueOutbox).toHaveBeenCalledWith("Changed", { count: 9 }, { maxAttempts: 7 });
  });

  it.each([true, 1, 1n])("accepts the exact assertion success sentinel %s", async (ok) => {
    const plan = base({ steps: [{ kind: "assert", location: "guard", sql: "check", parameters: [], message: "denied" }] });
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner({ all: vi.fn(async () => [{ ok }]) }))).resolves.toBeUndefined();
  });

  it.each([false, 0, 0n, 2, "1", undefined])("rejects the assertion non-sentinel %s", async (ok) => {
    const plan = base({ steps: [{ kind: "assert", location: "guard", sql: "check", parameters: [], message: "denied exactly" }] });
    const rows = ok === undefined ? [] : [{ ok }];
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner({ all: vi.fn(async () => rows) })))
      .rejects.toThrow("denied exactly");
  });

  it("requires return rows and distinguishes row-shaped from value-shaped assignments", async () => {
    const returning = base({ resultCodec: scalar, steps: [{ kind: "return", location: "return", sql: "return", parameters: [], resultCodec: scalar }] });
    await expect(executeDatabaseMutationPlan(returning, {}, "sqlite", runner()))
      .rejects.toThrow("Mutation Exact return produced no row");

    const objectCodec = { kind: "object" as const, fields: [{ name: "value", codec: scalar }] };
    const rowPlan = base({ resultCodec: scalar, steps: [
      { kind: "sql", location: "row", sql: "row", parameters: [], assign: "row", resultCodec: objectCodec, resultShape: "row" },
      { kind: "return", location: "return", sql: "return", parameters: [{ index: 1, source: "local", name: "row", path: ["value"] }], resultCodec: scalar },
    ] });
    const all = vi.fn(async (sql: string, values: unknown[]) => sql === "row" ? [{ value: "row-value" }] : [{ value: values[0] }]);
    await expect(executeDatabaseMutationPlan(rowPlan, {}, "sqlite", runner({ all }))).resolves.toBe("row-value");
    expect(all).toHaveBeenLastCalledWith("return", ["row-value"]);

    const valuePlan = base({ resultCodec: scalar, steps: [
      { kind: "sql", location: "value", sql: "value", parameters: [], assign: "local", resultCodec: scalar, resultShape: "value" },
      { kind: "return", location: "return", sql: "return", parameters: [{ index: 1, source: "local", name: "local", path: [] }], resultCodec: scalar },
    ] });
    await expect(executeDatabaseMutationPlan(valuePlan, {}, "sqlite", runner({
      all: vi.fn(async (sql: string, values: unknown[]) => sql === "value" ? [{ value: "scalar-value" }] : [{ value: values[0] }]),
    }))).resolves.toBe("scalar-value");
  });

  it("rejects assignment rows and forged incomplete assignment representations", async () => {
    const noRow = base({ steps: [{ kind: "sql", location: "assign", sql: "select", parameters: [], assign: "x", resultCodec: scalar, resultShape: "value" }] });
    await expect(executeDatabaseMutationPlan(noRow, {}, "sqlite", runner()))
      .rejects.toThrow("Mutation Exact assignment x produced no row");
    for (const step of [
      { kind: "sql", location: "assign", sql: "select", parameters: [], assign: "x", resultShape: "value" },
      { kind: "sql", location: "assign", sql: "select", parameters: [], assign: "x", resultCodec: scalar },
    ] as const) {
      await expect(executeDatabaseMutationPlan(base({ steps: [step as never] }), {}, "sqlite", runner({ all: vi.fn(async () => [{ value: "x" }]) })))
        .rejects.toThrow("has no explicit result representation");
    }

    const plainSql = base({ steps: [{ kind: "sql", location: "plain", sql: "update", parameters: [] }] });
    await expect(executeDatabaseMutationPlan(plainSql, {}, "sqlite", runner({ all: vi.fn(async () => []) }))).resolves.toBeUndefined();

    const objectCodec = { kind: "object" as const, fields: [{ name: "value", codec: scalar }] };
    const jsonValue = base({ resultCodec: scalar, steps: [
      { kind: "sql", location: "json", sql: "json", parameters: [], assign: "object", resultCodec: objectCodec, resultShape: "value" },
      { kind: "return", location: "return", sql: "return", parameters: [{ index: 1, source: "local", name: "object", path: ["value"] }], resultCodec: scalar },
    ] });
    await expect(executeDatabaseMutationPlan(jsonValue, {}, "sqlite", runner({
      all: vi.fn(async (sql: string, values: unknown[]) => sql === "json" ? [{ value: '{"value":"decoded"}' }] : [{ value: values[0] }]),
    }))).resolves.toBe("decoded");

    const numericObject = { kind: "object" as const, fields: [{ name: "count", codec: integer }] };
    const strictJsonValue = base({ steps: [{
      kind: "sql", location: "json", sql: "json", parameters: [], assign: "object",
      resultCodec: numericObject, resultShape: "value",
    }] });
    await expect(executeDatabaseMutationPlan(strictJsonValue, {}, "postgres", runner({
      all: vi.fn(async () => [{ value: { count: "1" } }]),
    }))).rejects.toThrow("Database result at $.count is not integer");
  });

  it("looks up SQLite and PostgreSQL mutations by both public name and source ID and rejects mismatches before transactions", async () => {
    const sqliteExec = vi.fn();
    const sqlite = createSqliteDatabaseAdapter({ client: { exec: sqliteExec, prepare: vi.fn() }, plan: manifest("sqlite") });
    await sqlite.executeMutation("Exact", {});
    await sqlite.executeMutation("mutation.exact", {});
    await expect(sqlite.executeMutation("missing", {})).rejects.toThrow("Unknown database mutation missing");
    expect(sqliteExec.mock.calls.map(([sql]) => sql)).toEqual(["begin immediate", "commit", "begin immediate", "commit"]);

    const query = vi.fn(async (_sql: string, _values?: readonly unknown[]) => ({ rows: [] }));
    const postgres = createPostgresDatabaseAdapter({ client: { query: query as PostgresQueryClient["query"] }, plan: manifest("postgres") });
    await postgres.executeMutation("Exact", {});
    await postgres.executeMutation("mutation.exact", {});
    await expect(postgres.executeMutation("missing", {})).rejects.toThrow("Unknown database mutation missing");
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["begin", "commit", "begin", "commit"]);
  });

  it("keeps arbitrarily nested SQLite work in one transaction and ignores non-callable PostgreSQL release properties", async () => {
    const exec = vi.fn();
    const sqlite = createSqliteDatabaseAdapter({ client: { exec, prepare: vi.fn() }, plan: manifest("sqlite") });
    await sqlite.transaction(async () => sqlite.transaction(async () => sqlite.transaction(async () => "nested")));
    expect(exec.mock.calls.map(([sql]) => sql)).toEqual(["begin immediate", "commit"]);

    const query = vi.fn(async (_sql: string) => ({ rows: [] }));
    const acquired = { query, release: "not callable" };
    const postgres = createPostgresDatabaseAdapter({
      client: { query: query as PostgresQueryClient["query"], connect: async () => acquired as never },
      plan: manifest("postgres"),
    });
    await expect(postgres.transaction(async () => "committed")).resolves.toBe("committed");
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["begin", "commit"]);
  });
});
