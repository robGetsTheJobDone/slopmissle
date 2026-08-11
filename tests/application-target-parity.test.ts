import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  generateApplicationPackage,
  type ApplicationTargetContributor,
  type GeneratedApplicationFile,
} from "@slopmissle/app-generator";
import { compileProject } from "@slopmissle/dsl";
import { expoApplicationTarget } from "@slopmissle/expo";
import { localNodeHostTarget } from "@slopmissle/http-json";
import { postgresOutboxSchema } from "@slopmissle/outbox-postgres";
import {
  createPostgresDatabasePlan,
  emitPostgres,
  postgresNodeApplicationTarget,
} from "@slopmissle/postgres";
import { reactDomApplicationTarget } from "@slopmissle/react-dom";
import { lowerToRelational } from "@slopmissle/relational";
import {
  createSqliteDatabasePlan,
  emitSqlite,
  sqliteNodeApplicationTarget,
} from "@slopmissle/sqlite";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { expoApplicationTemplateTarget } from "@slopmissle/template-expo";
import { shadcnApplicationTemplateTarget } from "@slopmissle/template-shadcn";

const source = readFileSync(resolve("examples/private-club/app.slop"), "utf8");

function generatedJson(files: GeneratedApplicationFile[], name: "manifest" | "ui"): Record<string, unknown> {
  const source = files.find((file) => file.path === "src/generated.ts")!.contents;
  const start = source.indexOf(`export const ${name} = `) + `export const ${name} = `.length;
  const end = source.indexOf(" as const;", start);
  return JSON.parse(source.slice(start, end)) as Record<string, unknown>;
}

function generate(targetName: "Local" | "Expo" | "PostgresReact" | "PostgresExpo") {
  const project = compileProject(source);
  const target = project.targets.find((candidate) => candidate.name === targetName)!;
  const relational = lowerToRelational(project.application, { persistenceId: target.persistenceId });
  const rendererBase = target.renderer === "react-dom"
    ? reactDomApplicationTarget()
    : expoApplicationTarget();
  const renderer: ApplicationTargetContributor = rendererBase;
  const persistence = target.dialect === "sqlite"
    ? sqliteNodeApplicationTarget({
        databasePlan: createSqliteDatabasePlan(project.application, relational, target.persistenceId),
        schemaSql: emitSqlite(relational),
        outboxSql: sqliteOutboxSchema,
      })
    : postgresNodeApplicationTarget({
        databasePlan: createPostgresDatabasePlan(project.application, relational, target.persistenceId),
        schemaSql: emitPostgres(relational),
        outboxSql: postgresOutboxSchema,
      });
  const files = generateApplicationPackage({
    application: project.application,
    targetName,
    ...(target.designSystemId ? { designSystemId: target.designSystemId } : {}),
    targets: [
      renderer,
      persistence,
      localNodeHostTarget({ serveFrontend: target.host !== "local-node-api" }),
      target.renderer === "react-dom"
        ? shadcnApplicationTemplateTarget()
        : expoApplicationTemplateTarget(),
    ],
  });
  return {
    files,
    manifest: generatedJson(files, "manifest"),
    ui: generatedJson(files, "ui"),
    plan: target.dialect === "sqlite"
      ? createSqliteDatabasePlan(project.application, relational, target.persistenceId)
      : createPostgresDatabasePlan(project.application, relational, target.persistenceId),
  };
}

describe("complete application target parity", () => {
  it("preserves application and UI semantics across both databases and renderers", () => {
    const outputs = [
      generate("Local"),
      generate("Expo"),
      generate("PostgresReact"),
      generate("PostgresExpo"),
    ];
    const contract = (output: (typeof outputs)[number]) => ({
      routes: output.manifest.routes,
      surfaceQueries: output.manifest.surfaceQueries,
      actions: output.manifest.actions,
      eventRoutes: output.manifest.eventRoutes,
      authentication: output.manifest.authentication,
      security: output.manifest.security,
      capabilities: output.ui.capabilities,
      surfaces: output.ui.surfaces,
    });
    for (const output of outputs.slice(1)) expect(contract(output)).toEqual(contract(outputs[0]!));

    const databaseContract = (output: (typeof outputs)[number]) => ({
      entities: output.plan.entities.map((entity) => [entity.sourceEntityId, entity.fields.map((field) => field.name)]),
      queries: output.plan.queries.map((query) => [query.sourceQueryId, query.cardinality, query.parameters.map((parameter) => parameter.name), query.authorization?.permissionName]),
      mutations: output.plan.mutations.map((mutation) => [mutation.sourceMutationId, mutation.inputs.map((input) => input.name), mutation.steps.map((step) => step.kind)]),
      outbox: output.plan.outbox,
    });
    expect(databaseContract(outputs[2]!)).toEqual(databaseContract(outputs[0]!));
    expect(databaseContract(outputs[3]!)).toEqual(databaseContract(outputs[1]!));
  }, 15_000);

  it("keeps provider and renderer packages free of private-club behavior", () => {
    const frameworkSources = [
      "packages/react-dom/src/application-host.ts",
      "packages/react-dom/src/application-target.ts",
      "packages/expo/src/application-host.ts",
      "packages/expo/src/application-target.ts",
      "packages/http-json/src/index.ts",
      "packages/postgres/src/index.ts",
      "packages/sqlite/src/index.ts",
    ].map((path) => readFileSync(resolve(path), "utf8")).join("\n");
    expect(frameworkSources).not.toMatch(/Alder|ClubApplicant|ClubAdministrator|MembershipApplication|ApproveClubMembership|RejectClubMembership|reviewApplication|reviewerRole/);

    for (const target of ["Local", "Expo", "PostgresReact", "PostgresExpo"] as const) {
      const output = generate(target);
      const server = output.files.find((file) => file.path === "server.ts")!.contents;
      expect(server).not.toMatch(/Alder|ClubApplicant|ClubAdministrator|MembershipApplication|ApproveClubMembership|RejectClubMembership|reviewApplication|reviewerRole/);
      expect(server).toContain('const action = /^\\/api\\/actions\\/([^/]+)$/');
      if (target.startsWith("Postgres")) {
        const authentication = output.files.find((file) => file.path === "src/authentication.generated.ts")!.contents;
        expect(authentication).toContain(".map((value: string) => value.trim())");
      }
    }
  }, 15_000);
});
