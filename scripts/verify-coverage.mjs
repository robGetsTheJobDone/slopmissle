import { existsSync, readdirSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import ts from "typescript";

const root = process.cwd();
const reportPath = resolve(root, "coverage/coverage-final.json");
const report = JSON.parse(readFileSync(reportPath, "utf8"));
const approvedExclusions = new Set([
  "apps/vscode/src/extension.ts",
  "apps/vscode/src/server.ts",
]);

function handWrittenSources(directory) {
  const sources = [];
  // Not every workspace keeps its code under src/ (the Next.js studio uses app/).
  if (!existsSync(resolve(root, directory))) return sources;
  for (const entry of readdirSync(resolve(root, directory), { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      if (path === "packages/dsl/src/generated") continue;
      sources.push(...handWrittenSources(path));
    } else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts") &&
      !approvedExclusions.has(path)) {
      sources.push(path);
    }
  }
  return sources;
}

function hasExecutableStatements(path) {
  const source = ts.createSourceFile(
    path,
    readFileSync(resolve(root, path), "utf8"),
    ts.ScriptTarget.Latest,
    false,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  return source.statements.some((statement) => {
    if (ts.isImportDeclaration(statement)) return statement.importClause === undefined;
    if (ts.isImportEqualsDeclaration(statement)) return !statement.isTypeOnly;
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly || statement.moduleSpecifier === undefined) return false;
      if (!statement.exportClause || ts.isNamespaceExport(statement.exportClause)) return true;
      return statement.exportClause.elements.some((element) => !element.isTypeOnly);
    }
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) ||
      ts.isEmptyStatement(statement)) return false;
    return !statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword);
  });
}

function emptyMetrics() {
  return { statements: [], branches: [], functions: [], lines: [] };
}

function addFile(metrics, coverage, includesLocation = () => true) {
  for (const [id, location] of Object.entries(coverage.statementMap)) {
    if (includesLocation(location.loc ?? location)) metrics.statements.push(coverage.s[id]);
  }
  for (const [id, location] of Object.entries(coverage.branchMap)) {
    if (includesLocation(location.loc ?? location)) metrics.branches.push(...coverage.b[id]);
  }
  for (const [id, location] of Object.entries(coverage.fnMap)) {
    if (includesLocation(location.loc ?? location)) metrics.functions.push(coverage.f[id]);
  }
  const lines = new Map();
  for (const [id, location] of Object.entries(coverage.statementMap)) {
    if (!includesLocation(location.loc ?? location)) continue;
    const line = location.start.line;
    lines.set(line, (lines.get(line) ?? 0) + (coverage.s[id] ?? 0));
  }
  metrics.lines.push(...lines.values());
}

function percentage(values) {
  return values.length === 0 ? 100 : values.filter((value) => value > 0).length * 100 / values.length;
}

function summary(metrics) {
  return Object.fromEntries(Object.entries(metrics).map(([name, values]) => [name, percentage(values)]));
}

function passes(actual, required) {
  return actual.statements >= required.statements && actual.branches >= required.branches &&
    actual.functions >= required.functions && actual.lines >= required.lines;
}

const files = new Map(Object.entries(report).map(([absolute, coverage]) => [
  relative(root, absolute).split(sep).join("/"), coverage,
]));
const expectedSources = ["packages", "apps"].flatMap((kind) =>
  readdirSync(resolve(root, kind), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => handWrittenSources(`${kind}/${entry.name}/src`)));
const missingSources = expectedSources.filter((path) => !files.has(path));
if (missingSources.length > 0) {
  throw new Error(`Coverage report omitted hand-written sources: ${missingSources.join(", ")}`);
}
const emptyExecutableSources = expectedSources.filter((path) => {
  const coverage = files.get(path);
  return hasExecutableStatements(path) && coverage !== undefined &&
    Object.keys(coverage.statementMap).length === 0 &&
    Object.keys(coverage.branchMap).length === 0 &&
    Object.keys(coverage.fnMap).length === 0;
});
if (emptyExecutableSources.length > 0) {
  throw new Error(`Coverage report has empty instrumentation for executable sources: ${emptyExecutableSources.join(", ")}`);
}
const expectedSourceSet = new Set(expectedSources);
const unexpectedSources = [...files.keys()].filter((path) =>
  /^(?:packages|apps)\/[^/]+\/src\/.*\.(?:ts|tsx)$/.test(path) && !expectedSourceSet.has(path));
if (unexpectedSources.length > 0) {
  throw new Error(`Coverage report contains excluded or generated sources: ${unexpectedSources.join(", ")}`);
}
const scopes = new Map();
for (const path of expectedSources) {
  const coverage = files.get(path);
  if (!coverage) continue;
  const segments = path.split("/");
  const scope = segments.slice(0, 2).join("/");
  const metrics = scopes.get(scope) ?? emptyMetrics();
  addFile(metrics, coverage);
  scopes.set(scope, metrics);
}

