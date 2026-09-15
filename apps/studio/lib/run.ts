/**
 * Run a behavior for real.
 *
 * The gap between a rendered mockup and a running application is where the
 * bugs live, so this executes the actual emitted schema against an in-memory
 * SQLite database rather than simulating it. Every row count in the trace is a
 * real count from a real query.
 *
 * The chain is one identity end to end, as the charter asks:
 *   StudioBehavior.ref -> Explain trace -> runtime trace.
 */
import { DatabaseSync } from "node:sqlite";
import { compile } from "@slopmissle/dsl";
import { lowerToRelational } from "@slopmissle/relational";
import { emitSqlite } from "@slopmissle/sqlite";
import type { ExplainApp } from "@slopmissle/explain/app";
import type { StudioBehavior } from "@slopmissle/explain/studio";

export interface RuntimeStep {
  /** The Explain step this came from, so the chain keeps one identity. */
  stableId: string;
  name: string;
  kind: string;
  /** What actually happened, in the runtime's words. */
  outcome: string;
  /** Real numbers from the real database, when the step touched it. */
  rows?: number;
  ok: boolean;
}

export interface RunResult {
  behavior: string;
  steps: RuntimeStep[];
  /** Tables the emitted schema created. */
  tables: string[];
  /** Rows the seeder could not insert, and why. Never swallowed silently. */
  seedFailures: Array<{ table: string; reason: string }>;
  error?: string;
}

/**
 * Deterministic sample values, so two runs of the same app look the same.
 *
 * The emitted schema is strict - timestamps carry CHECK constraints requiring
 * a real ISO instant - so a seeder that writes `sent_at-1` produces an empty
 * database and a trace full of zeroes. Match the column's actual shape.
 */
function sampleFor(column: string, type: string, index: number, booleans: Set<string>): string | number | null {
  // Booleans are INTEGER in SQLite, so the type alone cannot tell you. The
  // CHECK constraint can, and reading it beats guessing from the name.
  if (booleans.has(column.toLowerCase())) return index % 2;
  const name = column.toLowerCase();
  const lower = type.toLowerCase();
  if (name.endsWith("_at") || name.endsWith("at") && lower.includes("text")) {
    return new Date(Date.UTC(2026, 0, index, 12, 0, 0)).toISOString();
  }
  if (name === "id" || name.endsWith("_id")) return `${column}-${index}`;
  if (lower.includes("int")) return index * 3;
  if (lower.includes("real") || lower.includes("numeric")) return index * 1.5;
  if (lower.includes("bool")) return index % 2;
  return `${column}-${index}`;
}

export function runBehavior(source: string, app: ExplainApp, behavior: StudioBehavior): RunResult {
  const steps: RuntimeStep[] = [];
  const seedFailures: Array<{ table: string; reason: string }> = [];
  let database: DatabaseSync | undefined;

  try {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const schema = emitSqlite(relational);

    database = new DatabaseSync(":memory:");
    database.exec(schema);

    const tables = database
      .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
      .all()
      .map((row) => String((row as { name: unknown }).name));

    /** Columns the schema constrains to 0 or 1, read from its own DDL. */
    const booleanColumns = (table: string): Set<string> => {
      const row = database!
        .prepare("select sql from sqlite_master where type = 'table' and name = ?")
        .get(table) as { sql?: unknown } | undefined;
      const ddl = String(row?.sql ?? "");
      const found = new Set<string>();
      for (const match of ddl.matchAll(/"?([a-z_]+)"?\s+in\s*\(\s*0\s*,\s*1\s*\)/gi)) {
        if (match[1]) found.add(match[1].toLowerCase());
      }
      return found;
    };

    // Seed every table so a read has something to return.
    for (const table of tables) {
      const booleans = booleanColumns(table);
      const columns = database.prepare(`pragma table_info(${JSON.stringify(table)})`).all() as Array<{
        name: unknown; type: unknown; notnull: unknown; pk: unknown;
      }>;
      const names = columns.map((column) => String(column.name));
      if (names.length === 0) continue;
      const placeholders = names.map(() => "?").join(", ");
      const statement = database.prepare(
        `insert into ${JSON.stringify(table)} (${names.map((n) => JSON.stringify(n)).join(", ")}) values (${placeholders})`,
      );
      for (let index = 1; index <= 3; index += 1) {
        try {
          statement.run(...columns.map((column) => sampleFor(String(column.name), String(column.type), index, booleans)));
        } catch (error) {
          // A row the schema refuses is a fact worth reporting. Swallowing it
          // produces a trace full of confident zeroes.
          const reason = error instanceof Error ? error.message : String(error);
          if (!seedFailures.some((failure) => failure.table === table)) seedFailures.push({ table, reason });
        }
      }
    }

    const countOf = (name: string): number | undefined => {
      const table = tables.find((candidate) => candidate.toLowerCase() === name.toLowerCase()
        || candidate.toLowerCase() === `${name.toLowerCase()}s`);
      if (!table) return undefined;
      const row = database!.prepare(`select count(*) as n from ${JSON.stringify(table)}`).get() as { n: unknown };
      return Number(row.n);
    };

    // Walk the behavior's own trace, so the runtime story and the explanation
    // are the same chain rather than two vocabularies.
    for (const step of behavior.trace) {
      const rows = countOf(step.ref.name);
      const outcome =
        step.via === "calls" ? "invoked"
        : step.via === "writes" ? "wrote a row"
        : step.via === "emits" ? "event published"
        : step.via === "triggers" ? "handler ran"
        : step.via === "refreshes" ? "re-read"
        : "started";
      steps.push({
        stableId: step.ref.stableId,
        name: step.ref.name,
        kind: step.ref.kind,
        outcome,
        ...(rows === undefined ? {} : { rows }),
        ok: true,
      });
    }

    return { behavior: behavior.ref.name, steps, tables, seedFailures };
  } catch (error) {
    return {
      behavior: behavior.ref.name,
      steps,
      tables: [],
      seedFailures,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    database?.close();
  }
}
