import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const root = resolve(".");
const cli = resolve("apps/cli/src/index.ts");

const execFileAsync = promisify(execFile);

async function runCli(args: readonly string[]): Promise<void> {
  await execFileAsync("pnpm", ["exec", "tsx", cli, ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
}

function filesBelow(directory: string): string[] {
  const visit = (current: string): string[] => readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    return entry.isDirectory() ? visit(path) : [relative(directory, path)];
  });
  return visit(directory).sort();
}

function snapshot(directory: string): Map<string, Buffer> {
  return new Map(filesBelow(directory).map((path) => [path, readFileSync(join(directory, path))]));
}

// Runtime state and local secrets, never generated: uploads, databases, .env files.
const buildOrRuntimePrefixes = [".assets/", ".data/", ".env", ".expo/", "dist/", "node_modules/"] as const;

function expectSameFiles(
  actual: Map<string, Buffer>,
  expected: Map<string, Buffer>,
  ignored: ReadonlySet<string> = new Set(),
): void {
  const included = (path: string) => !ignored.has(path) &&
    !buildOrRuntimePrefixes.some((prefix) => path.startsWith(prefix));
  const paths = [...actual.keys()].filter(included);
  expect(paths).toEqual([...expected.keys()].filter(included));
  for (const path of paths) expect(actual.get(path), path).toEqual(expected.get(path));
}

type Generation = {
  readonly name: string;
  readonly checked: string;
  readonly generate: (directory: string) => Promise<void>;
  readonly ignored?: ReadonlySet<string>;
};

const appGeneration = (
  name: string,
  source: string,
  target: string,
  checked: string,
  preservedPath: "src/styles.css" | "src/styles.ts",
): Generation => ({
  name,
  checked,
  ignored: new Set([preservedPath]),
  generate: async (directory) => runCli([source, "--target", target, "--app", directory]),
});

const generations: readonly Generation[] = [
  appGeneration("restaurant-sqlite Local", "examples/restaurant-sqlite/app.slop", "Local", "examples/restaurant-sqlite/generated", "src/styles.css"),
  appGeneration("restaurant-sqlite Expo", "examples/restaurant-sqlite/app.slop", "Expo", "examples/restaurant-sqlite/generated-expo", "src/styles.ts"),
  appGeneration("ember Local", "examples/ember/app.slop", "Local", "examples/ember/generated", "src/styles.css"),
  appGeneration("ember Phone", "examples/ember/app.slop", "Phone", "examples/ember/generated-expo", "src/styles.ts"),
  appGeneration("tinder Local", "examples/tinder/app.slop", "Local", "examples/tinder/generated", "src/styles.css"),
  appGeneration("tinder Expo", "examples/tinder/app.slop", "Expo", "examples/tinder/generated-expo", "src/styles.ts"),
  appGeneration("social-club Local", "examples/social-club/app.slop", "Local", "examples/social-club/generated", "src/styles.css"),
  appGeneration("private-club Local", "examples/private-club/app.slop", "Local", "examples/private-club/generated", "src/styles.css"),
  appGeneration("private-club Expo", "examples/private-club/app.slop", "Expo", "examples/private-club/generated-expo", "src/styles.ts"),
  appGeneration("private-club PostgresReact", "examples/private-club/app.slop", "PostgresReact", "examples/private-club/generated-postgres-react", "src/styles.css"),
  appGeneration("private-club PostgresExpo", "examples/private-club/app.slop", "PostgresExpo", "examples/private-club/generated-postgres-expo", "src/styles.ts"),
  {
    name: "restaurant-sqlite verification suites",
    checked: "examples/restaurant-sqlite/tests",
    async generate(directory) {
      await runCli(["examples/restaurant-sqlite/app.slop", "--target", "Local", "--test-suite", directory]);
    },
  },
  {
    name: "restaurant legacy targets",
    checked: "examples/restaurant/generated",
    async generate(directory) {
      await runCli([
        "examples/restaurant/app.slop", "--target", "Production",
        "--sql", join(directory, "schema.sql"), "--typescript", join(directory, "application.ts"),
        "--ir", join(directory, "application.ir.json"), "--ui-ir", join(directory, "application.ui.json"),
        "--relational", join(directory, "relational.ir.json"),
        "--test-plan", join(directory, "application.test-plan.json"), "--assembly", join(directory, "runtime.assembly.json"),
        "--bootstrap", join(directory, "runtime.bootstrap.ts"), "--conformance", join(directory, "runtime.conformance.ts"),
        "--composition", join(directory, "runtime.composition.ts"), "--lifecycle", join(directory, "runtime.lifecycle.ts"),
        "--diagnostics", join(directory, "runtime.diagnostics.ts"), "--entrypoints", join(directory, "runtime.entrypoints.ts"),
        "--codecs", join(directory, "runtime.codecs.ts"), "--client", join(directory, "runtime.client.ts"),
        "--transport", join(directory, "runtime.transport.ts"), "--transport-conformance", join(directory, "runtime.transport.conformance.ts"),
        "--openapi", join(directory, "openapi.json"), "--contract", join(directory, "contract.json"),
      ]);
      await runCli([
        "examples/restaurant/app.slop", "--target", "Local",
        "--sql", join(directory, "schema.sqlite.sql"), "--typescript", join(directory, "application.sqlite.ts"),
        "--assembly", join(directory, "runtime.sqlite.assembly.json"), "--bootstrap", join(directory, "runtime.sqlite.bootstrap.ts"),
        "--conformance", join(directory, "runtime.sqlite.conformance.ts"), "--composition", join(directory, "runtime.sqlite.composition.ts"),
        "--lifecycle", join(directory, "runtime.sqlite.lifecycle.ts"), "--diagnostics", join(directory, "runtime.sqlite.diagnostics.ts"),
        "--entrypoints", join(directory, "runtime.sqlite.entrypoints.ts"), "--codecs", join(directory, "runtime.sqlite.codecs.ts"),
        "--client", join(directory, "runtime.sqlite.client.ts"), "--transport", join(directory, "runtime.sqlite.transport.ts"),
        "--transport-conformance", join(directory, "runtime.sqlite.transport.conformance.ts"),
        "--openapi", join(directory, "openapi.sqlite.json"), "--contract", join(directory, "contract.sqlite.json"),
      ]);
    },
  },
  {
    name: "scheduled worker",
    checked: "examples/scheduled-worker/generated",
    generate: async (directory) => runCli([
      "examples/scheduled-worker/app.slop", "--target", "Production",
      "--typescript", join(directory, "application.ts"), "--assembly", join(directory, "runtime.assembly.json"),
      "--bootstrap", join(directory, "runtime.bootstrap.ts"), "--composition", join(directory, "runtime.composition.ts"),
      "--lifecycle", join(directory, "runtime.lifecycle.ts"), "--scheduler-sql", join(directory, "scheduler.sql"),
    ]),
  },
  {
    name: "outbox worker",
    checked: "examples/outbox-worker/generated",
    async generate(directory) {
      await runCli([
        "examples/outbox-worker/app.slop", "--target", "Production",
        "--typescript", join(directory, "application.ts"), "--assembly", join(directory, "runtime.assembly.json"),
        "--bootstrap", join(directory, "runtime.bootstrap.ts"), "--composition", join(directory, "runtime.composition.ts"),
        "--outbox-sql", join(directory, "outbox.sql"),
      ]);
      await runCli([
        "examples/outbox-worker/app.slop", "--target", "Local",
        "--sql", join(directory, "schema.sqlite.sql"), "--database-plan", join(directory, "database.sqlite.plan.json"),
        "--database-bootstrap", join(directory, "database.sqlite.bootstrap.ts"),
        "--outbox-sql", join(directory, "outbox.sqlite.sql"),
      ]);
    },
  },
  {
    name: "feature flags",
    checked: "examples/feature-flags/generated",
    generate: async (directory) => runCli([
      "examples/feature-flags/app.slop", "--target", "Production",
      "--typescript", join(directory, "application.ts"), "--assembly", join(directory, "runtime.assembly.json"),
      "--bootstrap", join(directory, "runtime.bootstrap.ts"),
    ]),
  },
];

