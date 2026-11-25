import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileProject, CompileError } from "@slopmissle/dsl";
import {
  assertPreservedScaffoldCompatibility,
  generateApplicationPackage,
  type ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import { localNodeHostTarget } from "@slopmissle/http-json";
import { reactDomApplicationTarget } from "@slopmissle/react-dom";
import { expoApplicationTarget } from "@slopmissle/expo";
import { s3BlobApplicationTarget } from "@slopmissle/blob-s3";
import { localBlobApplicationTarget } from "@slopmissle/blob-local";
import { langGraphAgentsApplicationTarget } from "@slopmissle/agents-langgraph";
import { createApplicationAgentManifest } from "@slopmissle/app-generator";
import { shadcnApplicationTemplateTarget } from "@slopmissle/template-shadcn";
import { expoApplicationTemplateTarget } from "@slopmissle/template-expo";
import { serializeIr } from "@slopmissle/ir";
import { createPostgresDatabasePlan, emitPostgres, emitPostgresDatabaseBootstrap, postgresNodeApplicationTarget } from "@slopmissle/postgres";
import { assertDatabasePlanOutbox, lowerToRelational, MissingOutboxError, serializeDatabasePlanManifest, type ProviderSqlExternBinding } from "@slopmissle/relational";
import {
  assembleRuntime,
  compareRuntimeContracts,
  enforceRuntimeContractPolicy,
  parseRuntimeCodecDocument,
  RuntimeAssemblyError,
  RuntimeContractCompatibilityError,
  serializeRuntimeAssembly,
  serializeRuntimeCodecDocument,
  serializeRuntimeContractReport,
  type RuntimeContractPolicy,
} from "@slopmissle/runtime";
import { createSqliteDatabasePlan, emitSqlite, emitSqliteDatabaseBootstrap, sqliteNodeApplicationTarget } from "@slopmissle/sqlite";
import { postgresSchedulerSchema } from "@slopmissle/scheduler-postgres";
import { postgresOutboxSchema } from "@slopmissle/outbox-postgres";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { lowerToUi, serializeUiIr, UiLoweringError } from "@slopmissle/ui";
import { lowerToTestPlan, serializeTestPlan, TestPlanLoweringError } from "@slopmissle/test-plan";
import { emitTestSuiteBundle, TestHarnessEmitterError } from "@slopmissle/test-harness";
import { sqliteBackendStack } from "@slopmissle/test-backend-sqlite";
import { frontendStack } from "@slopmissle/test-frontend";
import { scriptedAgentStack } from "@slopmissle/test-agent-scripted";
import { scriptedEvalStack } from "@slopmissle/test-eval-scripted";
import {
  emitApplicationRuntimeComposition,
  emitAdapterConformanceHarness,
  emitRuntimeBootstrap,
  emitRuntimeCodecs,
  emitRuntimeLifecycleHost,
  emitRuntimeDiagnostics,
  emitRuntimeEntrypoints,
  emitRuntimeTransport,
  emitRuntimeTransportConformanceHarness,
  emitOpenApi,
  emitHttpJsonClient,
  emitTypeScript,
  createRuntimeCodecDocument,
} from "@slopmissle/typescript";
import { parseCliArguments, runMigrationCli, type ParsedCliArguments } from "./migrations.js";
export { parseCliArguments } from "./migrations.js";

export interface CliExecutionContext {
  log?: (message: unknown) => void;
  error?: (message: unknown) => void;
  setExitCode?: (code: number) => void;
  environment?: Readonly<Record<string, string | undefined>>;
}

export async function runCli(args: readonly string[], context: CliExecutionContext = {}): Promise<void> {
const log = context.log ?? console.log;
const logError = context.error ?? console.error;
const setExitCode = context.setExitCode ?? ((code: number) => { process.exitCode = code; });
let argumentError: Error | undefined;
let parsedArguments: ParsedCliArguments;
try {
  parsedArguments = parseCliArguments(args);
} catch (error) {
  argumentError = error instanceof Error ? error : new Error(String(error));
  parsedArguments = { mode: args[0] === "migration" ? "migration" : "compile", options: new Map() };
}
const migrationCommand = parsedArguments.migrationCommand;
const input = parsedArguments.input;
const option = (name: string): string | undefined => {
  return parsedArguments.options.get(name);
};
const sqlOutput = option("--sql") ?? option("--out");
const typeScriptOutput = option("--typescript");
const irOutput = option("--ir");
const uiIrOutput = option("--ui-ir");
const relationalOutput = option("--relational");
const testPlanOutput = option("--test-plan");
const testSuiteOutput = option("--test-suite");
const databasePlanOutput = option("--database-plan");
const databaseBootstrapOutput = option("--database-bootstrap");
const externSqlBindingsInput = option("--extern-sql-bindings");
const assemblyOutput = option("--assembly");
const bootstrapOutput = option("--bootstrap");
const schedulerSqlOutput = option("--scheduler-sql");
const outboxSqlOutput = option("--outbox-sql");
const conformanceOutput = option("--conformance");
const compositionOutput = option("--composition");
const lifecycleOutput = option("--lifecycle");
const diagnosticsOutput = option("--diagnostics");
const entrypointsOutput = option("--entrypoints");
const codecsOutput = option("--codecs");
const clientOutput = option("--client");
const transportOutput = option("--transport");
const transportConformanceOutput = option("--transport-conformance");
const openApiOutput = option("--openapi");
const contractOutput = option("--contract");
const contractBaseline = option("--contract-baseline");
const contractReportOutput = option("--contract-report");
const compatibilityOption = option("--compatibility");
const targetName = option("--target");
const applicationOutput = option("--app");
const rendererOption = option("--renderer");
const hostOption = option("--host");
const templateOption = option("--template");

const applicationRenderers: Record<string, () => ApplicationTargetContributor> = {
  "react-dom": reactDomApplicationTarget,
  "expo-native": expoApplicationTarget,
};
const applicationHosts: Record<string, () => ApplicationTargetContributor> = {
  "local-node": localNodeHostTarget,
  "local-node-api": () => localNodeHostTarget({ serveFrontend: false }),
};
const applicationTemplates: Record<string, () => ApplicationTargetContributor> = {
  shadcn: shadcnApplicationTemplateTarget,
  "expo-native": expoApplicationTemplateTarget,
};

async function writeOutput(
  path: string,
  contents: string,
  writeMode: "overwrite" | "preserve" = "overwrite",
  encoding: "utf8" | "base64" = "utf8",
): Promise<string> {
  const target = resolve(path);
  if (writeMode === "preserve") {
    try {
      const current = await readFile(target, "utf8");
      assertPreservedScaffoldCompatibility(target, current, contents);
      return target;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      // The project-owned file is scaffolded on its first generation.
    }
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, encoding === "base64" ? Buffer.from(contents, "base64") : contents);
  return target;
}

function moduleSpecifier(from: string, to: string): string {
  const path = relative(dirname(resolve(from)), resolve(to))
    .replaceAll("\\", "/")
    .replace(/\.ts$/, ".js");
  return path.startsWith(".") ? path : `./${path}`;
}

if (argumentError) {
  logError(argumentError.message);
  setExitCode(1);
} else if (args[0] === "migration") {
  try {
    await runMigrationCli({
      command: migrationCommand, applicationPath: input, args,
      environment: context.environment ?? process.env, log, setExitCode,
    });
  } catch (error) {
    logError(error instanceof Error ? error.message : String(error));
    setExitCode(1);
  }
} else if (!input) {
  logError(
    "Usage: pnpm dev <application.slop> [--target name] [--app directory] [--sql schema.sql] [--database-plan database.plan.json] [--database-bootstrap database.bootstrap.ts] [--extern-sql-bindings bindings.json] [--scheduler-sql scheduler.sql] [--typescript application.ts] [--ir application.ir.json] [--ui-ir application.ui.json] [--relational relational.ir.json] [--test-plan application.test-plan.json] [--test-suite tests/] [--assembly runtime.assembly.json] [--bootstrap runtime.bootstrap.ts] [--conformance runtime.conformance.ts] [--composition runtime.composition.ts] [--lifecycle runtime.lifecycle.ts] [--diagnostics runtime.diagnostics.ts] [--entrypoints runtime.entrypoints.ts] [--codecs runtime.codecs.ts] [--client runtime.client.ts] [--transport runtime.transport.ts] [--transport-conformance runtime.transport.conformance.ts] [--openapi openapi.json] [--contract contract.json] [--contract-baseline previous.json --contract-report report.json --compatibility backward-compatible|exact|allow-breaking]",
  );
  setExitCode(1);
} else {
  try {
    const source = await readFile(resolve(input), "utf8");
    const project = compileProject(source);
    const ir = project.application;
    const target = targetName
      ? project.targets.find((candidate) => candidate.name === targetName)
      : project.targets[0];
    if (targetName && !target) {
      throw new Error(`Unknown build target: ${targetName}`);
    }
    if ((databasePlanOutput || databaseBootstrapOutput || applicationOutput) && !target) {
      throw new Error("--database-plan, --database-bootstrap, and --app require a selected build target");
    }
    const externSqlBindings = externSqlBindingsInput
      ? new Map(Object.entries(JSON.parse(await readFile(resolve(externSqlBindingsInput), "utf8")) as Record<string, ProviderSqlExternBinding>))
      : undefined;
    const relational = lowerToRelational(ir, {
      ...(target ? { persistenceId: target.persistenceId } : {}),
    });
    const databasePlan = target && (databasePlanOutput || databaseBootstrapOutput || applicationOutput)
      ? target.dialect === "sqlite"
        ? createSqliteDatabasePlan(ir, relational, target.persistenceId, externSqlBindings)
        : createPostgresDatabasePlan(ir, relational, target.persistenceId, externSqlBindings)
      : undefined;
    const runtimeAssembly =
      assemblyOutput || bootstrapOutput || schedulerSqlOutput || outboxSqlOutput || conformanceOutput || compositionOutput || lifecycleOutput || diagnosticsOutput || entrypointsOutput || codecsOutput || clientOutput || transportOutput || transportConformanceOutput || openApiOutput || contractOutput || contractBaseline
        ? target
          ? assembleRuntime(ir, {
              name: target.name,
              persistenceId: target.persistenceId,
              dialect: target.dialect,
              ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
            })
          : (() => {
              throw new Error(
                "Runtime assembly requires a selected build target",
              );
            })()
        : undefined;
    if (conformanceOutput && !bootstrapOutput) {
      throw new Error("--conformance requires --bootstrap");
    }
    if (schedulerSqlOutput && runtimeAssembly?.schedulerAdapter?.protocol !== "postgres") {
      throw new Error("--scheduler-sql requires a selected PostgreSQL scheduler adapter");
    }
    if (outboxSqlOutput && !runtimeAssembly?.outbox) {
      throw new Error("--outbox-sql requires a selected outbox declaration");
    }
    if (compositionOutput && (!bootstrapOutput || !typeScriptOutput)) {
      throw new Error("--composition requires --bootstrap and --typescript");
    }
    if (lifecycleOutput && !compositionOutput) {
      throw new Error("--lifecycle requires --composition");
    }
    if (entrypointsOutput && (!lifecycleOutput || !typeScriptOutput)) {
      throw new Error("--entrypoints requires --lifecycle and --typescript");
    }
    if (transportOutput && (!entrypointsOutput || !codecsOutput)) {
      throw new Error("--transport requires --entrypoints and --codecs");
    }
    if (clientOutput && (!typeScriptOutput || !codecsOutput)) {
      throw new Error("--client requires --typescript and --codecs");
    }
    if (transportConformanceOutput && (!transportOutput || !entrypointsOutput)) {
      throw new Error("--transport-conformance requires --transport and --entrypoints");
    }
    if (contractBaseline && !contractReportOutput) {
      throw new Error("--contract-baseline requires --contract-report");
    }
    if (contractReportOutput && !contractBaseline) {
      throw new Error("--contract-report requires --contract-baseline");
    }
    if (compatibilityOption && !contractBaseline) {
      throw new Error("--compatibility requires --contract-baseline");
    }
    const compatibility: RuntimeContractPolicy =
      compatibilityOption === undefined
        ? "backward-compatible"
        : compatibilityOption === "backward-compatible" ||
            compatibilityOption === "exact" ||
            compatibilityOption === "allow-breaking"
          ? compatibilityOption
          : (() => {
              throw new Error(`Unknown compatibility policy: ${compatibilityOption}`);
            })();
    const outputs: string[] = [];

    if (applicationOutput && target && databasePlan) {
      const rendererName = rendererOption ?? target.renderer;
      const hostName = hostOption ?? target.host;
      const templateName = templateOption ?? target.template;
      if (!rendererName) throw new Error(`Build target ${target.name} does not select a renderer package`);
      if (!hostName) throw new Error(`Build target ${target.name} does not select a host package`);
      if (!templateName) throw new Error(`Build target ${target.name} does not select a template package`);
      const renderer = applicationRenderers[rendererName];
      const host = applicationHosts[hostName];
      const template = applicationTemplates[templateName];
      if (!renderer) throw new Error(`No installed application renderer package named ${rendererName}`);
      if (!host) throw new Error(`No installed application host package named ${hostName}`);
      if (!template) throw new Error(`No installed application template package named ${templateName}`);
      const selectedDesignSystem = target.designSystemId
        ? ir.nodes.find((node) => node.kind === "designSystem" && node.id === target.designSystemId)
        : undefined;
      const designAssetFiles = Object.fromEntries(await Promise.all(
        selectedDesignSystem?.kind === "designSystem"
          ? selectedDesignSystem.assetIds.map(async (assetId) => {
              const asset = ir.nodes.find((node) => node.kind === "designAsset" && node.id === assetId);
              if (asset?.kind !== "designAsset" || !asset.source.startsWith(".")) return [assetId, undefined] as const;
              const sourcePath = resolve(dirname(resolve(input)), asset.source);
              return [assetId, {
                fileName: sourcePath.split(/[\\/]/).at(-1) ?? "asset",
                contentsBase64: (await readFile(sourcePath)).toString("base64"),
              }] as const;
            })
          : [],
      ).then((entries) => entries.filter((entry): entry is readonly [string, { fileName: string; contentsBase64: string }] => entry[1] !== undefined)));
      // A generated application runs its plan for real, so an emit with no
      // outbox would only surface as a missing table on the first request.
      assertDatabasePlanOutbox(databasePlan, target.persistenceId);
      const files = generateApplicationPackage({
        application: ir,
        targetName: target.name,
        ...(target.designSystemId === undefined ? {} : { designSystemId: target.designSystemId }),
        designAssetFiles,
        targets: [
          renderer(),
          target.dialect === "sqlite"
            ? sqliteNodeApplicationTarget({
                databasePlan,
                schemaSql: emitSqlite(relational),
                ...(databasePlan.outbox ? { outboxSql: sqliteOutboxSchema } : {}),
              })
            : postgresNodeApplicationTarget({
                databasePlan,
                schemaSql: emitPostgres(relational),
                ...(databasePlan.outbox ? { outboxSql: postgresOutboxSchema } : {}),
              }),
          host(),
          template(),
          ...(createApplicationAgentManifest(ir).length > 0
            ? [langGraphAgentsApplicationTarget({ dialect: target.dialect })]
            : []),
          ...(ir.nodes.some((node) => node.kind === "asset")
            ? (() => {
                const adapterIds = ir.edges.flatMap((edge) =>
                  edge.kind === "bindsBlobAdapter" && edge.from === target.deploymentId
                    ? [edge.to]
                    : [],
                );
                if (adapterIds.length !== 1) throw new Error(
                  `Build target ${target.name} must select exactly one blob adapter`,
                );
                const adapter = ir.nodes.find((node) => node.id === adapterIds[0]);
                return [adapter?.kind === "blobAdapter" && adapter.protocol === "filesystem"
                  ? localBlobApplicationTarget({ adapterId: adapterIds[0]! })
                  : s3BlobApplicationTarget({ adapterId: adapterIds[0]! })];
              })()
            : []),
        ],
      });
      // Validate every project-owned file before writing any generated file so
      // an incompatible scaffold cannot leave a partially updated package.
      for (const file of files.filter((candidate) => candidate.writeMode === "preserve")) {
        const targetPath = resolve(applicationOutput, file.path);
        try {
          assertPreservedScaffoldCompatibility(
            targetPath,
            await readFile(targetPath, "utf8"),
            file.contents,
          );
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      for (const file of files) {
        outputs.push(await writeOutput(
          resolve(applicationOutput, file.path),
          file.contents,
          file.writeMode,
          file.encoding,
        ));
      }
    }

    if (sqlOutput) {
      const sql = target?.dialect === "sqlite"
        ? emitSqlite(relational)
        : emitPostgres(relational);
      outputs.push(await writeOutput(sqlOutput, sql));
    }
    if (typeScriptOutput) {
      outputs.push(await writeOutput(typeScriptOutput, emitTypeScript(ir)));
    }
    if (irOutput) {
      outputs.push(await writeOutput(irOutput, serializeIr(ir)));
    }
    if (uiIrOutput) {
      outputs.push(await writeOutput(uiIrOutput, serializeUiIr(lowerToUi(ir))));
    }
    if (testPlanOutput) {
      outputs.push(await writeOutput(testPlanOutput, serializeTestPlan(lowerToTestPlan(ir))));
    }
    if (testSuiteOutput) {
      const suitePlan = lowerToTestPlan(ir);
      const stacks = [sqliteBackendStack(), frontendStack(), scriptedAgentStack(), scriptedEvalStack()];
      for (const file of emitTestSuiteBundle(suitePlan, stacks, { directory: "", application: ir })) {
        outputs.push(await writeOutput(resolve(testSuiteOutput, file.path), file.contents, file.writeMode));
      }
    }
    if (relationalOutput) {
      outputs.push(
        await writeOutput(
          relationalOutput,
          `${JSON.stringify(relational, null, 2)}\n`,
        ),
      );
    }
    if (databasePlanOutput && databasePlan) {
      outputs.push(await writeOutput(databasePlanOutput, serializeDatabasePlanManifest(databasePlan)));
    }
    if (databaseBootstrapOutput && databasePlan) {
      outputs.push(await writeOutput(databaseBootstrapOutput, databasePlan.dialect === "sqlite"
        ? emitSqliteDatabaseBootstrap(databasePlan)
        : emitPostgresDatabaseBootstrap(databasePlan)));
    }
    if (assemblyOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          assemblyOutput,
          serializeRuntimeAssembly(runtimeAssembly),
        ),
      );
    }
    if (bootstrapOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          bootstrapOutput,
          emitRuntimeBootstrap(runtimeAssembly),
        ),
      );
    }
    if (schedulerSqlOutput && runtimeAssembly?.schedulerAdapter) {
      outputs.push(await writeOutput(schedulerSqlOutput, postgresSchedulerSchema));
    }
    if (outboxSqlOutput && runtimeAssembly?.outbox) {
      outputs.push(await writeOutput(outboxSqlOutput, target?.dialect === "sqlite" ? sqliteOutboxSchema : postgresOutboxSchema));
    }
    if (conformanceOutput && bootstrapOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          conformanceOutput,
          emitAdapterConformanceHarness(runtimeAssembly, {
            bootstrapModuleSpecifier: moduleSpecifier(
              conformanceOutput,
              bootstrapOutput,
            ),
          }),
        ),
      );
    }
    if (
      compositionOutput &&
      bootstrapOutput &&
      typeScriptOutput &&
      runtimeAssembly
    ) {
      outputs.push(
        await writeOutput(
          compositionOutput,
          emitApplicationRuntimeComposition(runtimeAssembly, {
            applicationModuleSpecifier: moduleSpecifier(
              compositionOutput,
              typeScriptOutput,
            ),
            bootstrapModuleSpecifier: moduleSpecifier(
              compositionOutput,
              bootstrapOutput,
            ),
          }),
        ),
      );
    }
    if (lifecycleOutput && compositionOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          lifecycleOutput,
          emitRuntimeLifecycleHost(runtimeAssembly, {
            compositionModuleSpecifier: moduleSpecifier(
              lifecycleOutput,
              compositionOutput,
            ),
            ...(bootstrapOutput ? { bootstrapModuleSpecifier: moduleSpecifier(lifecycleOutput, bootstrapOutput) } : {}),
          }),
        ),
      );
    }
    if (diagnosticsOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          diagnosticsOutput,
          emitRuntimeDiagnostics(runtimeAssembly),
        ),
      );
    }
    if (
      entrypointsOutput &&
      lifecycleOutput &&
      typeScriptOutput &&
      runtimeAssembly
    ) {
      outputs.push(
        await writeOutput(
          entrypointsOutput,
          emitRuntimeEntrypoints(ir, runtimeAssembly, {
            applicationModuleSpecifier: moduleSpecifier(
              entrypointsOutput,
              typeScriptOutput,
            ),
            lifecycleModuleSpecifier: moduleSpecifier(
              entrypointsOutput,
              lifecycleOutput,
            ),
          }),
        ),
      );
    }
    if (codecsOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          codecsOutput,
          emitRuntimeCodecs(ir, runtimeAssembly),
        ),
      );
    }
    if (clientOutput && typeScriptOutput && codecsOutput) {
      outputs.push(
        await writeOutput(
          clientOutput,
          emitHttpJsonClient(ir, {
            applicationModuleSpecifier: moduleSpecifier(
              clientOutput,
              typeScriptOutput,
            ),
            codecsModuleSpecifier: moduleSpecifier(
              clientOutput,
              codecsOutput,
            ),
          }),
        ),
      );
    }
    if (transportOutput && entrypointsOutput && codecsOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(
          transportOutput,
          emitRuntimeTransport(ir, runtimeAssembly, {
            entrypointsModuleSpecifier: moduleSpecifier(
              transportOutput,
              entrypointsOutput,
            ),
            codecsModuleSpecifier: moduleSpecifier(
              transportOutput,
              codecsOutput,
            ),
          }),
        ),
      );
    }
    if (openApiOutput && runtimeAssembly) {
      outputs.push(
        await writeOutput(openApiOutput, emitOpenApi(ir, runtimeAssembly)),
      );
    }
    const contract = runtimeAssembly && (contractOutput || contractBaseline)
      ? createRuntimeCodecDocument(ir, runtimeAssembly)
      : undefined;
    if (contractOutput && contract) {
      outputs.push(
        await writeOutput(
          contractOutput,
          serializeRuntimeCodecDocument(contract),
        ),
      );
    }
    if (
      contractBaseline &&
      contractReportOutput &&
      contract
    ) {
      const baseline = parseRuntimeCodecDocument(
        JSON.parse(await readFile(resolve(contractBaseline), "utf8")),
      );
      const report = compareRuntimeContracts(baseline, contract, compatibility);
      outputs.push(
        await writeOutput(
          contractReportOutput,
          serializeRuntimeContractReport(report),
        ),
      );
      enforceRuntimeContractPolicy(report);
    }
    if (
      transportConformanceOutput &&
      transportOutput &&
      entrypointsOutput &&
      runtimeAssembly
    ) {
      outputs.push(
        await writeOutput(
          transportConformanceOutput,
          emitRuntimeTransportConformanceHarness(ir, runtimeAssembly, {
            entrypointsModuleSpecifier: moduleSpecifier(
              transportConformanceOutput,
              entrypointsOutput,
            ),
            transportModuleSpecifier: moduleSpecifier(
              transportConformanceOutput,
              transportOutput,
            ),
          }),
        ),
      );
    }

    if (outputs.length > 0) {
      log(
        `Compiled ${ir.nodes.length} nodes and ${ir.edges.length} edges to:\n${outputs.map((path) => `- ${path}`).join("\n")}`,
      );
    } else {
      log(serializeIr(ir));
    }
  } catch (error) {
    if (
      error instanceof CompileError ||
      error instanceof UiLoweringError ||
      error instanceof TestPlanLoweringError ||
      error instanceof TestHarnessEmitterError ||
      error instanceof RuntimeAssemblyError ||
      error instanceof RuntimeContractCompatibilityError ||
      error instanceof MissingOutboxError
    ) {
      logError(error.message);
    }
    else logError(error);
    setExitCode(1);
  }
}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli(process.argv.slice(2));
}