const ordinary = { statements: 98, branches: 95, functions: 98, lines: 98 };
const perfect = { statements: 100, branches: 100, functions: 100, lines: 100 };
const failures = [];
console.log("Complete hand-written package coverage:");
for (const [scope, metrics] of [...scopes].sort(([left], [right]) => left.localeCompare(right))) {
  const actual = summary(metrics);
  const required = scope === "packages/ir" ? perfect : ordinary;
  const ok = passes(actual, required);
  console.log(`${ok ? "PASS" : "FAIL"} ${scope} ` +
    `S ${actual.statements.toFixed(2)} B ${actual.branches.toFixed(2)} ` +
    `F ${actual.functions.toFixed(2)} L ${actual.lines.toFixed(2)}`);
  if (!ok) failures.push(scope);
}

const exactScopes = [
  ["AST-to-canonical-IR lowering", (path) => path === "packages/dsl/src/index.ts" || path.startsWith("packages/dsl/src/lowering/")],
  ["expression and type algebra", (path) => ["packages/ir/src/base.ts", "packages/ir/src/expression.ts"].includes(path)],
  ["Provider and Retrieval compatibility", (path) => ["packages/ir/src/provider.ts", "packages/ir/src/retrieval.ts"].includes(path)],
  ["migration artifact package", (path) => path.startsWith("packages/migration/src/")],
];
for (const [name, selected] of exactScopes) {
  const metrics = emptyMetrics();
  const selectedFiles = [...files].filter(([path]) => selected(path));
  for (const [, coverage] of selectedFiles) addFile(metrics, coverage);
  const actual = summary(metrics);
  const ok = selectedFiles.length > 0 && passes(actual, perfect);
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ` +
    `S ${actual.statements.toFixed(2)} B ${actual.branches.toFixed(2)} ` +
    `F ${actual.functions.toFixed(2)} L ${actual.lines.toFixed(2)}`);
  if (!ok) failures.push(name);
}

function linesBetween(path, startMarker, endMarker) {
  const source = readFileSync(resolve(root, path), "utf8");
  const startOffset = source.indexOf(startMarker);
  const endOffset = source.indexOf(endMarker, startOffset + startMarker.length);
  if (startOffset < 0 || endOffset < 0) {
    throw new Error(`Could not resolve coverage boundary markers in ${path}`);
  }
  return {
    start: source.slice(0, startOffset).split("\n").length,
    end: source.slice(0, endOffset).split("\n").length - 1,
  };
}

function linesFrom(path, startMarker) {
  const source = readFileSync(resolve(root, path), "utf8");
  const startOffset = source.indexOf(startMarker);
  if (startOffset < 0) throw new Error(`Could not resolve coverage boundary marker in ${path}`);
  return {
    start: source.slice(0, startOffset).split("\n").length,
    end: source.split("\n").length,
  };
}

const authorizationRanges = [
  linesBetween(
    "packages/runtime/src/index.ts",
    "export class AuthorizationDeniedError",
    "export interface SlopmissleFunctionEvaluationOptions",
  ),
  linesBetween(
    "packages/runtime/src/index.ts",
    "function evaluateAuthorizationExpressionInternal",
    "export const relationalDialectSchema",
  ),
];
const relationalPlanningRanges = [
  linesBetween(
    "packages/relational/src/index.ts",
    "function compareById",
    "function sqlName",
  ),
  linesFrom("packages/relational/src/index.ts", "export function planRelationalMigration"),
];
const boundedExactScopes = [
  [
    "relational fingerprint and migration planner",
    [{ path: "packages/relational/src/index.ts", ranges: relationalPlanningRanges }],
  ],
  [
    "runtime authorization",
    [{ path: "packages/runtime/src/index.ts", ranges: authorizationRanges }],
  ],
  [
    "runtime codecs",
    [{
      path: "packages/runtime/src/index.ts",
      ranges: [linesBetween(
        "packages/runtime/src/index.ts",
        "export const runtimeJsonSchemaSchema",
        "export type RuntimeContractCompatibility",
      )],
    }],
  ],
  [
    "security-critical denial and secret handling",
    [
      { path: "packages/runtime/src/index.ts", ranges: authorizationRanges },
      {
        path: "packages/runtime/src/index.ts",
        ranges: [linesBetween(
          "packages/runtime/src/index.ts",
          "export class AuthenticationRuntimeError",
          "export interface AuthorizationPrincipal",
        )],
      },
      { path: "packages/runtime/src/configuration.ts" },
      { path: "packages/runtime/src/audit.ts" },
      {
        path: "packages/runtime/src/assets.ts",
        ranges: [linesBetween(
          "packages/runtime/src/assets.ts",
          "export class AssetRuntimeError",
          "export const assetAnonymousPrincipal",
        )],
      },
      {
        path: "packages/runtime/src/webhooks.ts",
        ranges: [linesBetween("packages/runtime/src/webhooks.ts", "function safeEqual", "export interface RuntimeWebhookTransport")],
      },
      {
        path: "packages/auth-node/src/index.ts",
        ranges: [linesBetween(
          "packages/auth-node/src/index.ts",
          "export async function createNodeAuthentication",
          "export function createAuthenticationPostgresPool",
        )],
      },
      { path: "packages/auth-node/src/crypto.ts" },
      {
        path: "packages/auth-node/src/postgres.ts",
        ranges: [
          linesBetween("packages/auth-node/src/postgres.ts", "async function transaction", "function isUniqueViolation"),
          linesBetween(
            "packages/auth-node/src/postgres.ts",
            "export function createPostgresAuthenticationIdentityStore",
            "export function createPostgresAuthenticationSessionStore",
          ),
          linesFrom("packages/auth-node/src/postgres.ts", "export function createPostgresAuthenticationSessionStore"),
        ],
      },
      {
        path: "packages/auth-node/src/oidc.ts",
        ranges: [linesFrom("packages/auth-node/src/oidc.ts", "export function createNodeOidcAdapter")],
      },
      {
        path: "packages/auth-node/src/email.ts",
        ranges: [linesFrom("packages/auth-node/src/email.ts", "function actionUrl")],
      },
      {
        path: "packages/http-json/src/index.ts",
        ranges: [
          linesBetween("packages/http-json/src/index.ts", "function normalizeBasePath", "function plural"),
          linesBetween("packages/http-json/src/index.ts", "export function createHttpJsonApplicationClient", "function normalizeBasePath"),
          linesBetween("packages/http-json/src/index.ts", "export function createHttpJsonClientTransport", "export function createHttpJsonAuthenticationClient"),
          linesBetween("packages/http-json/src/index.ts", "export function createHttpJsonAuthenticationClient", "export function createHttpJsonAssetClient"),
          linesBetween("packages/http-json/src/index.ts", "export function createHttpJsonAssetClient", "export function createHttpJsonRoutes"),
          linesBetween("packages/http-json/src/index.ts", "export function createHttpJsonRoutes", "function record"),
          linesBetween("packages/http-json/src/index.ts", "function record", "function proxyGrantResult"),
          linesBetween("packages/http-json/src/index.ts", "function proxyGrantResult", "function deadline"),
          linesBetween(
            "packages/http-json/src/index.ts",
            "function deadline",
            "export function createHttpJsonConformanceDriver",
          ),
          linesFrom("packages/http-json/src/index.ts", "export function localNodeHostTarget"),
        ],
      },
    ],
  ],
  [
    "transaction rollback and schema-compatibility failure paths",
    [
      {
        path: "packages/relational/src/database-plan.ts",
        ranges: [linesBetween(
          "packages/relational/src/database-plan.ts",
          "export async function executeDatabaseMutationPlan",
          "export interface DatabaseAuthorizationInput",
        )],
      },
      {
        path: "packages/sqlite/src/index.ts",
        ranges: [
          linesBetween("packages/sqlite/src/index.ts", "function sqliteSchemaFingerprint", "export interface DatabasePersistenceAdapter"),
          linesBetween("packages/sqlite/src/index.ts", "    async transaction<TResult>", "    async get<TEntity>"),
          linesBetween("packages/sqlite/src/index.ts", "    async verifySchema()", "    async health()"),
        ],
      },
      {
        path: "packages/postgres/src/index.ts",
        ranges: [
          linesBetween("packages/postgres/src/index.ts", "async function postgresSchemaFingerprint", "export interface PostgresNodeApplicationTargetOptions"),
          linesBetween("packages/postgres/src/index.ts", "    async transaction<TResult>", "    async enqueueOutbox"),
          linesBetween("packages/postgres/src/index.ts", "    async verifySchema()", "    async health()"),
        ],
      },
      { path: "packages/migration/src/index.ts" },
      { path: "packages/relational/src/index.ts", ranges: relationalPlanningRanges },
    ],
  ],
];
for (const [name, selections] of boundedExactScopes) {
  const metrics = emptyMetrics();
  let found = false;
  let everySelectionInstrumented = true;
  for (const selection of selections) {
    const coverage = files.get(selection.path);
    if (!coverage) {
      everySelectionInstrumented = false;
      continue;
    }
    found = true;
    const parts = selection.ranges ?? [undefined];
    for (const range of parts) {
      const partMetrics = emptyMetrics();
      addFile(partMetrics, coverage, (location) => range === undefined ||
        (location.start.line >= range.start && location.start.line <= range.end));
      if (partMetrics.statements.length === 0 || partMetrics.branches.length === 0 ||
        partMetrics.functions.length === 0) {
        everySelectionInstrumented = false;
      }
    }
    addFile(metrics, coverage, (location) => selection.ranges === undefined ||
      selection.ranges.some((range) =>
        location.start.line >= range.start && location.start.line <= range.end));
  }
  const actual = summary(metrics);
  const ok = found && everySelectionInstrumented && passes(actual, perfect);
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ` +
    `S ${actual.statements.toFixed(2)} B ${actual.branches.toFixed(2)} ` +
    `F ${actual.functions.toFixed(2)} L ${actual.lines.toFixed(2)}`);
  if (!ok) failures.push(name);
}

if (failures.length > 0) {
  throw new Error(`Coverage thresholds failed for: ${failures.join(", ")}`);
}