describe("checked example freshness", () => {
  it.each(generations)("keeps $name deterministic and current", async ({ generate, checked, ignored }) => {
    const temporary = mkdtempSync(join(tmpdir(), "slopmissle-freshness-"));
    const first = join(temporary, "first");
    const second = join(temporary, "second");
    try {
      await generate(first);
      await generate(second);
      const firstFiles = snapshot(first);
      expectSameFiles(firstFiles, snapshot(second));
      expectSameFiles(firstFiles, snapshot(resolve(checked)), ignored);
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }, 60_000);

  it("keeps database and renderer dependencies isolated to their selected targets", () => {
    const dependencies = (directory: string) => Object.keys((JSON.parse(
      readFileSync(resolve(directory, "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> }).dependencies);
    const local = dependencies("examples/restaurant-sqlite/generated");
    const expo = dependencies("examples/restaurant-sqlite/generated-expo");
    const postgresReact = dependencies("examples/private-club/generated-postgres-react");
    const postgresExpo = dependencies("examples/private-club/generated-postgres-expo");

    expect(local).toContain("@slopmissle/sqlite");
    expect(local).toContain("@slopmissle/react-dom");
    expect(local).not.toContain("@slopmissle/postgres");
    expect(local).not.toContain("@slopmissle/expo");
    expect(expo).toContain("@slopmissle/sqlite");
    expect(expo).toContain("@slopmissle/expo");
    expect(expo).not.toContain("@slopmissle/postgres");
    expect(expo).not.toContain("@slopmissle/react-dom");
    expect(postgresReact).toContain("@slopmissle/postgres");
    expect(postgresReact).toContain("@slopmissle/react-dom");
    expect(postgresReact).not.toContain("@slopmissle/sqlite");
    expect(postgresReact).not.toContain("@slopmissle/expo");
    expect(postgresExpo).toContain("@slopmissle/postgres");
    expect(postgresExpo).toContain("@slopmissle/expo");
    expect(postgresExpo).not.toContain("@slopmissle/sqlite");
    expect(postgresExpo).not.toContain("@slopmissle/react-dom");
  });

  it.each([
    "examples/restaurant-sqlite/generated",
    "examples/restaurant-sqlite/generated-expo",
    "examples/tinder/generated",
    "examples/tinder/generated-expo",
    "examples/private-club/generated",
    "examples/private-club/generated-expo",
    "examples/private-club/generated-postgres-react",
    "examples/private-club/generated-postgres-expo",
  ])("strictly typechecks the fresh-compatible package at %s", async (directory) => {
    await execFileAsync("pnpm", ["exec", "tsc", "-p", resolve(directory, "tsconfig.json"), "--noEmit", "--pretty", "false"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
  }, 30_000);
});
