import { DatabaseSync } from "node:sqlite";
import { compile } from "@slopmissle/dsl";
import {
  MigrationDriftError,
  MigrationIntegrityError,
  MigrationPlanningError,
  createMigrationSnapshot,
  createMigrationArtifact,
  migrationStatus,
  parseMigrationArtifact,
  parseMigrationSnapshot,
  serializeMigrationArtifact,
  serializeMigrationSnapshot,
  validateMigrationChain,
} from "@slopmissle/migration";
import { emitPostgresMigration } from "@slopmissle/postgres";
import { lowerToRelational, planRelationalMigration, relationalSchemaFingerprint, type RelationalIr } from "@slopmissle/relational";
import { adoptSqliteMigrations, applySqliteMigrations, emitSqliteMigration, sqliteMigrationStatus } from "@slopmissle/sqlite";
import { describe, expect, it } from "vitest";

const source = (fields: string) => `app MigrationExample
entity Restaurant identity "entity.restaurant" {
  ${fields}
}
persistence MainStore identity "persistence.main" {
  stores Restaurant
  consistency transactional
}`;

const empty = (relational: RelationalIr): RelationalIr => ({
  schemaVersion: 1,
  databases: relational.databases.map((database) => ({ ...database, tables: [] })),
});

describe("migration lifecycle", () => {
  it("creates immutable artifacts and applies an ordered SQLite chain transactionally", () => {
    const first = lowerToRelational(compile(source('name: string required identity "field.restaurant.name"')));
    const initialPlan = planRelationalMigration(empty(first), first);
    const initial = createMigrationArtifact({
      sequence: 1,
      name: "Initial schema",
      dialect: "sqlite",
      fromFingerprint: null,
      plan: initialPlan,
      sql: emitSqliteMigration(initialPlan),
    });

    const database = new DatabaseSync(":memory:");
    expect(sqliteMigrationStatus(database, [initial])).toEqual([expect.objectContaining({ id: initial.id, state: "pending" })]);
    expect(applySqliteMigrations(database, [initial])).toEqual([expect.objectContaining({ id: initial.id, state: "applied" })]);
    expect(applySqliteMigrations(database, [initial])).toEqual([expect.objectContaining({ state: "applied" })]);

    const second = lowerToRelational(compile(source(`
      displayName: string required identity "field.restaurant.name"
      nickname: string identity "field.restaurant.nickname"
    `)));
    const secondPlan = planRelationalMigration(first, second);
    const additive = createMigrationArtifact({
      sequence: 2,
      name: "Rename and nickname",
      dialect: "sqlite",
      fromFingerprint: relationalSchemaFingerprint(first),
      plan: secondPlan,
      sql: emitSqliteMigration(secondPlan),
    });
    expect(applySqliteMigrations(database, [initial, additive])).toEqual([
      expect.objectContaining({ id: initial.id, state: "applied" }),
      expect.objectContaining({ id: additive.id, state: "applied" }),
    ]);
    const columns = database.prepare("pragma table_info(restaurant)").all().map((row) => row.name);
    expect(columns).toEqual(expect.arrayContaining(["display_name", "nickname"]));
    expect(columns).not.toContain("name");
    expect(database.prepare("select count(*) as count from slopmissle_app_migrations").get()).toMatchObject({ count: 2 });
    database.prepare("update slopmissle_app_schema_metadata set fingerprint = ?1 where id = 'application'").run("0000000000000000");
    expect(sqliteMigrationStatus(database, [initial, additive])).toContainEqual(expect.objectContaining({ id: "schema_fingerprint", state: "drifted" }));
    database.close();
  });

  it("rejects artifact tampering, unsafe additions, and manual schema changes", () => {
    const before = lowerToRelational(compile(source('name: string required identity "field.restaurant.name"')));
    const unsafe = lowerToRelational(compile(source(`
      name: string required identity "field.restaurant.name"
      active: boolean required identity "field.restaurant.active"
    `)));
    const unsafePlan = planRelationalMigration(before, unsafe);
    expect(() => createMigrationArtifact({
      sequence: 2,
      name: "Unsafe active",
      dialect: "sqlite",
      fromFingerprint: relationalSchemaFingerprint(before),
      plan: unsafePlan,
      sql: emitSqliteMigration(unsafePlan),
    })).toThrow(MigrationPlanningError);
    const reviewed = createMigrationArtifact({
      sequence: 2,
      name: "Reviewed active backfill",
      dialect: "sqlite",
      fromFingerprint: relationalSchemaFingerprint(before),
      plan: unsafePlan,
      sql: `alter table restaurant add column active integer not null default 0;`,
      allowUnsafe: true,
      intent: { id: "migration.active", name: "Reviewed active backfill", fromVersion: 1, toVersion: 2, strategy: "expandContract", additions: [{ entityId: "entity.restaurant", field: "active", required: true }], backfills: [{ entityId: "entity.restaurant", field: "active" }], validationCount: 1 },
    });
    expect(reviewed).toMatchObject({ mode: "manual", intent: { strategy: "expandContract" }, operations: [expect.objectContaining({ kind: "addColumn", safe: false })] });

    const initialPlan = planRelationalMigration(empty(before), before);
    const artifact = createMigrationArtifact({ sequence: 1, name: "Initial", dialect: "postgres", fromFingerprint: null, plan: initialPlan, sql: emitPostgresMigration(initialPlan) });
    expect(artifact.sql).toContain("slopmissle_app_schema_metadata");
    expect(() => parseMigrationArtifact({ ...artifact, sql: `${artifact.sql}\nselect 1;` })).toThrow(MigrationIntegrityError);
  });

  it("explicitly adopts an existing schema without replaying SQL", () => {
    const relational = lowerToRelational(compile(source('name: string required identity "field.restaurant.name"')));
    const plan = planRelationalMigration(empty(relational), relational);
    const artifact = createMigrationArtifact({ sequence: 1, name: "Initial", dialect: "sqlite", fromFingerprint: null, plan, sql: emitSqliteMigration(plan) });
    const database = new DatabaseSync(":memory:");
    database.exec(artifact.sql);
    expect(adoptSqliteMigrations(database, [artifact])).toEqual([expect.objectContaining({ id: artifact.id, state: "applied" })]);
    expect(() => adoptSqliteMigrations(database, [artifact])).toThrow("ledger has been populated");
    database.close();
  });

  it("closes artifact, snapshot, chain, status, slug, and error boundaries", () => {
    const relational = lowerToRelational(compile(source('name: string required identity "field.restaurant.name"')));
    const plan = planRelationalMigration(empty(relational), relational);
    const create = (sequence: number, name: string, fromFingerprint: string | null) => createMigrationArtifact({
      sequence, name, dialect: "sqlite", fromFingerprint, plan, sql: emitSqliteMigration(plan),
    });
    const first = create(1, "InitialSchema", null);
    expect(first.id).toBe("0001_initial_schema");
    expect(JSON.parse(serializeMigrationArtifact(first))).toEqual(first);
    const snapshot = createMigrationSnapshot("sqlite", relational, relationalSchemaFingerprint(relational));
    expect(parseMigrationSnapshot(JSON.parse(serializeMigrationSnapshot(snapshot)))).toEqual(snapshot);

    expect(() => createMigrationArtifact({
      sequence: 2, name: "Reviewed", dialect: "sqlite", fromFingerprint: first.toFingerprint,
      plan, sql: "select 1;", allowUnsafe: true,
    })).toThrow("UNMODELED_MANUAL_MIGRATION");
    expect(() => createMigrationArtifact({
      sequence: 2, name: "Diagnostic", dialect: "sqlite", fromFingerprint: first.toFingerprint,
      plan: { ...plan, diagnostics: [{ code: "BREAKING", message: "requires review", targetId: "entity.restaurant" }] },
      sql: "select 1;",
    })).toThrow("BREAKING: requires review");
    expect(() => create(2, "---", first.toFingerprint)).toThrow("Migration name must contain a letter or number");

    const second = create(2, "Second", first.toFingerprint);
    validateMigrationChain([second, first]);
    expect(() => validateMigrationChain([first, first])).toThrow("Duplicate migration id");
    const sameSequence = create(1, "Other", first.toFingerprint);
    expect(() => validateMigrationChain([first, sameSequence])).toThrow("Migration sequence is not increasing");
    const wrongStart = create(2, "Wrong start", "0".repeat(16));
    expect(() => validateMigrationChain([first, wrongStart])).toThrow("starts at");

    const appliedAt = new Date(0).toISOString();
    expect(migrationStatus([first, second], [
      { id: first.id, checksum: first.checksum, fromFingerprint: null, toFingerprint: first.toFingerprint, appliedAt },
      { id: second.id, checksum: "f".repeat(64), fromFingerprint: second.fromFingerprint, toFingerprint: second.toFingerprint, appliedAt },
      { id: "9999_missing", checksum: "e".repeat(64), fromFingerprint: null, toFingerprint: second.toFingerprint, appliedAt },
    ])).toEqual([
      expect.objectContaining({ id: first.id, state: "applied" }),
      expect.objectContaining({ id: second.id, state: "drifted" }),
      expect.objectContaining({ id: "9999_missing", state: "drifted", expectedChecksum: "missing-artifact" }),
    ]);
    expect(migrationStatus([first, second], [])).toEqual([
      expect.objectContaining({ id: first.id, state: "pending" }),
      expect.objectContaining({ id: second.id, state: "pending" }),
    ]);

    expect(new MigrationPlanningError(["one"])).toMatchObject({ name: "MigrationPlanningError" });
    expect(new MigrationIntegrityError("bad")).toMatchObject({ name: "MigrationIntegrityError" });
    expect(new MigrationDriftError("drift")).toMatchObject({ name: "MigrationDriftError", message: "drift" });
  });
});
