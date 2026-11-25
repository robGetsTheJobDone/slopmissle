import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";
import {
  ApplicationTargetCompatibilityError,
  assertPreservedScaffoldCompatibility,
  generateApplicationPackage,
  type ApplicationTargetContributor,
  type ApplicationPackageContribution,
  type ApplicationPackageContext,
} from "@slopmissle/app-generator";

function application() {
  return compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8")).application;
}

function targets(
  app = application(),
  overrides: Partial<Record<"renderer" | "persistence" | "host" | "template", ApplicationPackageContribution>> = {},
): ApplicationTargetContributor[] {
  const contributor = (
    role: "renderer" | "persistence" | "host" | "template",
  ): ApplicationTargetContributor => ({
    id: `${role}-test`,
    role,
    provides: [`${role}:test`],
    ...(role === "renderer"
      ? { uiCapabilities: lowerToUi(app).capabilities, applicationHostCapabilities: ["identity"] as const }
      : {}),
    emit: () => overrides[role] ?? {},
  });
  return [contributor("renderer"), contributor("persistence"), contributor("host")];
}

function generate(
  targetSet = targets(),
  extra: Partial<Parameters<typeof generateApplicationPackage>[0]> = {},
) {
  return generateApplicationPackage({
    application: application(),
    targetName: "Contract",
    targets: targetSet,
    ...extra,
  });
}

