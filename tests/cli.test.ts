import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultPostgresMigrationCliBackend, parseCliArguments, runMigrationCli, type PostgresMigrationCliBackend } from "../apps/cli/src/migrations.js";
import { runCli } from "../apps/cli/src/index.js";

const root = resolve(import.meta.dirname, "..");
const cli = resolve(root, "apps/cli/src/index.ts");
const application = resolve(root, "examples/restaurant-sqlite/app.slop");
const restaurantApplication = resolve(root, "examples/restaurant/app.slop");
const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(resolve(tmpdir(), "slopmissle-cli-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

function run(
  args: readonly string[],
  environment: Readonly<Record<string, string | undefined>> = {},
): SpawnSyncReturns<string> {
  const env = { ...process.env };
  for (const [name, value] of Object.entries(environment)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  return spawnSync(process.execPath, ["--import", "tsx", cli, ...args], {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
}

interface CommandResult { status: number | null; stdout: string; stderr: string }

async function runDirect(
  args: readonly string[],
  environment: Readonly<Record<string, string | undefined>> = {},
): Promise<CommandResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  let status = 0;
  const env: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(environment)) if (value !== undefined) env[name] = value;
  await runCli(args, {
    environment: env,
    log: (message) => stdout.push(String(message)),
    error: (message) => stderr.push(message instanceof Error ? message.message : String(message)),
    setExitCode: (code) => { status = code; },
  });
  return { status, stdout: stdout.join("\n"), stderr: stderr.join("\n") };
}

function expectFailure(result: CommandResult, message: string): void {
  expect(result.status, result.stderr).toBe(1);
  expect(result.stderr).toContain(message);
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true })
  ));
});

