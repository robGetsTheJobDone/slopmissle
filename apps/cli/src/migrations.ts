import { access, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { compileProject } from "@slopmissle/dsl";
import {
  createMigrationArtifact,
  createMigrationSnapshot,
  parseMigrationArtifact,
  parseMigrationSnapshot,
  serializeMigrationArtifact,
  serializeMigrationSnapshot,
  type MigrationArtifact,
} from "@slopmissle/migration";
import { postgresOutboxSchema } from "@slopmissle/outbox-postgres";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { adoptPostgresMigrations, applyPostgresMigrations, createPostgresDatabasePlan, emitPostgresMigration, postgresMigrationStatus } from "@slopmissle/postgres";
import { lowerToRelational, planRelationalMigration, relationalSchemaFingerprint, type RelationalIr } from "@slopmissle/relational";
import { adoptSqliteMigrations, applySqliteMigrations, createSqliteDatabasePlan, emitSqliteMigration, sqliteMigrationStatus } from "@slopmissle/sqlite";
import { Pool } from "pg";

const compileOptionNames = new Set([
  "--sql", "--out", "--typescript", "--ir", "--ui-ir", "--relational", "--test-plan", "--test-suite",
  "--database-plan", "--database-bootstrap", "--extern-sql-bindings", "--assembly",
  "--bootstrap", "--scheduler-sql", "--outbox-sql", "--conformance", "--composition",
  "--lifecycle", "--diagnostics", "--entrypoints", "--codecs", "--client", "--transport",
  "--transport-conformance", "--openapi", "--contract", "--contract-baseline",
  "--contract-report", "--compatibility", "--target", "--app", "--renderer", "--host",
  "--template",
]);
const migrationOptionNames = new Set(["--target", "--dir"]);
const migrationCreateOptionNames = new Set([...migrationOptionNames, "--name", "--manual-sql"]);

export interface ParsedCliArguments {
  mode: "compile" | "migration";
  input?: string;
  migrationCommand?: string;
  options: ReadonlyMap<string, string>;
}

function parseOptions(args: readonly string[], start: number, allowed: ReadonlySet<string>): ReadonlyMap<string, string> {
  const options = new Map<string, string>();
  for (let index = start; index < args.length; index += 2) {
    const name = args[index]!;
    if (!name.startsWith("--")) throw new Error(`Unexpected positional argument: ${name}`);
    if (!allowed.has(name)) throw new Error(`Unknown option: ${name}`);
    if (options.has(name)) throw new Error(`Duplicate option: ${name}`);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Option ${name} requires a value`);
    options.set(name, value);
  }
  return options;
}

export function parseCliArguments(args: readonly string[]): ParsedCliArguments {
  if (args[0] === "migration") {
    const command = args[1];
    const input = args[2];
    if (!command || !input || !["create", "status", "apply", "adopt"].includes(command)) {
      return { mode: "migration", ...(command ? { migrationCommand: command } : {}), ...(input ? { input } : {}), options: new Map() };
    }
    return {
      mode: "migration", migrationCommand: command, input,
      options: parseOptions(args, 3, command === "create" ? migrationCreateOptionNames : migrationOptionNames),
    };
  }
  const input = args[0];
  if (!input) return { mode: "compile", options: new Map() };
  const options = parseOptions(args, 1, compileOptionNames);
  if (options.has("--sql") && options.has("--out")) {
    throw new Error("Options --sql and --out are aliases and cannot be used together");
  }
  return { mode: "compile", input, options };
}

const option = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`Option ${name} requires a value`);
  return value;
};

const exists = async (path: string): Promise<boolean> => {
  try { await access(path); return true; } catch { return false; }
};

function emptyRelational(next: RelationalIr): RelationalIr {
  return { schemaVersion: 1, databases: next.databases.map((database) => ({ ...database, tables: [] })) };
}

async function loadArtifacts(directory: string, dialect: "postgres" | "sqlite"): Promise<MigrationArtifact[]> {
  if (!(await exists(directory))) return [];
  const names = (await readdir(directory)).filter((name) => name.endsWith(".migration.json")).sort();
  const artifacts: MigrationArtifact[] = [];
  for (const name of names) {
    const artifact = parseMigrationArtifact(JSON.parse(await readFile(resolve(directory, name), "utf8")));
    if (artifact.dialect !== dialect) throw new Error(`Migration ${artifact.id} targets ${artifact.dialect}, not ${dialect}`);
    const sql = await readFile(resolve(directory, `${artifact.id}.sql`), "utf8");
    if (sql !== artifact.sql) throw new Error(`Migration ${artifact.id} SQL differs from its checksummed artifact`);
    artifacts.push(artifact);
  }
  return artifacts;
}

async function assertImmutable(path: string, contents: string): Promise<boolean> {
  if (await exists(path)) {
    if (await readFile(path, "utf8") !== contents) throw new Error(`Refusing to overwrite immutable migration artifact ${path}`);
    return false;
  }
  return true;
}

export interface PostgresMigrationCliBackend {
  createPool(connectionString: string): unknown;
  apply(pool: unknown, artifacts: readonly MigrationArtifact[]): Promise<readonly { id: string; state: string }[]>;
  adopt(pool: unknown, artifacts: readonly MigrationArtifact[]): Promise<readonly { id: string; state: string }[]>;
  status(pool: unknown, artifacts: readonly MigrationArtifact[]): Promise<readonly { id: string; state: string }[]>;
  close(pool: unknown): Promise<void>;
}

export function createDefaultPostgresMigrationCliBackend(): PostgresMigrationCliBackend {
  return {
    createPool: (connectionString) => new Pool({ connectionString }),
    apply: applyPostgresMigrations as unknown as PostgresMigrationCliBackend["apply"],
    adopt: adoptPostgresMigrations as unknown as PostgresMigrationCliBackend["adopt"],
    status: postgresMigrationStatus as unknown as PostgresMigrationCliBackend["status"],
    close: (pool) => (pool as Pool).end(),
  };
}

const defaultPostgresBackend = createDefaultPostgresMigrationCliBackend();

export async function runMigrationCli(input: {
  command: string | undefined;
  applicationPath: string | undefined;
  args: readonly string[];
  environment?: Readonly<Record<string, string | undefined>>;
  log?: (message: string) => void;
  setExitCode?: (code: number) => void;
  postgresBackend?: PostgresMigrationCliBackend;
  createTemporaryId?: () => string;
}): Promise<void> {
  const environment = input.environment ?? process.env;
  const log = input.log ?? console.log;
  const setExitCode = input.setExitCode ?? ((code: number) => { process.exitCode = code; });
  if (!input.command || !input.applicationPath || !["create", "status", "apply", "adopt"].includes(input.command)) {
    throw new Error("Usage: slopmissle migration <create|status|apply|adopt> <application.slop> --target <name> [--dir <directory>] [--name <name>]");
  }
  const sourcePath = resolve(input.applicationPath);
  const project = compileProject(await readFile(sourcePath, "utf8"));
  const targetName = option(input.args, "--target");
  const target = targetName ? project.targets.find((candidate) => candidate.name === targetName) : project.targets[0];
  if (!target) throw new Error(targetName ? `Unknown build target: ${targetName}` : "Migration command requires a build target");
  const dialect = target.dialect;
  const directory = resolve(option(input.args, "--dir") ?? resolve(dirname(sourcePath), "migrations", dialect));

  if (input.command === "create") {
    const name = option(input.args, "--name");
    if (!name) throw new Error("migration create requires --name <name>");
    const snapshotPath = resolve(directory, "schema.snapshot.json");
    const next = lowerToRelational(project.application, { persistenceId: target.persistenceId });
    const previousSnapshot = await exists(snapshotPath)
      ? parseMigrationSnapshot(JSON.parse(await readFile(snapshotPath, "utf8")))
      : undefined;
    if (previousSnapshot && previousSnapshot.dialect !== dialect) throw new Error(`Snapshot targets ${previousSnapshot.dialect}, not ${dialect}`);
    if (previousSnapshot && relationalSchemaFingerprint(previousSnapshot.relational) !== previousSnapshot.fingerprint) {
      throw new Error("Migration snapshot fingerprint is invalid; restore it from version control");
    }
    const fromFingerprint = previousSnapshot?.fingerprint ?? null;
    const toFingerprint = relationalSchemaFingerprint(next);
    if (fromFingerprint === toFingerprint) throw new Error("No relational schema changes to migrate");
    const plan = planRelationalMigration(previousSnapshot?.relational ?? emptyRelational(next), next);
    const databasePlan = dialect === "sqlite"
      ? createSqliteDatabasePlan(project.application, next, target.persistenceId)
      : createPostgresDatabasePlan(project.application, next, target.persistenceId);
    const manualSqlPath = option(input.args, "--manual-sql");
    const declaration = project.application.nodes.find((node) => node.kind === "migration" && node.name === name);
    if (manualSqlPath && declaration?.kind !== "migration") {
      throw new Error(`Manual migration ${name} requires a matching 'migration ${name} ...' declaration in the application grammar`);
    }
    const intent = declaration?.kind === "migration" ? {
      id: declaration.id,
      name: declaration.name,
      fromVersion: declaration.fromVersion,
      toVersion: declaration.toVersion,
      strategy: declaration.strategy,
      additions: declaration.additions.map((addition) => ({ entityId: addition.entityId, field: addition.field, required: addition.required })),
      backfills: declaration.backfills.map((backfill) => ({ entityId: backfill.entityId, field: backfill.field })),
      validationCount: declaration.validations.length,
    } : null;
    const fingerprintSql = `create table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '${toFingerprint}') on conflict (id) do update set fingerprint = excluded.fingerprint;\n`;
    const domainSql = manualSqlPath
      ? `${await readFile(resolve(manualSqlPath), "utf8").then((value) => value.trimEnd())}\n\n${fingerprintSql}`
      : dialect === "sqlite" ? emitSqliteMigration(plan) : emitPostgresMigration(plan);
    const infrastructureSql = !previousSnapshot && databasePlan.outbox
      ? dialect === "sqlite" ? sqliteOutboxSchema : postgresOutboxSchema
      : "";
    const sql = infrastructureSql ? `${domainSql}\n${infrastructureSql}` : domainSql;
    const existing = await loadArtifacts(directory, dialect);
    const artifact = createMigrationArtifact({ sequence: (existing.at(-1)?.sequence ?? 0) + 1, name, dialect, fromFingerprint, plan, sql, intent, ...(manualSqlPath ? { allowUnsafe: true } : {}) });
    const artifactSqlPath = resolve(directory, `${artifact.id}.sql`);
    const artifactJsonPath = resolve(directory, `${artifact.id}.migration.json`);
    const artifactJson = serializeMigrationArtifact(artifact);
    const snapshot = serializeMigrationSnapshot(createMigrationSnapshot(dialect, next, toFingerprint));
    const writeSql = await assertImmutable(artifactSqlPath, artifact.sql);
    const writeArtifact = await assertImmutable(artifactJsonPath, artifactJson);
    await mkdir(directory, { recursive: true });
    const staged: Array<{ temporary: string; target: string }> = [];
    try {
      for (const [targetPath, contents, shouldWrite] of [
        [artifactSqlPath, artifact.sql, writeSql],
        [artifactJsonPath, artifactJson, writeArtifact],
        [snapshotPath, snapshot, true],
      ] as const) {
        if (!shouldWrite) continue;
        const temporary = `${targetPath}.${input.createTemporaryId?.() ?? randomUUID()}.tmp`;
        await writeFile(temporary, contents, { flag: "wx" });
        staged.push({ temporary, target: targetPath });
      }
      for (const file of staged) await rename(file.temporary, file.target);
    } catch (error) {
      await Promise.all(staged.map((file) => rm(file.temporary, { force: true })));
      throw error;
    }
    log(`Created migration ${artifact.id}\n- ${resolve(directory, `${artifact.id}.sql`)}\n- ${resolve(directory, `${artifact.id}.migration.json`)}\n- ${snapshotPath}`);
    return;
  }

  const artifacts = await loadArtifacts(directory, dialect);
  if (artifacts.length === 0) throw new Error(`No migration artifacts found in ${directory}`);
  if (dialect === "sqlite") {
    const path = environment.DATABASE_PATH;
    if (!path) throw new Error("SQLite migrations require DATABASE_PATH");
    const database = new DatabaseSync(resolve(path));
    try {
      const result = input.command === "apply"
        ? applySqliteMigrations(database, artifacts)
        : input.command === "adopt"
          ? adoptSqliteMigrations(database, artifacts)
          : sqliteMigrationStatus(database, artifacts);
      for (const entry of result) log(`${entry.state.padEnd(8)} ${entry.id}`);
      if (result.some((entry) => entry.state === "drifted")) setExitCode(2);
    } finally { database.close(); }
    return;
  }

  const connectionString = environment.DATABASE_URL;
  if (!connectionString) throw new Error("PostgreSQL migrations require DATABASE_URL");
  const backend = input.postgresBackend ?? defaultPostgresBackend;
  const pool = backend.createPool(connectionString);
  try {
    const result = input.command === "apply"
      ? await backend.apply(pool, artifacts)
      : input.command === "adopt"
        ? await backend.adopt(pool, artifacts)
        : await backend.status(pool, artifacts);
    for (const entry of result) log(`${entry.state.padEnd(8)} ${entry.id}`);
    if (result.some((entry) => entry.state === "drifted")) setExitCode(2);
  } finally { await backend.close(pool); }
}
