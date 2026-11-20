import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ApplicationTargetCompatibilityError,
  assertPreservedScaffoldCompatibility,
  generateApplicationPackage,
  type ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import { compileProject } from "@slopmissle/dsl";
import { localNodeHostTarget } from "@slopmissle/http-json";
import { reactDomApplicationTarget } from "@slopmissle/react-dom";
import { expoApplicationTarget } from "@slopmissle/expo";
import { s3BlobApplicationTarget } from "@slopmissle/blob-s3";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabasePlan, emitSqlite, sqliteNodeApplicationTarget } from "@slopmissle/sqlite";
import { shadcnApplicationTemplateTarget } from "@slopmissle/template-shadcn";
import { expoApplicationTemplateTarget } from "@slopmissle/template-expo";

function project() {
  return compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
}

function authenticatedProject() {
  return compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
}

describe("composable complete application generation", () => {
  it("accepts resolved filesystem paths when checking preserved scaffolds", () => {
    expect(() => assertPreservedScaffoldCompatibility(
      "/tmp/generated-project/src/styles.ts",
      "export const projectStyles = {};",
      "export const projectStyles = {};",
    )).not.toThrow();
  });

  it("rejects stale project-owned scaffolds before runtime", () => {
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.ts",
      "export const projectStyles = {};\n",
      "export const projectStyles = {};\nexport const requiredContract = {};\n",
    )).toThrow("missing required exports: requiredContract");
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.ts",
      "export const projectStyles = {};\nexport const requiredContract = {};\n",
      "export const projectStyles = {};\nexport const requiredContract = {};\n",
    )).not.toThrow();
  });

  it("keeps the Expo target declarative while generic bootstrap composition is introduced", () => {
    const compiled = project();
    const target = compiled.targets.find((candidate) => candidate.name === "Expo")!;
    const relational = lowerToRelational(compiled.application, {
      persistenceId: target.persistenceId,
    });
    const files = generateApplicationPackage({
      application: compiled.application,
      targetName: target.name,
      ...(target.designSystemId === undefined ? {} : { designSystemId: target.designSystemId }),
      targets: [
        expoApplicationTarget(),
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(
            compiled.application,
            relational,
            target.persistenceId,
          ),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget({ serveFrontend: false }),
        expoApplicationTemplateTarget(),
      ],
    });
    const paths = files.map((file) => file.path);
    expect(paths).toEqual(expect.arrayContaining([
      "app.json",
      "index.js",
      "metro.config.cjs",
      "src/application.generated.ts",
      "src/styles.ts",
      "src/shell-styles.generated.ts",
      "src/renderer-template.generated.ts",
      "src/persistence.generated.ts",
      "server.ts",
    ]));
    expect(paths).not.toContain("src/node-crypto-native.ts");
    expect(paths).not.toContain("src/mobile.tsx");
    const bootstrap = files.find((file) => file.path === "src/application.generated.ts")!.contents;
    expect(bootstrap).toContain('from "@slopmissle/expo/application-host"');
    expect(bootstrap).toContain('from "@slopmissle/http-json"');
    expect(bootstrap).not.toMatch(/api\/queries|api\/actions|authentication|approved|rejected/i);
    // Metro inlines only a literal env access, so the entry point reads it.
    expect(bootstrap).toContain("const apiUrl = process.env.EXPO_PUBLIC_API_URL;");
    expect(bootstrap).toContain("createApplicationClient: createClient");
    // With no web frontend, the API host serves design assets itself.
    const server = files.find((file) => file.path === "server.ts")!.contents;
    expect(server).toContain('import { readFile } from "node:fs/promises";');
    expect(server).toContain("/^\\/assets\\/([A-Za-z0-9][A-Za-z0-9._-]*)$/");
    expect(server).toContain('".svg": "image/svg+xml"');
    const packageJson = files.find((file) => file.path === "package.json")!.contents;
    expect(packageJson).not.toContain("expo-image-picker");
    const expoTargetSource = readFileSync(resolve("packages/expo/src/application-target.ts"), "utf8");
    const expoHostSource = readFileSync(resolve("packages/expo/src/application-host.ts"), "utf8");
    expect(expoTargetSource).not.toContain("contents:");
    expect(expoTargetSource).not.toMatch(/review|approved|rejected|api\/queries|api\/actions/i);
    expect(expoHostSource).not.toMatch(/reviewApplication|reviewerRole|MembershipApplication|ClubApplicant|ClubAdministrator/i);
    expect(expoHostSource).not.toContain('import * as ImagePicker from "expo-image-picker"');
    expect(files.find((file) => file.path === "src/styles.ts")?.writeMode).toBe("preserve");
    expect(files.find((file) => file.path === "src/shell-styles.generated.ts")?.writeMode).toBeUndefined();
    expect(files.find((file) => file.path === "src/styles.ts")?.contents).toContain(
      '"ui.restaurant-row"',
    );
  });

  it("composes renderer, persistence, and host targets without pair-specific glue", () => {
    const compiled = project();
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(compiled.application, {
      persistenceId: target.persistenceId,
    });
    const files = generateApplicationPackage({
      application: compiled.application,
      targetName: target.name,
      ...(target.designSystemId === undefined ? {} : { designSystemId: target.designSystemId }),
      designAssetFiles: {
        "design-asset.local-bistro.mark": {
          fileName: "local-bistro-mark.svg",
          contentsBase64: readFileSync(
            resolve("examples/restaurant-sqlite/assets/local-bistro-mark.svg"),
          ).toString("base64"),
        },
      },
      targets: [
        reactDomApplicationTarget(),
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(
            compiled.application,
            relational,
            target.persistenceId,
          ),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget(),
        shadcnApplicationTemplateTarget(),
      ],
    });

    expect(files.map((file) => file.path)).toEqual(expect.arrayContaining([
      "src/generated.ts",
      "src/application.generated.ts",
      "src/persistence.generated.ts",
      "server.ts",
      "package.json",
      "src/renderer-template.generated.tsx",
      "src/renderer-template.config.generated.ts",
      "src/theme.generated.css",
      "src/styles.css",
      "index.html",
      "vite.config.ts",
    ]));
    expect(files.map((file) => file.path)).not.toContain("src/client.ts");
    expect(files.map((file) => file.path)).not.toContain("src/node-crypto-browser.ts");
    const bootstrap = files.find((file) => file.path === "src/application.generated.ts")!.contents;
    const persistence = files.find(
      (file) => file.path === "src/persistence.generated.ts",
    )!.contents;
    const host = files.find((file) => file.path === "server.ts")!.contents;
    expect(bootstrap).toContain('from "@slopmissle/react-dom/application-host"');
    expect(bootstrap).toContain('from "@slopmissle/http-json"');
    expect(bootstrap).toContain('import "./styles.css"');
    expect(bootstrap).not.toMatch(/api\/queries|api\/actions|authentication|principal|review|approved|rejected/i);
    const reactTargetSource = readFileSync(resolve("packages/react-dom/src/application-target.ts"), "utf8");
    const reactHostSource = readFileSync(resolve("packages/react-dom/src/application-host.ts"), "utf8");
    expect(reactTargetSource).not.toContain("contents:");
    expect(reactTargetSource).not.toMatch(/review|approved|rejected|api\/queries|api\/actions/i);
    expect(reactHostSource).not.toMatch(/reviewApplication|reviewerRole|MembershipApplication|ClubApplicant|ClubAdministrator/i);
    expect(persistence).toContain("createSqliteDatabaseAdapter");
    expect(persistence).toContain("createSqliteOutboxAdapter");
    expect(persistence).not.toContain("react");
    expect(host).toContain("createGeneratedPersistence");
    expect(host).toContain("await events.start()");
    expect(host).toContain('url.pathname === "/api/events"');
    expect(host).toContain("manifest.security.queryRoles");
    expect(host).toContain("manifest.security.queryAuthorization");
    expect(host).toContain("applicationPrincipal(principal!)");
    expect(host).toContain("persistence.get<Record<string, unknown>>");
    expect(host).not.toContain("createSqliteDatabaseAdapter");
    const generated = files.find((file) => file.path === "src/generated.ts")!.contents;
    expect(generated).toContain('"RestaurantActiveChanged"');
    expect(generated).toContain('"ListRestaurants"');
    expect(generated).toContain('"startRoute": "restaurants"');
    expect(generated).toContain('"path": "/story"');
    expect(generated).toContain('"surface": "BistroStory"');
    expect(generated).toContain('"id": "design-system.local-bistro"');
    expect(generated).toContain('"kind": "logo"');
    expect(generated).toMatch(/"source": "\/assets\/local-bistro-mark\.[a-f0-9]{12}\.svg"/);
    expect(files).toContainEqual(expect.objectContaining({
      path: expect.stringMatching(/^public\/assets\/local-bistro-mark\.[a-f0-9]{12}\.svg$/),
      encoding: "base64",
    }));
    expect(files.find((file) => file.path === "src/styles.css")?.writeMode).toBe("preserve");
    const styles = files.find((file) => file.path === "src/styles.css")!.contents;
    expect(styles).toContain("Project-owned styles for LocalBistro");
    expect(styles).toContain('[data-slopmissle-recipe="text"]');
    expect(styles).toContain("@import \"./theme.generated.css\"");
  });

  it("composes the deployment-selected asset adapter into the generated host", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(compiled.application, { persistenceId: target.persistenceId });
    const adapterId = compiled.application.edges.find(
      (edge) => edge.kind === "bindsBlobAdapter" && edge.from === target.deploymentId,
    )!.to;
    const files = generateApplicationPackage({
      application: compiled.application,
      targetName: target.name,
      targets: [
        reactDomApplicationTarget(),
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(compiled.application, relational, target.persistenceId),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget(),
        shadcnApplicationTemplateTarget(),
        s3BlobApplicationTarget({ adapterId }),
      ],
    });
    const assets = files.find((file) => file.path === "src/assets.generated.ts")!.contents;
    const server = files.find((file) => file.path === "server.ts")!.contents;
    expect(assets).toContain("createAssetRuntime");
    expect(assets).toContain('process.env["S3_BUCKET"]');
    expect(assets).toContain("...(endpoint ? { endpoint } : {})");
    expect(assets).not.toContain("endpoint: undefined");
    expect(server).toContain("createGeneratedAssetRuntime");
    expect(server).toContain("createHttpJsonAssetRequestHandler");
  });

  it.each([
    ["React DOM", reactDomApplicationTarget()],
    ["Expo", expoApplicationTarget()],
  ])("advertises canonical identity-host support for authenticated %s generation", (_name, renderer) => {
    expect(renderer.applicationHostCapabilities).toContain("identity");
  });

  it("generates membership review through ordinary graph routes and bindings only", () => {
    const compiled = authenticatedProject();
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(compiled.application, {
      persistenceId: target.persistenceId,
    });
    const renderer = reactDomApplicationTarget();
    const files = generateApplicationPackage({
      application: compiled.application,
      targetName: target.name,
      ...(target.designSystemId === undefined ? {} : { designSystemId: target.designSystemId }),
      targets: [
        renderer,
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(compiled.application, relational, target.persistenceId),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget(),
        shadcnApplicationTemplateTarget(),
      ],
    });
    const generated = files.find((file) => file.path === "src/generated.ts")!.contents;
    const server = files.find((file) => file.path === "server.ts")!.contents;
    const authentication = files.find((file) => file.path === "src/authentication.generated.ts")!.contents;
    expect(authentication).toContain(".map((role: string) => role.trim())");
    expect(generated).toContain('"ApplyForClubMembership": "SubmitMembershipApplication"');
    expect(generated).toContain('"ApproveClubMembership": "ApproveMembershipApplication"');
    expect(generated).toContain('"RejectClubMembership": "RejectMembershipApplication"');
    expect(generated).toContain('"action": "ApproveClubMembership"');
    expect(generated).toContain('"action": "RejectClubMembership"');
    expect(server).toContain('const action = /^\\/api\\/actions\\/([^/]+)$/');
    expect(server).not.toMatch(/auth\/applications|listApplications|reviewApplication|reviewerRole/);
    expect(authentication).not.toMatch(/application|approval|review|ClubApplicant|ClubMember|ClubAdministrator/i);
  });

  it("rejects target sets whose renderer cannot satisfy the generated UI", () => {
    const compiled = project();
    const renderer: ApplicationTargetContributor = {
      id: "text-only",
      role: "renderer",
      provides: ["renderer:text"],
      uiCapabilities: ["accessibility"],
      emit: () => ({}),
    };
    const persistence: ApplicationTargetContributor = {
      id: "memory",
      role: "persistence",
      provides: ["persistence:runtime"],
      emit: () => ({}),
    };
    const host: ApplicationTargetContributor = {
      id: "test-host",
      role: "host",
      provides: ["host:test"],
      requires: ["persistence:runtime"],
      emit: () => ({}),
    };
    expect(() => generateApplicationPackage({
      application: compiled.application,
      targetName: "Test",
      targets: [renderer, persistence, host],
    })).toThrow(ApplicationTargetCompatibilityError);
  });

  it("rejects a selected template whose tokens cannot cover the authored UI", () => {
    const compiled = project();
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const application = {
      ...compiled.application,
      nodes: compiled.application.nodes.filter((node) =>
        node.kind !== "designToken" || node.role !== "layout.spacing"
      ),
    };
    const relational = lowerToRelational(application, {
      persistenceId: target.persistenceId,
    });
    expect(() => generateApplicationPackage({
      application,
      targetName: target.name,
      targets: [
        reactDomApplicationTarget(),
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(
            application,
            relational,
            target.persistenceId,
          ),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget(),
        shadcnApplicationTemplateTarget(),
      ],
    })).toThrow("layout.spacing");
  });

  it("rejects traversal, reserved collisions, unsafe structured artifacts, and dependency conflicts", () => {
    const compiled = project();
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(compiled.application, { persistenceId: target.persistenceId });
    const renderer = reactDomApplicationTarget();
    const persistence = sqliteNodeApplicationTarget({
      databasePlan: createSqliteDatabasePlan(compiled.application, relational, target.persistenceId),
      schemaSql: emitSqlite(relational),
    });
    const host = localNodeHostTarget();
    const generate = (targets: readonly ApplicationTargetContributor[]) => generateApplicationPackage({
      application: compiled.application, targetName: "Adversarial", targets: [...targets, shadcnApplicationTemplateTarget()],
    });
    const amend = (contributor: ApplicationTargetContributor, contribution: ReturnType<ApplicationTargetContributor["emit"]>): ApplicationTargetContributor => ({
      ...contributor,
      emit(context) {
        const original = contributor.emit(context);
        return {
          ...original,
          ...contribution,
          files: [...(original.files ?? []), ...(contribution.files ?? [])],
          structuredFiles: [...(original.structuredFiles ?? []), ...(contribution.structuredFiles ?? [])],
          dependencies: { ...(original.dependencies ?? {}), ...(contribution.dependencies ?? {}) },
        };
      },
    });
    expect(() => generate([renderer, persistence, amend(host, { files: [{ path: "../escape.ts", contents: "" }] })])).toThrow("normalized relative path");
    expect(() => generate([renderer, persistence, amend(host, { files: [{ path: "package.json", contents: "{}" }] })])).toThrow("both emit package.json");
    expect(() => generate([renderer, persistence, amend(host, { structuredFiles: [{ kind: "module-reexport", path: "src/bad.ts", module: "x", exportName: "x;evil()" }] })]))
      .toThrow("Invalid module re-export name");
    expect(() => generate([
      amend(renderer, { dependencies: { shared: "1" } }), persistence, amend(host, { dependencies: { shared: "2" } }),
    ])).toThrow("disagree on dependencies.shared");
  });

  it("isolates contributor contexts and emits deterministic path and package-key order", () => {
    const compiled = project();
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(compiled.application, { persistenceId: target.persistenceId });
    const rendererBase = reactDomApplicationTarget();
    const renderer: ApplicationTargetContributor = {
      ...rendererBase,
      emit(context) {
        const result = rendererBase.emit(context);
        context.manifest.applicationName = "poisoned";
        return { ...result, dependencies: { zed: "1", alpha: "1", ...(result.dependencies ?? {}) } };
      },
    };
    const persistence = sqliteNodeApplicationTarget({
      databasePlan: createSqliteDatabasePlan(compiled.application, relational, target.persistenceId), schemaSql: emitSqlite(relational),
    });
    const hostBase = localNodeHostTarget();
    const host: ApplicationTargetContributor = {
      ...hostBase,
      emit(context) {
        if (context.manifest.applicationName === "poisoned") throw new Error("context leaked");
        return hostBase.emit(context);
      },
    };
    const template = shadcnApplicationTemplateTarget();
    const first = generateApplicationPackage({ application: compiled.application, targetName: "Stable", targets: [renderer, persistence, host, template] });
    const second = generateApplicationPackage({ application: compiled.application, targetName: "Stable", targets: [template, host, persistence, renderer] });
    expect(first).toEqual(second);
    expect(first.map((file) => file.path)).toEqual([...first.map((file) => file.path)].sort());
    const packageJson = JSON.parse(first.find((file) => file.path === "package.json")!.contents) as { dependencies: Record<string, string> };
    expect(Object.keys(packageJson.dependencies)).toEqual([...Object.keys(packageJson.dependencies)].sort());
  });
});
