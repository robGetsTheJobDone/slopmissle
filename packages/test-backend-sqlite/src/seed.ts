import type { DatabaseSync } from "node:sqlite";
import type { RelationalIr, RelationalTable } from "@slopmissle/relational";
import { generateValue, type TestObservation, type TestValue } from "@slopmissle/test-harness";
import type { TestFixture, TestPlanIr } from "@slopmissle/test-plan";

export class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

export interface SeededRow {
  readonly table: string;
  readonly key: string | number;
  /** Every column of the row, so a lookup by any field can find it. */
  readonly values: Readonly<Record<string, string | number>>;
}

export interface SeedRequest {
  readonly fixtureId: string;
  readonly count: number;
  readonly seed: string;
  readonly violateInvariantId?: string | undefined;
  readonly fieldValues?: readonly { name: string; value: string | number | boolean | null }[] | undefined;
}

export interface Seeder {
  seed(request: SeedRequest, plan: TestPlanIr): TestObservation;
  /** The rows written so far, oldest first. */
  rows(): readonly SeededRow[];
  /** A value from a seeded row, by primary key or by one of its fields. */
  resolve(entityId: string, occurrence: number, field?: string): string | number | undefined;
  reset(): void;
}

/** The column name relational lowering gives a declared field. */
export function sqlColumnName(field: string): string {
  return field.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

export function tableFor(relational: RelationalIr, entityId: string): RelationalTable | undefined {
  return relational.databases
    .flatMap((database) => database.tables)
    .find((table) => table.sourceNodeId === entityId);
}

/** How a generated value is written to a column. */
function storageValue(value: TestValue): string | number {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

/** A value of the column's storage type, deterministic in the seed. */
function columnValue(column: RelationalTable["columns"][number], seed: string): string | number {
  switch (column.type) {
    case "uuid":
    case "text":
      return generateValue({ kind: "string" }, seed) as string;
    case "integer":
      return generateValue({ kind: "integer" }, seed) as number;
    case "decimal":
      return generateValue({ kind: "decimal" }, seed) as number;
    case "boolean":
      return generateValue({ kind: "boolean" }, seed) ? 1 : 0;
    case "date":
      return generateValue({ kind: "date" }, seed) as string;
    case "timestamp":
      return generateValue({ kind: "timestamp" }, seed) as string;
    case "json":
      return JSON.stringify(generateValue({ kind: "json" }, seed));
  }
}

function constrainedNumber(
  value: string | number,
  table: RelationalTable,
  column: RelationalTable["columns"][number],
): string | number {
  if (typeof value !== "number" || (column.type !== "integer" && column.type !== "decimal")) return value;
  let minimum = Number.NEGATIVE_INFINITY;
  let maximum = Number.POSITIVE_INFINITY;
  for (const check of table.checks) {
    if (check.columnId !== column.id || check.value === undefined) continue;
    const threshold = check.value;
    const spacing = column.type === "integer" ? 1 : Math.max(1, Math.abs(threshold)) * Number.EPSILON;
    if (check.operator === "gt") minimum = Math.max(minimum, column.type === "integer" ? Math.floor(threshold) + 1 : threshold + spacing);
    if (check.operator === "gte") minimum = Math.max(minimum, column.type === "integer" ? Math.ceil(threshold) : threshold);
    if (check.operator === "lt") maximum = Math.min(maximum, column.type === "integer" ? Math.ceil(threshold) - 1 : threshold - spacing);
    if (check.operator === "lte") maximum = Math.min(maximum, column.type === "integer" ? Math.floor(threshold) : threshold);
  }
  return Math.min(maximum, Math.max(minimum, value));
}

export interface SeederOptions {
  readonly relational: RelationalIr;
  /** Entity names, for a message a person can act on. */
  readonly entityNames: ReadonlyMap<string, string>;
  readonly client: () => DatabaseSync | undefined;
  readonly constrainGeneratedValues?: boolean;
}

/**
 * Writes rows a case needs directly, honoring foreign keys.
 *
 * Seeding goes through SQL rather than the application's own operations: a case
 * needs its world to exist before the operation under test runs, and the
 * operation is the thing being tested, so it cannot also be the thing that sets
 * the stage.
 */
export function createSeeder(options: SeederOptions): Seeder {
  const { relational, entityNames } = options;
  const tablesById = new Map(relational.databases
    .flatMap((database) => database.tables)
    .map((table) => [table.id, table]));
  let seeded: SeededRow[] = [];

  const seedRow = (
    table: RelationalTable,
    seed: string,
    violate: { readonly columnId: string; readonly value: number } | undefined,
    fieldValues: ReadonlyMap<string, string | number> = new Map(),
    declared: ReadonlyMap<string, TestFixture["fields"][number]["generator"]> = new Map(),
  ): string | number => {
    const client = options.client();
    if (!client) throw new SeedError("Seeding ran before the database was set up");
    const values = table.columns.map((column): string | number => {
      if (violate?.columnId === column.id) return violate.value;
      const required = fieldValues.get(column.name);
      if (required !== undefined) return required;
      const foreignKey = table.foreignKeys.find((candidate) => candidate.columns.includes(column.id));
      if (!foreignKey) {
        // The fixture knows the field's declared shape, which a storage type
        // alone does not: a json column holding a declared object must be
        // written with that object, not with an arbitrary blob.
        const generator = declared.get(column.name);
        const value = generator
          ? storageValue(generateValue(generator, `${seed}.${column.name}`))
          : columnValue(column, `${seed}.${column.name}`);
        return options.constrainGeneratedValues ? constrainedNumber(value, table, column) : value;
      }
      const existing = seeded.find((row) => row.table === foreignKey.targetTableName);
      if (existing) return existing.key;
      const target = tablesById.get(foreignKey.targetTableId);
      if (!target) throw new SeedError(`Foreign key ${foreignKey.name} targets an unknown table`);
      return seedRow(target, `${seed}.${foreignKey.name}`, undefined);
    });
    client.prepare(
      `insert into ${table.name} (${table.columns.map((column) => column.name).join(", ")}) ` +
      `values (${table.columns.map((_, position) => `?${position + 1}`).join(", ")})`,
    ).run(...values);
    const keyIndex = table.columns.findIndex((column) => column.id === table.primaryKey[0]);
    const key = values[keyIndex] as string | number;
    seeded.push({
      table: table.name,
      key,
      values: Object.fromEntries(table.columns.map((column, index) =>
        [column.name, values[index] as string | number])),
    });
    return key;
  };

  /**
   * The column and value that break a declared invariant.
   *
   * The invariant lowers to a database check, so violating it means writing a
   * value the check rejects and letting the database refuse the row.
   */
  const violationFor = (
    table: RelationalTable,
    invariantId: string,
  ): { readonly columnId: string; readonly value: number } | undefined => {
    const check = table.checks.find((candidate) => candidate.sourceNodeId === invariantId);
    if (!check?.columnId || check.operator === undefined || check.value === undefined) return undefined;
    const breaks: Record<string, number> = {
      gt: check.value,
      gte: check.value - 1,
      lt: check.value,
      lte: check.value + 1,
    };
    return { columnId: check.columnId, value: breaks[check.operator] as number };
  };

  return {
    rows: () => seeded,
    reset: () => {
      seeded = [];
    },
    resolve(entityId, occurrence, field) {
      const table = tableFor(relational, entityId);
      if (!table) return undefined;
      const rows = seeded.filter((row) => row.table === table.name);
      const row = rows[occurrence % Math.max(rows.length, 1)];
      if (!row) return undefined;
      if (field === undefined) return row.key;
      const column = table.columns.find((candidate) => candidate.name === sqlColumnName(field));
      return column ? row.values[column.name] : undefined;
    },
    seed(request, plan) {
      const fixture = plan.fixtures.find((candidate) => candidate.id === request.fixtureId);
      if (!fixture) throw new SeedError(`Plan has no fixture ${request.fixtureId}`);
      const table = tableFor(relational, fixture.entityId);
      if (!table) {
        return {
          allowed: true,
          count: 0,
          error: `Entity ${entityNames.get(fixture.entityId) ?? fixture.entityId} has no table in this persistence`,
        };
      }
      const violation = request.violateInvariantId
        ? violationFor(table, request.violateInvariantId)
        : undefined;
      if (request.violateInvariantId && !violation) {
        throw new SeedError(`Invariant ${request.violateInvariantId} is not enforced by the schema`);
      }
      const message = request.violateInvariantId
        ? fixture.invariants.find((invariant) => invariant.invariantId === request.violateInvariantId)?.message
        : undefined;
      const required = new Map((request.fieldValues ?? []).flatMap((field) =>
        field.value === null ? [] : [[
          sqlColumnName(field.name),
          typeof field.value === "boolean" ? (field.value ? 1 : 0) : field.value,
        ] as const]));
      const declared = new Map(fixture.fields
        .filter((field) => field.sourceNodeId !== undefined)
        .map((field) => [sqlColumnName(field.name), field.generator] as const));
      try {
        for (let index = 0; index < request.count; index += 1) {
          seedRow(table, `${request.seed}.${index}`, violation, required, declared);
        }
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        return { allowed: false, error: violation && message ? message : raw };
      }
      return { allowed: true, count: request.count, persisted: [request.fixtureId] };
    },
  };
}