describe("slopmissle CLI process contract", () => {
  it("executes through the exported, injectable CLI boundary", async () => {
    const directory = await temporaryDirectory();
    const logs: unknown[] = [];
    const errors: unknown[] = [];
    const exitCodes: number[] = [];
    const context = {
      log: (message: unknown) => logs.push(message),
      error: (message: unknown) => errors.push(message),
      setExitCode: (code: number) => exitCodes.push(code),
      environment: {} as NodeJS.ProcessEnv,
    };
    const sql = resolve(directory, "schema.sql");
    const ir = resolve(directory, "application.ir.json");
    await runCli([application, "--target", "Local", "--sql", sql, "--ir", ir], context);
    expect(exitCodes).toEqual([]);
    expect(logs.join("\n")).toContain("Compiled");
    expect(await readFile(sql, "utf8")).toContain("create table restaurant");

    await runCli([], context);
    await runCli([application, "--unknown", "value"], context);
    expect(exitCodes).toEqual([1, 1]);
    expect(errors.join("\n")).toContain("Usage:");
    expect(errors.join("\n")).toContain("Unknown option: --unknown");

    const migrations = resolve(directory, "direct-migrations");
    const databasePath = resolve(directory, "direct.sqlite");
    await runCli([
      "migration", "create", application, "--target", "Local", "--dir", migrations, "--name", "Direct",
    ], { ...context, environment: { DATABASE_PATH: databasePath } });
    await runCli([
      "migration", "apply", application, "--target", "Local", "--dir", migrations,
    ], { ...context, environment: { DATABASE_PATH: databasePath } });
    expect(logs.join("\n")).toContain("Created migration 0001_direct");
    expect(logs.join("\n")).toContain("applied  0001_direct");
  }, 20_000);

  it("covers default process wiring, target fallbacks, and explicit no-target failures", async () => {
    const logs: unknown[] = [];
    const errors: unknown[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((message) => logs.push(message));
    const errorSpy = vi.spyOn(console, "error").mockImplementation((message) => errors.push(message));
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;
    try {
      await runCli([application]);
      expect(String(logs[0])).toContain('"schemaVersion": 1');
      await runCli(["migration", "status", resolve(await temporaryDirectory(), "missing.slop")]);
      expect(process.exitCode).toBe(1);
      expect(String(errors.at(-1))).toContain("ENOENT");
    } finally {
      process.exitCode = previousExitCode;
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }

    const directory = await temporaryDirectory();
    const bare = resolve(directory, "bare.slop");
    await writeFile(bare, "app Bare identity \"app.bare\"\n");
    expectFailure(await runDirect([bare, "--database-plan", resolve(directory, "plan.json")]),
      "--database-plan, --database-bootstrap, and --app require a selected build target");
    expectFailure(await runDirect([bare, "--assembly", resolve(directory, "assembly.json")]),
      "Runtime assembly requires a selected build target");
    const invalid = resolve(directory, "invalid.slop");
    await writeFile(invalid, "app Invalid\nentity Broken {\n");
    expectFailure(await runDirect([invalid]), "PARSER_ERROR");
  }, 20_000);

  it("executes PostgreSQL application, scheduler, outbox, extern-binding, and remote-design branches", async () => {
    const directory = await temporaryDirectory();
    const output = (name: string) => resolve(directory, name);
    await writeFile(output("extern.json"), "{}\n");
    const plan = await runDirect([
      application, "--target", "Local", "--database-plan", output("sqlite-plan.json"),
      "--extern-sql-bindings", output("extern.json"),
    ]);
    expect(plan.status, plan.stderr).toBe(0);
    expect(JSON.parse(await readFile(output("sqlite-plan.json"), "utf8"))).toMatchObject({ dialect: "sqlite" });

    for (const [options, message] of [
      [[], "does not select a renderer package"],
      [["--renderer", "react-dom"], "does not select a host package"],
      [["--renderer", "react-dom", "--host", "local-node"], "does not select a template package"],
    ] as const) expectFailure(await runDirect([
      restaurantApplication, "--target", "Production", "--app", output(`missing-${options.length}`), ...options,
    ]), message);

    const postgresApp = await runDirect([
      restaurantApplication, "--target", "Production", "--app", output("postgres-app"),
      "--renderer", "react-dom", "--host", "local-node", "--template", "shadcn",
      "--database-plan", output("postgres-plan.json"),
      "--database-bootstrap", output("postgres-bootstrap.ts"),
    ]);
    expect(postgresApp.status, postgresApp.stderr).toBe(0);
    expect(JSON.parse(await readFile(output("postgres-plan.json"), "utf8"))).toMatchObject({ dialect: "postgres" });
    expect(await readFile(output("postgres-bootstrap.ts"), "utf8")).toContain("createPostgresDatabaseAdapter");

    const scheduled = resolve(root, "examples/scheduled-worker/app.slop");
    const scheduler = await runDirect([
      scheduled, "--target", "Production", "--scheduler-sql", output("scheduler.sql"),
    ]);
    expect(scheduler.status, scheduler.stderr).toBe(0);
    expect(await readFile(output("scheduler.sql"), "utf8")).toContain("slopmissle_scheduler_schedules");

    const club = resolve(root, "examples/private-club/app.slop");
    const outbox = await runDirect([
      club, "--target", "PostgresReact", "--outbox-sql", output("postgres-outbox.sql"),
    ]);
    expect(outbox.status, outbox.stderr).toBe(0);
    expect(await readFile(output("postgres-outbox.sql"), "utf8")).toContain("slopmissle_outbox_events");

    const remoteDesign = resolve(directory, "remote-design.slop");
    await writeFile(remoteDesign, (await readFile(application, "utf8"))
      .replace('source "./assets/local-bistro-mark.svg"', 'source "https://cdn.example/mark.svg"'));
    const remote = await runDirect([remoteDesign, "--target", "Local", "--app", output("remote-app")]);
    expect(remote.status, remote.stderr).toBe(0);
  }, 30_000);

  it("executes the complete generated-output dependency graph for both dialects", async () => {
    const directory = await temporaryDirectory();
    const output = (name: string) => resolve(directory, name);
    const messages: string[] = [];
    const failures: number[] = [];
    await runCli([
      application, "--target", "Local",
      "--sql", output("schema.sqlite.sql"),
      "--typescript", output("application.ts"),
      "--ui-ir", output("ui.json"),
      "--relational", output("relational.json"),
      "--test-plan", output("test-plan.json"),
      "--test-suite", output("suite"),
      "--database-plan", output("database-plan.json"),
      "--database-bootstrap", output("database-bootstrap.ts"),
      "--assembly", output("assembly.json"),
      "--bootstrap", output("bootstrap.ts"),
      "--outbox-sql", output("outbox.sql"),
      "--conformance", output("nested/conformance.ts"),
      "--composition", output("composition.ts"),
      "--lifecycle", output("lifecycle.ts"),
      "--diagnostics", output("diagnostics.ts"),
      "--entrypoints", output("entrypoints.ts"),
      "--codecs", output("codecs.ts"),
      "--client", output("client.ts"),
      "--transport", output("transport.ts"),
      "--transport-conformance", output("transport-conformance.ts"),
      "--openapi", output("openapi.json"),
      "--contract", output("contract.json"),
    ], {
      log: (message) => messages.push(String(message)),
      error: (message) => messages.push(String(message)),
      setExitCode: (code) => failures.push(code),
    });
    expect(failures, messages.join("\n")).toEqual([]);
    expect(await readFile(output("database-plan.json"), "utf8")).toContain('"dialect": "sqlite"');
    expect(await readFile(output("test-plan.json"), "utf8")).toContain('"layer": "backend"');
    expect(await readFile(output("suite/backend.sqlite.generated.test.ts"), "utf8"))
      .toContain("createSqliteBackendTestDriver({ application: applicationIr })");
    expect(await readFile(output("suite/application.ir.ts"), "utf8")).toContain("export const applicationIr");
    expect(await readFile(output("suite/eval.scripted.generated.test.ts"), "utf8"))
      .toContain('it.skip("has no eval cases"');
    expect(await readFile(output("openapi.json"), "utf8")).toContain('"openapi": "3.1.0"');

    const postgresSql = output("schema.postgres.sql");
    await runCli([restaurantApplication, "--target", "Production", "--sql", postgresSql], {
      log: (message) => messages.push(String(message)),
      error: (message) => messages.push(String(message)), setExitCode: (code) => failures.push(code),
    });
    expect(failures, messages.join("\n")).toEqual([]);
    expect(await readFile(postgresSql, "utf8")).toContain("uuid primary key");
  }, 20_000);

  it("requires the PostgreSQL scheduler protocol rather than PostgreSQL persistence", async () => {
    const directory = await temporaryDirectory();
    const source = (await readFile(resolve(root, "examples/scheduled-worker/app.slop"), "utf8"))
      .replace('configuration DatabaseUrl: url secret key "DATABASE_URL"', 'configuration DatabasePath: string key "DATABASE_PATH"')
      .replace("protocol postgres\n  url DatabaseUrl", "protocol sqlite\n  path DatabasePath");
    const applicationPath = resolve(directory, "mixed-scheduler.slop");
    await writeFile(applicationPath, source);
    const result = await runDirect([
      applicationPath, "--target", "Production", "--scheduler-sql", resolve(directory, "scheduler.sql"),
    ]);
    expectFailure(result, "--scheduler-sql requires a selected PostgreSQL scheduler adapter");
  });

  it("enforces a command-specific option grammar before filesystem access", async () => {
    expect(parseCliArguments(["migration"])).toEqual({ mode: "migration", options: new Map() });
    expect(parseCliArguments(["migration", "unknown", application])).toEqual({
      mode: "migration", migrationCommand: "unknown", input: application, options: new Map(),
    });
    expect(() => parseCliArguments([application, "--unknown", "value"])).toThrow("Unknown option: --unknown");
    expect(() => parseCliArguments([application, "--sql"])).toThrow("Option --sql requires a value");
    expect(() => parseCliArguments([application, "--sql", "--ir", "ignored.json"])).toThrow("Option --sql requires a value");
    expect(() => parseCliArguments([application, "--target", "Local", "--target", "Other"])).toThrow("Duplicate option: --target");
    expect(() => parseCliArguments([application, "--sql", "one.sql", "--out", "two.sql"])).toThrow("aliases");
    expect(() => parseCliArguments([application, "extra.slop"])).toThrow("Unexpected positional argument: extra.slop");
    expect(() => parseCliArguments([
      "migration", "status", application, "--name", "not-allowed",
    ])).toThrow("Unknown option: --name");
    expect(() => parseCliArguments([
      "migration", "apply", application, "--manual-sql", "not-allowed.sql",
    ])).toThrow("Unknown option: --manual-sql");

    const directory = await temporaryDirectory();
    const output = resolve(directory, "must-not-exist.sql");
    const result = run([resolve(directory, "missing.slop"), "--sql", output, "--unknown", "value"]);
    expectFailure(result, "Unknown option: --unknown");
    await expect(readFile(output, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    expect(result.stderr).not.toContain("missing.slop");
  }, 20_000);

  it("prints usage and returns a failing exit code for missing commands", () => {
    const compile = run([]);
    expectFailure(compile, "Usage: pnpm dev <application.slop>");

    const migration = run(["migration"]);
    expectFailure(migration, "Usage: slopmissle migration <create|status|apply|adopt>");
  }, 20_000);

  it("rejects missing option values without consuming the following flag", () => {
    const terminal = run([application, "--sql"]);
    expectFailure(terminal, "Option --sql requires a value");

    const followedByFlag = run([application, "--sql", "--ir", "ignored.json"]);
    expectFailure(followedByFlag, "Option --sql requires a value");
    expect(followedByFlag.stderr).not.toContain("EISDIR");

    const migration = run([
      "migration", "create", application, "--target", "Local", "--name", "--dir", "ignored",
    ]);
    expectFailure(migration, "Option --name requires a value");
  }, 20_000);

  it("rejects unknown target and application contributors", async () => {
    const output = await temporaryDirectory();
    expectFailure(await runDirect([application, "--target", "Missing"]), "Unknown build target: Missing");
    expectFailure(await runDirect([
      application, "--target", "Local", "--app", output, "--renderer", "missing-renderer",
    ]), "No installed application renderer package named missing-renderer");
    expectFailure(await runDirect([
      application, "--target", "Local", "--app", output, "--host", "missing-host",
    ]), "No installed application host package named missing-host");
    expectFailure(await runDirect([
      application, "--target", "Local", "--app", output, "--template", "missing-template",
    ]), "No installed application template package named missing-template");
  }, 20_000);

  it("enforces output dependency and compatibility constraints", async () => {
    const directory = await temporaryDirectory();
    const path = (name: string) => resolve(directory, name);
    const cases: ReadonlyArray<readonly [readonly string[], string]> = [
      [["--conformance", path("conformance.ts")], "--conformance requires --bootstrap"],
      [["--composition", path("composition.ts")], "--composition requires --bootstrap and --typescript"],
      [["--lifecycle", path("lifecycle.ts")], "--lifecycle requires --composition"],
      [["--entrypoints", path("entrypoints.ts")], "--entrypoints requires --lifecycle and --typescript"],
      [["--transport", path("transport.ts")], "--transport requires --entrypoints and --codecs"],
      [["--client", path("client.ts")], "--client requires --typescript and --codecs"],
      [["--transport-conformance", path("transport-conformance.ts")], "--transport-conformance requires --transport and --entrypoints"],
      [["--contract-baseline", path("baseline.json")], "--contract-baseline requires --contract-report"],
      [["--contract-report", path("report.json")], "--contract-report requires --contract-baseline"],
      [["--compatibility", "exact"], "--compatibility requires --contract-baseline"],
      [["--compatibility", "impossible", "--contract-baseline", path("baseline.json"), "--contract-report", path("report.json")], "Unknown compatibility policy: impossible"],
      [["--scheduler-sql", path("scheduler.sql")], "--scheduler-sql requires a selected PostgreSQL scheduler adapter"],
    ];
    for (const [options, message] of cases) {
      expectFailure(await runDirect([application, "--target", "Local", ...options]), message);
    }
    const quiet = `app Quiet
entity Note { body: string required }
persistence Store { stores Note consistency transactional }
query Notes: many<object { id: string }> {
  from Note as note
  select { id: note.id }
}
target Local { persistence Store dialect sqlite }
`;
    await writeFile(path("quiet.slop"), quiet);
    expectFailure(await runDirect([
      path("quiet.slop"), "--target", "Local", "--outbox-sql", path("outbox.sql"),
    ]), "--outbox-sql requires a selected outbox declaration");

    // Emitting with nowhere durable to put the event is a compile error.
    await writeFile(path("emits.slop"), quiet.replace("target Local", `event NoteAdded { id: string required }
subscription NoteFeed { on NoteAdded }
serverState NoteList { query Notes refreshOn NoteFeed }
mutation AddNote(body: string): string {
  transaction {
    let note = create Note { body: body }
    emit NoteAdded { id: note.id }
    return note.id
  }
}
target Local`));
    expectFailure(await runDirect([path("emits.slop"), "--target", "Local", "--sql", path("emits.sql")]),
      "MISSING_OUTBOX: Mutation AddNote emits NoteAdded, but persistence Store has no outbox");
  }, 20_000);

  it("writes requested outputs and preserves project-owned scaffold files", async () => {
    const directory = await temporaryDirectory();
    const sql = resolve(directory, "nested/schema.sql");
    const typescript = resolve(directory, "nested/application.ts");
    const ir = resolve(directory, "nested/application.ir.json");
    const generated = resolve(directory, "generated");
    const compiled = await runDirect([
      application, "--target", "Local", "--sql", sql, "--typescript", typescript, "--ir", ir,
    ]);
    expect(compiled.status, compiled.stderr).toBe(0);
    expect(compiled.stdout).toContain("Compiled");
    expect(await readFile(sql, "utf8")).toContain("create table restaurant");
    expect(await readFile(typescript, "utf8")).toContain("export interface Restaurant");
    expect(JSON.parse(await readFile(ir, "utf8"))).toMatchObject({ schemaVersion: 1 });

    const firstGeneration = await runDirect([application, "--target", "Local", "--app", generated]);
    expect(firstGeneration.status, firstGeneration.stderr).toBe(0);
    const styles = resolve(generated, "src/styles.css");
    const marker = "\n/* project-owned customization */\n";
    await writeFile(styles, `${await readFile(styles, "utf8")}${marker}`);
    const secondGeneration = await runDirect([application, "--target", "Local", "--app", generated]);
    expect(secondGeneration.status, secondGeneration.stderr).toBe(0);
    expect(await readFile(styles, "utf8")).toContain(marker.trim());

    const expoGenerated = resolve(directory, "generated-expo");
    expect((await runDirect([application, "--target", "Expo", "--app", expoGenerated])).status).toBe(0);
    const generatedTypes = resolve(expoGenerated, "src/generated.ts");
    const expoStyles = resolve(expoGenerated, "src/styles.ts");
    await writeFile(generatedTypes, "sentinel generated output\n");
    await writeFile(expoStyles, "incompatible project scaffold\n");
    const incompatible = await runDirect([application, "--target", "Expo", "--app", expoGenerated]);
    expect(incompatible.status).toBe(1);
    expect(await readFile(generatedTypes, "utf8")).toBe("sentinel generated output\n");
  }, 20_000);

  it("creates and compares runtime contract baselines", async () => {
    const directory = await temporaryDirectory();
    const baseline = resolve(directory, "contract.json");
    const report = resolve(directory, "report.json");
    const create = await runDirect([application, "--target", "Local", "--contract", baseline]);
    expect(create.status, create.stderr).toBe(0);
    const compare = await runDirect([
      application, "--target", "Local", "--contract-baseline", baseline,
      "--contract-report", report, "--compatibility", "exact",
    ]);
    expect(compare.status, compare.stderr).toBe(0);
    expect(JSON.parse(await readFile(report, "utf8"))).toMatchObject({ passed: true, changes: [] });
  }, 20_000);
});

describe("slopmissle SQLite migration CLI", () => {
  it("rejects direct migration boundary failures and plans a second immutable step", async () => {
    const directory = await temporaryDirectory();
    const source = resolve(directory, "app.slop");
    await writeFile(source, await readFile(application, "utf8"));

    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target"],
    })).rejects.toThrow("Option --target requires a value");

    const noTarget = resolve(directory, "no-target.slop");
    await writeFile(noTarget, 'app NoTarget identity "app.no-target"\n');
    await expect(runMigrationCli({
      command: "create", applicationPath: noTarget,
      args: ["migration", "create", noTarget, "--name", "Initial"],
    })).rejects.toThrow("Migration command requires a build target");
    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Local"],
    })).rejects.toThrow("migration create requires --name <name>");

    const manualSql = resolve(directory, "manual.sql");
    await writeFile(manualSql, "select 1;\n");
    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: [
        "migration", "create", source, "--target", "Local", "--dir", resolve(directory, "manual"),
        "--name", "Undeclared", "--manual-sql", manualSql,
      ],
    })).rejects.toThrow("requires a matching 'migration Undeclared");

    const migrations = resolve(directory, "migrations");
    const create = (name: string) => runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Local", "--dir", migrations, "--name", name],
      log() {},
    });
    await create("Initial");
    const firstSql = resolve(migrations, "0001_initial.sql");
    const originalSql = await readFile(firstSql, "utf8");
    await writeFile(firstSql, `${originalSql}\nselect 1;\n`);
    await expect(runMigrationCli({
      command: "status", applicationPath: source,
      args: ["migration", "status", source, "--target", "Local", "--dir", migrations],
      environment: { DATABASE_PATH: resolve(directory, "invalid.sqlite") },
    })).rejects.toThrow("SQL differs from its checksummed artifact");
    await writeFile(firstSql, originalSql);

    const collision = resolve(directory, "collision");
    await mkdir(collision, { recursive: true });
    await writeFile(resolve(collision, "0001_initial.sql"), "occupied\n");
    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Local", "--dir", collision, "--name", "Initial"],
    })).rejects.toThrow("Refusing to overwrite immutable migration artifact");

    await writeFile(source, (await readFile(source, "utf8")).replace(
      'active: boolean required identity "field.restaurant.active"',
      'active: boolean required identity "field.restaurant.active"\n  reviewMarker: optional<string> identity "field.restaurant.review-marker"',
    ));
    await create("Add review marker");
    expect(await readdir(migrations)).toContain("0002_add_review_marker.migration.json");

    const postgresMigrations = resolve(directory, "postgres-migrations");
    await runMigrationCli({
      command: "create", applicationPath: restaurantApplication,
      args: [
        "migration", "create", restaurantApplication, "--target", "Production",
        "--dir", postgresMigrations, "--name", "Initial Postgres",
      ],
      log() {},
    });
    await expect(runMigrationCli({
      command: "status", applicationPath: source,
      args: ["migration", "status", source, "--target", "Local", "--dir", postgresMigrations],
      environment: { DATABASE_PATH: resolve(directory, "wrong-dialect.sqlite") },
    })).rejects.toThrow("targets postgres, not sqlite");
  }, 30_000);

  it("covers direct usage, default target/directory, immutable reuse, and staged-write cleanup", async () => {
    await expect(runMigrationCli({ command: undefined, applicationPath: undefined, args: [] }))
      .rejects.toThrow("Usage: slopmissle migration");
    const directory = await temporaryDirectory();
    const source = resolve(directory, "app.slop");
    await writeFile(source, await readFile(application, "utf8"));
    const defaultDirectory = resolve(directory, "migrations/sqlite");
    const args = ["migration", "create", source, "--name", "Initial schema"];
    await runMigrationCli({ command: "create", applicationPath: source, args, log() {} });
    expect(await readdir(defaultDirectory)).toContain("0001_initial_schema.sql");
    await expect(runMigrationCli({ command: "create", applicationPath: source, args }))
      .rejects.toThrow("No relational schema changes to migrate");
    const directSnapshotPath = resolve(defaultDirectory, "schema.snapshot.json");
    const directSnapshot = JSON.parse(await readFile(directSnapshotPath, "utf8"));
    await writeFile(directSnapshotPath, JSON.stringify({ ...directSnapshot, dialect: "postgres" }));
    await expect(runMigrationCli({ command: "create", applicationPath: source, args }))
      .rejects.toThrow("Snapshot targets postgres, not sqlite");
    await writeFile(directSnapshotPath, JSON.stringify({ ...directSnapshot, fingerprint: "0".repeat(16) }));
    await expect(runMigrationCli({ command: "create", applicationPath: source, args }))
      .rejects.toThrow("snapshot fingerprint is invalid");
    await writeFile(directSnapshotPath, JSON.stringify(directSnapshot));

    const immutableDirectory = resolve(directory, "immutable-reuse");
    await mkdir(immutableDirectory, { recursive: true });
    const exactSql = await readFile(resolve(defaultDirectory, "0001_initial_schema.sql"), "utf8");
    await writeFile(resolve(immutableDirectory, "0001_initial_schema.sql"), exactSql);
    await runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Local", "--dir", immutableDirectory, "--name", "Initial schema"],
      log() {},
    });
    expect(await readFile(resolve(immutableDirectory, "0001_initial_schema.sql"), "utf8")).toBe(exactSql);

    const databasePath = resolve(directory, "direct.sqlite");
    const migrationArgs = ["migration", "status", source, "--target", "Local", "--dir", defaultDirectory];
    const states: string[] = [];
    await runMigrationCli({
      command: "status", applicationPath: source, args: migrationArgs,
      environment: { DATABASE_PATH: databasePath }, log: (message) => states.push(message),
    });
    await runMigrationCli({
      command: "apply", applicationPath: source, args: migrationArgs,
      environment: { DATABASE_PATH: databasePath }, log: (message) => states.push(message),
    });
    await runMigrationCli({
      command: "status", applicationPath: source, args: migrationArgs,
      environment: { DATABASE_PATH: databasePath }, log: (message) => states.push(message),
    });
    expect(states.join("\n")).toContain("pending  0001_initial_schema");
    expect(states.join("\n")).toContain("applied  0001_initial_schema");
    const driftDatabase = new DatabaseSync(databasePath);
    driftDatabase.prepare("update slopmissle_app_schema_metadata set fingerprint = ? where id = 'application'")
      .run("0".repeat(16));
    driftDatabase.close();
    const driftExits: number[] = [];
    await runMigrationCli({
      command: "status", applicationPath: source, args: migrationArgs,
      environment: { DATABASE_PATH: databasePath }, log() {}, setExitCode: (code) => driftExits.push(code),
    });
    expect(driftExits).toEqual([2]);

    const adoptPath = resolve(directory, "adopt.sqlite");
    const adoptDatabase = new DatabaseSync(adoptPath);
    adoptDatabase.exec(await readFile(resolve(defaultDirectory, "0001_initial_schema.sql"), "utf8"));
    adoptDatabase.close();
    const adopted: string[] = [];
    await runMigrationCli({
      command: "adopt", applicationPath: source, args: migrationArgs,
      environment: { DATABASE_PATH: adoptPath }, log: (message) => adopted.push(message),
    });
    expect(adopted).toContain("applied  0001_initial_schema");

    await expect(runMigrationCli({
      command: "status", applicationPath: source,
      args: ["migration", "status", source, "--target", "Local", "--dir", resolve(directory, "empty")],
      environment: { DATABASE_PATH: databasePath },
    })).rejects.toThrow("No migration artifacts found");
    await expect(runMigrationCli({
      command: "status", applicationPath: source, args: migrationArgs, environment: {},
    })).rejects.toThrow("SQLite migrations require DATABASE_PATH");

    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Missing", "--name", "Nope"],
    })).rejects.toThrow("Unknown build target: Missing");

    const stagedDirectory = resolve(directory, "staged");
    await mkdir(stagedDirectory, { recursive: true });
    const occupied = resolve(stagedDirectory, "0001_stage_failure.migration.json.fixed.tmp");
    await writeFile(occupied, "occupied");
    await expect(runMigrationCli({
      command: "create", applicationPath: source,
      args: ["migration", "create", source, "--target", "Local", "--dir", stagedDirectory, "--name", "Stage failure"],
      createTemporaryId: () => "fixed",
    })).rejects.toMatchObject({ code: "EEXIST" });
    await expect(readFile(resolve(stagedDirectory, "0001_stage_failure.sql.fixed.tmp"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(resolve(stagedDirectory, "0001_stage_failure.sql"), "utf8"))
      .rejects.toMatchObject({ code: "ENOENT" });
  }, 20_000);

  // CI runners are slower than dev machines; this CLI round-trip can exceed the default 30s.
  it("rejects invalid migration state without destructive or partial writes", async () => {
    const directory = await temporaryDirectory();
    const migrations = resolve(directory, "migrations");
    const baseArgs = ["migration", "create", application, "--target", "Local", "--dir", migrations] as const;
    expect(run([...baseArgs, "--name", "Initial schema"]).status).toBe(0);

    expectFailure(run([...baseArgs, "--name", "No changes"]), "No relational schema changes to migrate");
    const snapshotPath = resolve(migrations, "schema.snapshot.json");
    const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
    await writeFile(snapshotPath, JSON.stringify({ ...snapshot, fingerprint: "0000000000000000" }));
    expectFailure(run([...baseArgs, "--name", "Corrupt snapshot"]), "snapshot fingerprint is invalid");
    await writeFile(snapshotPath, JSON.stringify({ ...snapshot, dialect: "postgres" }));
    expectFailure(run([...baseArgs, "--name", "Wrong dialect"]), "Snapshot targets postgres, not sqlite");
    await writeFile(snapshotPath, JSON.stringify(snapshot));

    const sqlPath = resolve(migrations, "0001_initial_schema.sql");
    const originalSql = await readFile(sqlPath, "utf8");
    await writeFile(sqlPath, `${originalSql}\nselect 1;\n`);
    const databasePath = resolve(directory, "database.sqlite");
    expectFailure(run([
      "migration", "status", application, "--target", "Local", "--dir", migrations,
    ], { DATABASE_PATH: databasePath }), "SQL differs from its checksummed artifact");
    await writeFile(sqlPath, originalSql);
    const artifactPath = resolve(migrations, "0001_initial_schema.migration.json");
    const artifact = JSON.parse(await readFile(artifactPath, "utf8"));
    await writeFile(artifactPath, JSON.stringify({ ...artifact, checksum: "0".repeat(64) }));
    expectFailure(run([
      "migration", "status", application, "--target", "Local", "--dir", migrations,
    ], { DATABASE_PATH: databasePath }), "checksum");

    const collisionDirectory = resolve(directory, "collision");
    await mkdir(collisionDirectory, { recursive: true });
    await writeFile(resolve(collisionDirectory, "0001_initial_schema.sql"), "do not overwrite\n");
    expectFailure(run([
      "migration", "create", application, "--target", "Local", "--dir", collisionDirectory,
      "--name", "Initial schema",
    ]), "Refusing to overwrite immutable migration artifact");
    expect(await readFile(resolve(collisionDirectory, "0001_initial_schema.sql"), "utf8")).toBe("do not overwrite\n");

    const missingEnvironmentDirectory = resolve(directory, "missing-environment");
    expect(run([
      "migration", "create", application, "--target", "Local", "--dir", missingEnvironmentDirectory,
      "--name", "Initial schema",
    ]).status).toBe(0);
    expectFailure(run([
      "migration", "status", application, "--target", "Local", "--dir", missingEnvironmentDirectory,
    ], { DATABASE_PATH: undefined }), "SQLite migrations require DATABASE_PATH");
  }, 120_000);

  it("requires declared manual migrations and preserves reviewed SQL", async () => {
    const directory = await temporaryDirectory();
    const manualSql = resolve(directory, "manual.sql");
    await writeFile(manualSql, "create table reviewed_manual (id text primary key);\n");
    expectFailure(run([
      "migration", "create", application, "--target", "Local", "--dir", resolve(directory, "undeclared"),
      "--name", "Undeclared", "--manual-sql", manualSql,
    ]), "requires a matching 'migration Undeclared");
    await expect(readdir(resolve(directory, "undeclared"))).rejects.toMatchObject({ code: "ENOENT" });

    const declaredSource = resolve(directory, "declared.slop");
    await writeFile(declaredSource, `app ManualMigration
entity Item identity "entity.item" { name: string required identity "field.item.name" }
persistence Main identity "persistence.main" { stores Item consistency transactional }
migration Reviewed from v1 to v2 { deploy expandContract }
target Local { persistence Main dialect sqlite }
`);
    const declaredDirectory = resolve(directory, "declared");
    const result = run([
      "migration", "create", declaredSource, "--target", "Local", "--dir", declaredDirectory,
      "--name", "Reviewed", "--manual-sql", manualSql,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const artifact = JSON.parse(await readFile(resolve(declaredDirectory, "0001_reviewed.migration.json"), "utf8"));
    expect(artifact).toMatchObject({ mode: "manual", intent: { name: "Reviewed" } });
    expect(artifact.sql).toContain("create table reviewed_manual");

    const directDirectory = resolve(directory, "declared-direct");
    await runMigrationCli({
      command: "create", applicationPath: declaredSource,
      args: [
        "migration", "create", declaredSource, "--target", "Local", "--dir", directDirectory,
        "--name", "Reviewed", "--manual-sql", manualSql,
      ],
      log() {},
    });
    expect(JSON.parse(await readFile(resolve(directDirectory, "0001_reviewed.migration.json"), "utf8")))
      .toMatchObject({ intent: { id: expect.any(String), strategy: "expandContract", validationCount: 0 } });
  }, 20_000);

  it("executes injected PostgreSQL migration backends and always closes pools", async () => {
    const directory = await temporaryDirectory();
    const migrations = resolve(directory, "postgres-migrations");
    const createArgs = [
      "migration", "create", restaurantApplication, "--target", "Production", "--dir", migrations, "--name", "Initial",
    ];
    await runMigrationCli({ command: "create", applicationPath: restaurantApplication, args: createArgs, log() {} });
    const calls: string[] = [];
    const backend: PostgresMigrationCliBackend = {
      createPool(connectionString) { calls.push(`pool:${connectionString}`); return { connectionString }; },
      async apply() { calls.push("apply"); return [{ id: "0001_initial", state: "applied" }]; },
      async adopt() { calls.push("adopt"); return [{ id: "0001_initial", state: "applied" }]; },
      async status() { calls.push("status"); return [{ id: "schema_fingerprint", state: "drifted" }]; },
      async close() { calls.push("close"); },
    };
    const base = ["migration", "status", restaurantApplication, "--target", "Production", "--dir", migrations];
    const exits: number[] = [];
    await runMigrationCli({
      command: "status", applicationPath: restaurantApplication, args: base,
      environment: { DATABASE_URL: "postgresql://test" }, postgresBackend: backend,
      log() {}, setExitCode: (code) => exits.push(code),
    });
    await runMigrationCli({
      command: "apply", applicationPath: restaurantApplication, args: base,
      environment: { DATABASE_URL: "postgresql://test" }, postgresBackend: backend, log() {},
    });
    await runMigrationCli({
      command: "adopt", applicationPath: restaurantApplication, args: base,
      environment: { DATABASE_URL: "postgresql://test" }, postgresBackend: backend, log() {},
    });
    expect(exits).toEqual([2]);
    expect(calls).toEqual([
      "pool:postgresql://test", "status", "close",
      "pool:postgresql://test", "apply", "close",
      "pool:postgresql://test", "adopt", "close",
    ]);
    await expect(runMigrationCli({
      command: "status", applicationPath: restaurantApplication, args: base,
      environment: {}, postgresBackend: backend,
    })).rejects.toThrow("PostgreSQL migrations require DATABASE_URL");

    const failing: PostgresMigrationCliBackend = {
      ...backend,
      async apply() { throw new Error("apply failed"); },
    };
    await expect(runMigrationCli({
      command: "apply", applicationPath: restaurantApplication, args: base,
      environment: { DATABASE_URL: "postgresql://test" }, postgresBackend: failing, log() {},
    })).rejects.toThrow("apply failed");
    expect(calls.at(-1)).toBe("close");

    const defaultBackend = createDefaultPostgresMigrationCliBackend();
    const unopenedPool = defaultBackend.createPool("postgresql://user:password@127.0.0.1:1/database");
    await defaultBackend.close(unopenedPool);

    const previousUrl = process.env.DATABASE_URL;
    const previousExitCode = process.exitCode;
    const logged: string[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((message) => logged.push(String(message)));
    process.env.DATABASE_URL = "postgresql://default-environment";
    process.exitCode = undefined;
    try {
      await runMigrationCli({
        command: "status", applicationPath: restaurantApplication, args: base,
        postgresBackend: backend,
      });
      expect(process.exitCode).toBe(2);
      expect(logged).toContain("drifted  schema_fingerprint");
    } finally {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
      process.exitCode = previousExitCode;
      logSpy.mockRestore();
    }
  }, 20_000);

  it("creates, reports, applies, and detects drift with process exit code 2", async () => {
    const directory = await temporaryDirectory();
    const migrations = resolve(directory, "migrations");
    const databasePath = resolve(directory, "application.sqlite");
    const create = run([
      "migration", "create", application, "--target", "Local", "--dir", migrations, "--name", "Initial schema",
    ]);
    expect(create.status, create.stderr).toBe(0);
    expect(create.stdout).toContain("Created migration 0001_initial_schema");
    expect((await readdir(migrations)).sort()).toEqual([
      "0001_initial_schema.migration.json", "0001_initial_schema.sql", "schema.snapshot.json",
    ]);

    const environment = { DATABASE_PATH: databasePath, DATABASE_URL: undefined };
    const pending = run([
      "migration", "status", application, "--target", "Local", "--dir", migrations,
    ], environment);
    expect(pending.status, pending.stderr).toBe(0);
    expect(pending.stdout).toContain("pending  0001_initial_schema");

    const apply = run([
      "migration", "apply", application, "--target", "Local", "--dir", migrations,
    ], environment);
    expect(apply.status, apply.stderr).toBe(0);
    expect(apply.stdout).toContain("applied  0001_initial_schema");

    const applied = run([
      "migration", "status", application, "--target", "Local", "--dir", migrations,
    ], environment);
    expect(applied.status, applied.stderr).toBe(0);
    expect(applied.stdout).toContain("applied  0001_initial_schema");

    const database = new DatabaseSync(databasePath);
    database.prepare("update slopmissle_app_schema_metadata set fingerprint = ? where id = 'application'").run("0000000000000000");
    database.close();
    const drifted = run([
      "migration", "status", application, "--target", "Local", "--dir", migrations,
    ], environment);
    expect(drifted.status, drifted.stderr).toBe(2);
    expect(drifted.stdout).toContain("drifted  schema_fingerprint");
  }, 30_000);

  it("adopts a pre-existing SQLite schema without replaying migration SQL", async () => {
    const directory = await temporaryDirectory();
    const migrations = resolve(directory, "migrations");
    const databasePath = resolve(directory, "adopt.sqlite");
    const create = run([
      "migration", "create", application, "--target", "Local", "--dir", migrations, "--name", "Initial schema",
    ]);
    expect(create.status, create.stderr).toBe(0);
    const database = new DatabaseSync(databasePath);
    database.exec(await readFile(resolve(migrations, "0001_initial_schema.sql"), "utf8"));
    database.close();

    const adopt = run([
      "migration", "adopt", application, "--target", "Local", "--dir", migrations,
    ], { DATABASE_PATH: databasePath, DATABASE_URL: undefined });
    expect(adopt.status, adopt.stderr).toBe(0);
    expect(adopt.stdout).toContain("applied  0001_initial_schema");
  }, 20_000);
});