describe("application generator trust-boundary contracts", () => {
  it.each([
    ["empty target name", () => generate(targets(), { targetName: "" }), "target name is required"],
    ["empty contributor id", () => generate(targets().map((target, index) => index === 0 ? { ...target, id: "" } : target)), "id must be non-empty"],
    ["missing renderer", () => generate(targets().filter((target) => target.role !== "renderer")), "exactly one renderer"],
    ["duplicate host", () => generate([...targets(), { ...targets()[2]!, id: "host-two" }]), "exactly one host"],
    ["duplicate templates", () => generate([...targets(),
      { id: "template-one", role: "template", provides: [], emit: () => ({}) },
      { id: "template-two", role: "template", provides: [], emit: () => ({}) },
    ]), "at most one template"],
    ["missing requirement", () => generate(targets().map((target, index) => index === 2 ? { ...target, requires: ["missing:port"] } : target)), "requires unavailable capability"],
  ])("rejects %s", (_name, invoke, message) => {
    expect(invoke).toThrow(message);
  });

  it("reports undeclared and malformed packaged design assets before emission", () => {
    expect(() => generate(targets(), {
      designAssetFiles: {
        "design-asset.missing": { fileName: "", contentsBase64: "not base64" },
      },
    })).toThrow(/not declared[\s\S]*invalid filename or base64/);
  });

  it("reports unknown design systems and unsupported authentication hosts", () => {
    expect(() => generate(targets(), { designSystemId: "design-system.missing" }))
      .toThrow("Unknown design system");
    const authenticated = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8")).application;
    const incompatible = targets(authenticated).map((target) =>
      target.role === "renderer" ? { ...target, applicationHostCapabilities: [] } : target
    );
    expect(() => generateApplicationPackage({ application: authenticated, targetName: "Auth", targets: incompatible }))
      .toThrow("does not implement canonical identity operations");
  });

  it("wraps Error and non-Error contributor failures with target identity", () => {
    for (const thrown of [new Error("broken emitter"), "non-error failure"]) {
      const failing = targets().map((target, index) => index === 2
        ? { ...target, emit: () => { throw thrown; } }
        : target);
      expect(() => generate(failing)).toThrow(`Target host-test failed to emit: ${thrown instanceof Error ? thrown.message : thrown}`);
    }
  });

  it("renders every structured artifact with safe deterministic syntax", () => {
    const app = application();
    const contributors = targets(app);
    const generateStructured = (
      structuredFiles: NonNullable<ApplicationPackageContribution["structuredFiles"]>,
    ) => generateApplicationPackage({
      application: app,
      targetName: "Structured",
      targets: contributors.map((target) => target.role === "host"
        ? { ...target, emit: () => ({ structuredFiles }) }
        : target),
    });
    const files = generateStructured([
          { kind: "json", path: "config.json", value: JSON.parse('{"enabled":true,"count":1,"items":["x",null],"__proto__":{"safe":true}}') as unknown },
          { kind: "import", path: "src/import.ts", module: "side-effect" },
          { kind: "commonjs-proxy", path: "proxy.cjs", module: "legacy" },
          { kind: "module-reexport", path: "src/reexport.ts", module: "library", exportName: "factory" },
          { kind: "document", path: "index.html", rootId: "root", module: "/src/main.ts" },
    ]);
    const contents = Object.fromEntries(files.map((file) => [file.path, file.contents]));
    expect(contents["config.json"]).toBe('{\n  "enabled": true,\n  "count": 1,\n  "items": [\n    "x",\n    null\n  ],\n  "__proto__": {\n    "safe": true\n  }\n}\n');
    expect(contents["src/import.ts"]).toBe('import "side-effect";\n');
    expect(contents["proxy.cjs"]).toBe('module.exports = require("legacy");\n');
    expect(contents["src/reexport.ts"]).toBe('export { factory } from "library";\n');
    expect(contents["index.html"]).toContain('<div id="root"></div><script type="module" src="/src/main.ts"></script>');
    expect(() => generateStructured([
      { kind: "document", path: "index.html", rootId: "bad-id", module: "/src/main.ts" },
    ])).toThrow("Invalid document root id");

    const escapedDocument = generateStructured([
      { kind: "document", path: "index.html", rootId: "root", module: '/src/main.ts" onerror="alert(1)<unsafe>' },
    ]).find((file) => file.path === "index.html")!.contents;
    expect(escapedDocument).toContain('src="/src/main.ts&quot; onerror=&quot;alert(1)&lt;unsafe&gt;"');
    expect(escapedDocument).not.toContain(' onerror="alert(1)');

    for (const value of [
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      1n,
      Symbol("invalid"),
      () => undefined,
      { nested: undefined },
      new Date(),
      Object.assign(Object.create({ inherited: true }), { own: true }),
      new (class extends Array<string> {})("derived"),
      Object.assign(["value"], { extra: true }),
      [, "sparse"],
      Object.defineProperty({}, Symbol("hidden"), { enumerable: true, value: "secret" }),
    ]) {
      expect(() => generateStructured([
        { kind: "json", path: "invalid.json", value },
      ])).toThrow("Structured JSON artifact invalid.json is not JSON-compatible");
    }
    let getterReads = 0;
    const accessor = Object.defineProperty({}, "secret", {
      enumerable: true,
      get() { getterReads += 1; return "leaked"; },
    });
    expect(() => generateStructured([
      { kind: "json", path: "accessor.json", value: accessor },
    ])).toThrow("own enumerable data properties");
    expect(getterReads).toBe(0);
    let toJsonCalls = 0;
    const disguisedBigInt = {
      value: 1n,
      toJSON() { toJsonCalls += 1; return { safe: true }; },
    };
    expect(() => generateStructured([
      { kind: "json", path: "to-json.json", value: disguisedBigInt },
    ])).toThrow("not JSON-compatible");
    expect(toJsonCalls).toBe(0);
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    expect(() => generateStructured([
      { kind: "json", path: "cyclic.json", value: cyclic },
    ])).toThrow("cyclic value");
  });

  it("requires preserved scaffold exports to be real top-level const declarations", () => {
    const scaffold = "export const projectStyles = {};\n";
    for (const fake of [
      "// export const projectStyles = {};\n",
      "/* export const projectStyles = {}; */\n",
      "const text = `export const projectStyles = {}`;\n",
      "const projectStyles = {};\n",
      "export let projectStyles = {};\n",
      "export declare const projectStyles: {};\n",
      "export const projectStyles;\n",
    ]) {
      expect(() => assertPreservedScaffoldCompatibility("src/styles.ts", fake, scaffold))
        .toThrow("missing required exports: projectStyles");
    }
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.ts",
      "export const projectStyles = ;\n",
      scaffold,
    )).toThrow("is not valid TypeScript");
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.ts",
      "export const unrelated = 'export const projectStyles = {}';\nexport const projectStyles = {};\n",
      scaffold,
    )).not.toThrow();
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.tsx",
      "export const projectStyles = <div />;\n",
      "export const projectStyles = <div />;\n",
    )).not.toThrow();
    expect(() => assertPreservedScaffoldCompatibility(
      "src/styles.css",
      ":root { --project-color: rebeccapurple; }\n/* project-owned */\n",
      ":root { --project-color: black; }\n",
    )).not.toThrow();
  });

  it("enforces bootstrap cardinality and identifier contracts", () => {
    const host = { applicationHost: { module: "host", exportName: "start", style: { kind: "side-effect" as const, modules: ["style.css"] } } };
    const client = { applicationClient: { module: "client", exportName: "create" } };
    expect(() => generate(targets(application(), { host: { bootstrap: host } }))).toThrow("exactly one application client");
    expect(() => generate(targets(application(), { renderer: { bootstrap: host }, host: { bootstrap: host }, persistence: { bootstrap: client } })))
      .toThrow("multiple bootstrap hosts");
    expect(() => generate(targets(application(), { renderer: { bootstrap: client }, persistence: { bootstrap: client }, host: {} })))
      .toThrow("multiple application clients");
    expect(() => generate(targets(application(), {
      renderer: { bootstrap: client },
      host: { bootstrap: { applicationHost: { ...host.applicationHost, exportName: "not-valid!" } } },
    }))).toThrow("export names must be valid identifiers");
  });

  it("emits both bootstrap style modes and merges all package sections", () => {
    const client = { applicationClient: { module: "client", exportName: "createClient" } };
    const moduleStyle = generate(targets(application(), {
      renderer: { bootstrap: client, scripts: { z: "last" }, dependencies: { z: "1" }, devDependencies: { z: "1" } },
      host: { bootstrap: { applicationHost: { module: "host", exportName: "start", style: { kind: "module", module: "./styles.js" } } }, scripts: { a: "first" }, dependencies: { a: "1" }, devDependencies: { a: "1" } },
    }));
    expect(moduleStyle.find((file) => file.path === "src/application.generated.ts")?.contents)
      .toContain("projectStyles: styles.projectStyles, shellStyles, breakpoints");
    const packageJson = JSON.parse(moduleStyle.find((file) => file.path === "package.json")!.contents) as Record<string, Record<string, string>>;
    expect(Object.keys(packageJson.scripts!)).toEqual(["a", "z"]);
    expect(Object.keys(packageJson.dependencies!)).toEqual(["a", "z"]);
    expect(Object.keys(packageJson.devDependencies!)).toEqual(["a", "z"]);

    const sideEffect = generate(targets(application(), {
      renderer: { bootstrap: client },
      host: { bootstrap: { applicationHost: { module: "host", exportName: "start", style: { kind: "side-effect", modules: ["one.css", "two.css"] } } } },
    }));
    const bootstrap = sideEffect.find((file) => file.path === "src/application.generated.ts")!.contents;
    expect(bootstrap).toContain('import "one.css";\nimport "two.css";');
    expect(bootstrap).not.toContain("projectStyles:");
  });

  it("reads a declared API URL variable literally, and only a safe name", () => {
    const client = { applicationClient: { module: "client", exportName: "createClient" } };
    const host = (apiUrlEnvironment: string) => ({
      bootstrap: { applicationHost: { module: "host", exportName: "start", style: { kind: "side-effect" as const, modules: [] }, apiUrlEnvironment } },
    });
    const bootstrap = generate(targets(application(), { renderer: { bootstrap: client }, host: host("PUBLIC_API") }))
      .find((file) => file.path === "src/application.generated.ts")!.contents;
    expect(bootstrap).toContain("const apiUrl = process.env.PUBLIC_API;");
    expect(bootstrap).toContain("createApplicationClient(apiUrl === undefined ? {} : { baseUrl: apiUrl })");
    expect(bootstrap).toContain("createApplicationClient: createClient");
    expect(() => generate(targets(application(), { renderer: { bootstrap: client }, host: host("x; alert(1)") })))
      .toThrow("API URL environment variable must be an upper-case identifier");
  });

  it.each(["", "/absolute", "C:/drive", "a\\b", "a//b", "a/./b", "a/../b", "nul\0byte"])(
    "rejects unsafe output path %j",
    (path) => {
      expect(() => generate(targets(application(), { host: { files: [{ path, contents: "" }] } })))
        .toThrow(ApplicationTargetCompatibilityError);
    },
  );

  it("rejects invalid file encodings and deduplicates repeated issues", () => {
    const bad = targets(application(), { host: { files: [
      { path: "one.bin", contents: "", encoding: "binary" as "base64" },
      { path: "two.bin", contents: "", encoding: "binary" as "base64" },
    ] } });
    expect(() => generate(bad)).toThrow(/one\.bin has invalid encoding[\s\S]*two\.bin has invalid encoding/);
  });

  it("derives safe fallbacks when optional application navigation metadata is absent", () => {
    const app = application();
    app.nodes = app.nodes.filter((node) => node.kind !== "navigation");
    app.edges = app.edges.filter((edge) => edge.kind !== "routes");
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Fallback", targets: targetSet });
    expect(captured?.applicationName).toBe("LocalBistro");
    expect(captured?.manifest.navigation).toEqual({ presentation: "embedded", placement: "top" });
    expect(captured?.manifest.routes).toEqual([expect.objectContaining({ name: "index", path: "/", tab: false })]);
    expect(captured?.manifest.startRoute).toBe("index");
  });

  it("supports a view bound directly to a query and defaults missing page limits", () => {
    const app = application();
    const state = app.nodes.find((node) => node.kind === "serverState")!;
    const query = app.nodes.find((node) => node.kind === "query")!;
    const view = app.nodes.find((node) => node.kind === "view")!;
    query.parameters = query.parameters.filter((parameter) => parameter.name !== "limit");
    app.edges = app.edges.filter((edge) => !(edge.kind === "binds" && edge.from === view.id));
    app.edges.push({ kind: "binds", from: view.id, to: query.id });
    app.nodes = app.nodes.filter((node) => node.id !== state.id);
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Direct", targets: targetSet });
    expect(captured?.manifest.surfaceQueries[view.name]).toEqual(expect.objectContaining({ query: query.name, pageSize: 50 }));
  });

  it("fills a view's query parameters from the path parameters of its routes", () => {
    const app = application();
    const view = app.nodes.find((node) => node.kind === "view")!;
    const route = app.edges.find((edge) => edge.kind === "routes" && edge.to === view.id)!;
    if (route.kind === "routes") route.path = "/page/:limit/:unused";
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Routed", targets: targetSet });
    expect(captured?.manifest.surfaceQueries[view.name]?.routeArguments).toEqual({ limit: "integer" });
  });

  it("lists public queries, actions and routes in the manifest", () => {
    const app = application();
    const query = app.nodes.find((node) => node.kind === "query")!;
    if (query.kind === "query") query.public = true;
    const action = app.nodes.find((node) => node.kind === "action");
    const invoked = action && app.edges.find((edge) => edge.kind === "invokes" && edge.from === action.id);
    const mutation = invoked && app.nodes.find((node) => node.id === invoked.to);
    if (mutation?.kind === "mutation") mutation.public = true;
    const route = app.edges.find((edge) => edge.kind === "routes")!;
    if (route.kind === "routes") route.public = true;
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Open", targets: targetSet });
    expect(captured?.manifest.security.publicQueries).toEqual([query.name]);
    if (action && mutation) expect(captured?.manifest.security.publicActions).toEqual([action.name]);
    expect(captured?.manifest.routes.find((candidate) => candidate.name === (route.kind === "routes" ? route.name : ""))).toMatchObject({ public: true });
  });

  it("loads a view's further lists beside its own data", () => {
    const app = application();
    const view = app.nodes.find((node) => node.kind === "view")!;
    const query = app.nodes.find((node) => node.kind === "query")!;
    if (view.kind === "view") view.additionalData = [{ name: "others", sourceId: query.id }];
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Lists", targets: targetSet });
    expect(captured?.manifest.surfaceQueries[view.name]?.additional).toEqual({
      others: expect.objectContaining({ query: query.name }),
    });
  });

  it("omits unresolved view bindings and rejects applications with no runnable view", () => {
    const app = application();
    const view = app.nodes.find((node) => node.kind === "view")!;
    app.edges = app.edges.filter((edge) => !(edge.kind === "binds" && edge.from === view.id));
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Unbound", targets: targetSet });
    expect(captured?.manifest.surfaceQueries).not.toHaveProperty(view.name);

    const empty = application();
    empty.nodes = empty.nodes.filter((node) => node.kind !== "view" && node.kind !== "navigation" && node.kind !== "layout");
    empty.edges = empty.edges.filter((edge) => !["routes", "places", "binds"].includes(edge.kind));
    expect(() => generateApplicationPackage({ application: empty, targetName: "Empty", targets: targets(empty) }))
      .toThrow("requires at least one view surface");
  });

  it("fails closed when an action invocation no longer resolves to a mutation", () => {
    const app = application();
    const action = app.nodes.find((node) => node.kind === "action")!;
    app.edges = app.edges.filter((edge) => !(edge.kind === "invokes" && edge.from === action.id));
    expect(() => generateApplicationPackage({ application: app, targetName: "BrokenAction", targets: targets(app) }))
      .toThrow(`Action ${action.name} does not resolve to a mutation`);
  });

  it("ignores dangling optional manifest references instead of inventing authority", () => {
    const app = application();
    const designSystem = app.nodes.find((node) => node.kind === "designSystem")!;
    designSystem.tokenIds.push("missing.token");
    designSystem.assetIds.push("missing.asset");
    const capability = app.nodes.find((node) => node.kind === "capability");
    const role = app.nodes.find((node) => node.kind === "role");
    if (capability && role) {
      app.edges.push({ kind: "grants", from: role.id, to: "missing.capability" });
    }
    const navigation = app.nodes.find((node) => node.kind === "navigation")!;
    const route = app.edges.find((edge) => edge.kind === "routes" && edge.from === navigation.id)!;
    if (route.kind === "routes") route.tabRoleIds = [...(route.tabRoleIds ?? []), "missing.role"];
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "Dangling", targets: targetSet, designSystemId: designSystem.id });
    expect(captured?.manifest.designSystem?.tokenRoles).not.toContain("missing.token");
    expect(captured?.manifest.designSystem?.assets).toHaveLength(designSystem.assetIds.length - 1);
    expect(captured?.manifest.routes[0]?.tabRoles).not.toContain("missing.role");
  });

  it("requires an asset runtime whenever the canonical application declares runtime assets", () => {
    const app = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8")).application;
    expect(() => generateApplicationPackage({ application: app, targetName: "Asset", targets: targets(app) }))
      .toThrow("no asset runtime adapter");
  });

  it("selects the sole design system when no explicit selection is supplied", () => {
    const app = application();
    const systems = app.nodes.filter((node) => node.kind === "designSystem");
    app.nodes = app.nodes.filter((node) => node.kind !== "designSystem" || node.id === systems[0]!.id);
    let captured: ApplicationPackageContext | undefined;
    const targetSet = targets(app).map((target) => target.role === "host" ? {
      ...target,
      emit(context: ApplicationPackageContext) { captured = context; return {}; },
    } : target);
    generateApplicationPackage({ application: app, targetName: "SoleDesign", targets: targetSet });
    expect(captured?.manifest.designSystem?.id).toBe(systems[0]!.id);
  });
});
