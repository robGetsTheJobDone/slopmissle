import { describe, expect, it } from "vitest";
import ts from "typescript";
import { compile, compileProject } from "@slopmissle/dsl";
import { assembleRuntime } from "@slopmissle/runtime";
import {
  createRuntimeCodecDocument,
  emitHttpJsonClient,
  emitOpenApi,
  emitRuntimeCodecs,
  emitRuntimeEntrypoints,
  emitRuntimeTransport,
  emitRuntimeTransportConformanceHarness,
  emitTypeScript,
  emitRuntimeBootstrap,
  emitRuntimeLifecycleHost,
  emitRuntimeDiagnostics,
  emitAdapterConformanceHarness,
  emitApplicationRuntimeComposition,
} from "@slopmissle/typescript";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Node } from "@slopmissle/ir";

describe("TypeScript emitter contracts", () => {
  it("emits valid JavaScript operators for append and has and preserves conditional unions", () => {
    const application = compile("app OperatorEmission");
    const stringType = { kind: "primitive", name: "string" } as const;
    const booleanType = { kind: "primitive", name: "boolean" } as const;
    const listType = { kind: "list", item: stringType } as const;
    application.nodes.push(
      {
        id: "function.append", kind: "function", name: "Append", parameters: [
          { name: "left", valueType: listType }, { name: "right", valueType: stringType },
        ], resultType: listType, purity: "pure", determinism: "deterministic",
        body: {
          kind: "binary", operator: "append",
          left: { kind: "path", root: "left", segments: [], target: { kind: "parameter", ownerId: "function.append", name: "left" } },
          right: { kind: "path", root: "right", segments: [], target: { kind: "parameter", ownerId: "function.append", name: "right" } },
        },
      },
      {
        id: "function.has", kind: "function", name: "Has", parameters: [
          { name: "input", valueType: { kind: "object", fields: [{ name: "key", valueType: stringType }] } },
          { name: "key", valueType: stringType },
        ], resultType: booleanType, purity: "pure", determinism: "deterministic",
        body: {
          kind: "binary", operator: "has",
          left: { kind: "path", root: "input", segments: [], target: { kind: "parameter", ownerId: "function.has", name: "input" } },
          right: { kind: "path", root: "key", segments: [], target: { kind: "parameter", ownerId: "function.has", name: "key" } },
        },
      },
      {
        id: "function.now", kind: "function", name: "CurrentTime", parameters: [],
        resultType: { kind: "primitive", name: "timestamp" }, purity: "pure", determinism: "deterministic",
        body: { kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [] },
      },
      {
        id: "function.vector", kind: "function", name: "VectorMath", parameters: [
          { name: "values", valueType: { kind: "list", item: { kind: "primitive", name: "decimal" } } },
        ], resultType: { kind: "primitive", name: "decimal" }, purity: "pure", determinism: "deterministic",
        body: { kind: "aggregate", function: "sum", operand: { kind: "unary", operator: "-", operand: { kind: "path", root: "values", segments: [], target: { kind: "parameter", ownerId: "function.vector", name: "values" } } } },
      },
      {
        id: "function.contains", kind: "function", name: "Contains", parameters: [
          { name: "values", valueType: listType }, { name: "value", valueType: stringType },
        ], resultType: booleanType, purity: "pure", determinism: "deterministic",
        body: { kind: "binary", operator: "contains", left: { kind: "path", root: "values", segments: [], target: { kind: "parameter", ownerId: "function.contains", name: "values" } }, right: { kind: "path", root: "value", segments: [], target: { kind: "parameter", ownerId: "function.contains", name: "value" } } },
      },
      {
        id: "function.shape", kind: "function", name: "Shape", parameters: [],
        resultType: { kind: "object", fields: [{ name: "items", valueType: listType }] }, purity: "pure", determinism: "deterministic",
        body: { kind: "object", fields: [{ name: "items", value: { kind: "list", items: [{ kind: "literal", value: "x" }] } }] },
      },
      {
        id: "function.logic", kind: "function", name: "Logic", parameters: [
          { name: "left", valueType: booleanType }, { name: "right", valueType: booleanType },
        ], resultType: booleanType, purity: "pure", determinism: "deterministic",
        body: { kind: "binary", operator: "or", left: { kind: "path", root: "left", segments: [], target: { kind: "parameter", ownerId: "function.logic", name: "left" } }, right: { kind: "binary", operator: "and", left: { kind: "path", root: "left", segments: [], target: { kind: "parameter", ownerId: "function.logic", name: "left" } }, right: { kind: "unary", operator: "not", operand: { kind: "path", root: "right", segments: [], target: { kind: "parameter", ownerId: "function.logic", name: "right" } } } } },
      },
      {
        id: "function.scalar-aggregate", kind: "function", name: "ScalarAggregate", parameters: [
          { name: "value", valueType: { kind: "primitive", name: "decimal" } },
        ], resultType: { kind: "primitive", name: "decimal" }, purity: "pure", determinism: "deterministic",
        body: { kind: "aggregate", function: "maximum", operand: { kind: "path", root: "value", segments: [], target: { kind: "parameter", ownerId: "function.scalar-aggregate", name: "value" } } },
      },
      {
        id: "function.vector-count", kind: "function", name: "VectorCount", parameters: [
          { name: "values", valueType: listType },
        ], resultType: { kind: "primitive", name: "integer" }, purity: "pure", determinism: "deterministic",
        body: { kind: "path", root: "values", segments: ["count"], target: { kind: "parameter", ownerId: "function.vector-count", name: "values" } },
      },
      {
        id: "function.external-call", kind: "function", name: "ExternalCall", parameters: [],
        resultType: stringType, purity: "pure", determinism: "deterministic",
        body: { kind: "call", callee: { kind: "externFunction", id: "extern.missing", name: "format" }, arguments: [{ kind: "literal", value: "x" }] },
      },
      {
        id: "function.session", kind: "function", name: "SessionId", parameters: [],
        resultType: stringType, purity: "pure", determinism: "deterministic",
        body: { kind: "path", root: "session", segments: ["user", "id"], target: { kind: "session", name: "session" } },
      },
      {
        id: "function.vector-binary", kind: "function", name: "VectorBinary", parameters: [
          { name: "values", valueType: { kind: "list", item: { kind: "primitive", name: "decimal" } } },
          { name: "scalar", valueType: { kind: "primitive", name: "decimal" } },
        ], resultType: { kind: "list", item: { kind: "primitive", name: "decimal" } }, purity: "pure", determinism: "deterministic",
        body: { kind: "binary", operator: "+", left: { kind: "path", root: "scalar", segments: [], target: { kind: "parameter", ownerId: "function.vector-binary", name: "scalar" } }, right: { kind: "path", root: "values", segments: [], target: { kind: "parameter", ownerId: "function.vector-binary", name: "values" } } },
      },
      {
        id: "function.vector-map", kind: "function", name: "VectorMap", parameters: [
          { name: "items", valueType: { kind: "list", item: { kind: "object", fields: [{ name: "amount", valueType: { kind: "primitive", name: "decimal" } }] } } },
        ], resultType: { kind: "list", item: { kind: "primitive", name: "decimal" } }, purity: "pure", determinism: "deterministic",
        body: { kind: "path", root: "items", segments: ["amount"], target: { kind: "parameter", ownerId: "function.vector-map", name: "items" } },
      },
      {
        id: "function.vector-not", kind: "function", name: "VectorNot", parameters: [
          { name: "values", valueType: { kind: "list", item: booleanType } },
        ], resultType: { kind: "list", item: booleanType }, purity: "pure", determinism: "deterministic",
        body: { kind: "unary", operator: "not", operand: { kind: "path", root: "values", segments: [], target: { kind: "parameter", ownerId: "function.vector-not", name: "values" } } },
      },
    );
    const generated = emitTypeScript(application);
    expect(generated).toContain("Array.isArray($left)");
    expect(generated).toContain("Object.hasOwn(input, key)");
    expect(generated).toContain("new Date().toISOString()");
    expect(generated).toContain('slopmissleAppVectorAggregate("sum"');
    expect(generated).toContain("values.includes(value)");
    expect(generated).toContain('return { "items": ["x"] }');
    expect(generated).toContain("(left || (left && !right))");
    expect(generated).toContain('runtime.aggregate("maximum", value)');
    expect(generated).toContain("return values.length");
    expect(generated).toContain('return format("x")');
    expect(generated).toContain("return principal.id");
    expect(generated).toContain("slopmissleAppVectorBinary(scalar, values");
    expect(generated).toContain("items.map(($item) => $item.amount)");
    expect(generated).toContain("values.map(($value) => !$value)");
    expect(generated).not.toMatch(/\sappend\s|\shas\s/);
    const transpiled = ts.transpileModule(generated, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      reportDiagnostics: true,
    });
    expect(transpiled.diagnostics?.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)).toEqual([]);
  });

  it("keeps codecs, clients, entrypoints, transports, conformance, and OpenAPI deterministic and security-aligned", () => {
    const project = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
    const target = project.targets.find((candidate) => candidate.name === "Local")!;
    const manifest = assembleRuntime(project.application, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
      ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
    });
    const emissions = [
      emitTypeScript(project.application),
      emitRuntimeCodecs(project.application, manifest),
      emitHttpJsonClient(project.application),
      emitRuntimeEntrypoints(project.application, manifest),
      emitRuntimeTransport(project.application, manifest),
      emitRuntimeTransportConformanceHarness(project.application, manifest),
    ];
    expect(emissions).toEqual([
      emitTypeScript(project.application),
      emitRuntimeCodecs(project.application, manifest),
      emitHttpJsonClient(project.application),
      emitRuntimeEntrypoints(project.application, manifest),
      emitRuntimeTransport(project.application, manifest),
      emitRuntimeTransportConformanceHarness(project.application, manifest),
    ]);
    const codecs = createRuntimeCodecDocument(project.application, manifest);
    expect(codecs.entrypoints.length).toBeGreaterThan(0);
    const openApi = JSON.parse(emitOpenApi(project.application, manifest)) as {
      paths: Record<string, { post?: { parameters?: Array<{ name: string; required: boolean }>; security?: unknown } }>;
      components: { schemas: Record<string, unknown> };
    };
    for (const policy of manifest.idempotencyPolicies.filter((candidate) => candidate.requirement === "required")) {
      const entrypoint = codecs.entrypoints.find((candidate) => candidate.name === policy.targetName);
      if (!entrypoint) continue;
      const plural = entrypoint.kind === "query" ? "queries" : entrypoint.kind === "action" ? "actions" : "jobs";
      expect(openApi.paths[`/runtime/${plural}/${encodeURIComponent(entrypoint.name)}`]?.post?.parameters)
        .toContainEqual(expect.objectContaining({ name: "idempotency-key", required: true }));
    }
    if (project.application.nodes.some((node) => node.kind === "asset" && node.access !== "public")) {
      expect(openApi.paths["/assets/{assetId}/download"]?.post?.security).toBeDefined();
    }
  }, 15_000);

  it("emits coherent empty-boundary artifacts with explicit module overrides", () => {
    const empty = compile("app EmptyBoundary");
    const compiled = compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const manifest = assembleRuntime(compiled.application, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
    });
    const codecs = createRuntimeCodecDocument(empty, manifest);
    expect(codecs.entrypoints).toEqual([]);
    expect(codecs.definitions.Principal).toBeDefined();
    expect(emitTypeScript(empty)).toContain("ApplicationAssetName = never");
    expect(emitRuntimeCodecs(empty, manifest)).toContain("runtimeCodecDocument");
    expect(emitHttpJsonClient(empty, {
      applicationModuleSpecifier: "virtual:application",
      codecsModuleSpecifier: "virtual:codecs",
    })).toContain('from "virtual:application"');
    expect(emitRuntimeEntrypoints(empty, manifest, {
      applicationModuleSpecifier: "virtual:application",
      lifecycleModuleSpecifier: "virtual:lifecycle",
    })).toContain('from "virtual:lifecycle"');
    expect(emitRuntimeTransport(empty, manifest, {
      entrypointsModuleSpecifier: "virtual:entrypoints",
      codecsModuleSpecifier: "virtual:codecs",
    })).toContain('from "virtual:entrypoints"');
    expect(emitRuntimeTransportConformanceHarness(empty, manifest, {
      transportModuleSpecifier: "virtual:transport",
      entrypointsModuleSpecifier: "virtual:entrypoints",
    })).toContain('from "virtual:transport"');
    const openApi = JSON.parse(emitOpenApi(empty, manifest)) as { info: { title: string }; paths: object };
    expect(openApi.info.title).toBe("EmptyBoundary Runtime API");
    expect(openApi.paths).toEqual({});
  });

  it("emits every runtime assembly artifact and provider-neutral conformance contract", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const manifest = assembleRuntime(compiled.application, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
    });
    expect(emitRuntimeBootstrap(manifest)).toContain("bootstrapRuntime");
    expect(emitRuntimeLifecycleHost(manifest)).toContain("createApplicationRuntimeHost");
    expect(emitRuntimeDiagnostics(manifest)).toContain("createApplicationDiagnostics");
    expect(emitAdapterConformanceHarness(manifest)).toContain("runAdapterConformance");
    expect(emitApplicationRuntimeComposition(manifest)).toContain("composeApplicationRuntime");
  });

  it("describes asset and authentication routes for cookie and bearer deployments", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
    for (const target of compiled.targets) {
      const manifest = assembleRuntime(compiled.application, {
        name: target.name,
        persistenceId: target.persistenceId,
        dialect: target.dialect,
        ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
      });
      const document = JSON.parse(emitOpenApi(compiled.application, manifest)) as {
        paths: Record<string, unknown>;
        components: { securitySchemes?: { applicationSession?: { type: string } } };
      };
      expect(document.paths).toHaveProperty("/assets/{assetId}/download");
      expect(document.paths).toHaveProperty("/assets/uploads/{grant}");
      expect(document.components.securitySchemes?.applicationSession).toBeDefined();
      expect(emitRuntimeEntrypoints(compiled.application, manifest)).toContain("runtimeEntrypointManifest");
      expect(emitRuntimeTransport(compiled.application, manifest)).toContain("runtimeTransportManifest");
      expect(emitApplicationRuntimeComposition(manifest)).toContain("composeApplicationRuntime");
    }
    const publicApplication = structuredClone(compiled.application);
    publicApplication.authentication = null;
    for (const asset of publicApplication.nodes.filter((node) => node.kind === "asset")) asset.access = "public";
    const target = compiled.targets[0]!;
    const publicManifest = assembleRuntime(publicApplication, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
      ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
    });
    const publicDocument = JSON.parse(emitOpenApi(publicApplication, publicManifest, { basePath: "/v1/" })) as {
      paths: Record<string, { get?: { security?: unknown } }>;
      components: { securitySchemes?: unknown };
    };
    expect(publicDocument.components.securitySchemes).toBeUndefined();
    expect(publicDocument.paths["/assets/{assetId}"]?.get?.security).toBeUndefined();
    expect(Object.keys(publicDocument.paths)).toContain("/v1/queries/SearchRestaurants");
  });

  it("preserves every canonical type and query-expression shape in codecs and TypeScript", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
    const ir = compiled.application;
    const entity = ir.nodes.find((node) => node.kind === "entity")!;
    const query = structuredClone(ir.nodes.find((node) => node.kind === "query")!);
    const stringType = { kind: "primitive", name: "string" } as const;
    const variants: Array<Extract<Node, { kind: "type" }>> = [
      { id: "type.literal-null", kind: "type", name: "LiteralNull", value: { kind: "literal", value: null } },
      { id: "type.literal-string", kind: "type", name: "LiteralString", value: { kind: "literal", value: "only" } },
      { id: "type.literal-boolean", kind: "type", name: "LiteralBoolean", value: { kind: "literal", value: true } },
      { id: "type.literal-integer", kind: "type", name: "LiteralInteger", value: { kind: "literal", value: 1 } },
      { id: "type.literal-decimal", kind: "type", name: "LiteralDecimal", value: { kind: "literal", value: 1.5 } },
      { id: "type.optional", kind: "type", name: "OptionalText", value: { kind: "optional", value: stringType } },
      { id: "type.list", kind: "type", name: "TextList", value: { kind: "list", item: stringType } },
      { id: "type.reference", kind: "type", name: "EntityReference", value: { kind: "reference", entityId: entity.id } },
      { id: "type.missing-reference", kind: "type", name: "MissingReference", value: { kind: "reference", entityId: "entity.missing" } },
      { id: "type.object", kind: "type", name: "ObjectValue", value: { kind: "object", fields: [{ name: "value", valueType: stringType }] } },
      { id: "type.union", kind: "type", name: "UnionValue", value: { kind: "union", members: [stringType, { kind: "primitive", name: "integer" as const }] } },
      { id: "type.named", kind: "type", name: "NamedValue", value: { kind: "named", typeId: "type.literal-string" } },
      { id: "type.missing-named", kind: "type", name: "MissingNamed", value: { kind: "named", typeId: "type.missing" } },
    ];
    ir.nodes.push(...variants);
    query.id = "query.expression-matrix";
    query.name = "ExpressionMatrix";
    query.cardinality = "many";
    query.resultType = undefined;
    query.selections = [
      { name: "nullValue", expression: { kind: "literal", value: null } },
      { name: "integerValue", expression: { kind: "literal", value: 1 } },
      { name: "decimalValue", expression: { kind: "literal", value: 1.5 } },
      { name: "stringValue", expression: { kind: "literal", value: "value" } },
      { name: "booleanValue", expression: { kind: "literal", value: true } },
      { name: "countValue", expression: { kind: "aggregate", function: "count", operand: { kind: "list", items: [] } } },
      { name: "sumValue", expression: { kind: "aggregate", function: "sum", operand: { kind: "list", items: [{ kind: "literal", value: 1 }] } } },
      { name: "notValue", expression: { kind: "unary", operator: "not", operand: { kind: "literal", value: true } } },
      { name: "negativeValue", expression: { kind: "unary", operator: "-", operand: { kind: "literal", value: 1 } } },
      { name: "appendValue", expression: { kind: "binary", operator: "append", left: { kind: "literal", value: "a" }, right: { kind: "literal", value: "b" } } },
      { name: "mathValue", expression: { kind: "binary", operator: "+", left: { kind: "literal", value: 1 }, right: { kind: "literal", value: 2 } } },
      { name: "compareValue", expression: { kind: "binary", operator: "==", left: { kind: "literal", value: 1 }, right: { kind: "literal", value: 1 } } },
      { name: "callValue", expression: { kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [] } },
      { name: "conditionalValue", expression: { kind: "conditional", condition: { kind: "literal", value: true }, whenTrue: { kind: "literal", value: 1 }, whenFalse: { kind: "literal", value: "no" } } },
      { name: "objectValue", expression: { kind: "object", fields: [{ name: "nested", value: { kind: "literal", value: true } }] } },
      { name: "emptyList", expression: { kind: "list", items: [] } },
      { name: "listValue", expression: { kind: "list", items: [{ kind: "literal", value: "x" }] } },
      { name: "unknownPath", expression: { kind: "path", root: "missing", segments: [], target: { kind: "builtin", name: "missing" } } },
    ];
    ir.nodes.push(query);
    const reads = ir.edges.find((edge) => edge.kind === "reads" && edge.from !== query.id && edge.to === entity.id);
    if (reads) ir.edges.push({ ...reads, from: query.id });
    for (const [suffix, cardinality] of [["one", "one"], ["optional", "optionalOne"]] as const) {
      const variant = structuredClone(query);
      variant.id = `query.expression-${suffix}`;
      variant.name = `Expression${suffix === "one" ? "One" : "Optional"}`;
      variant.cardinality = cardinality;
      ir.nodes.push(variant);
      if (reads) ir.edges.push({ ...reads, from: variant.id });
    }
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const event = ir.nodes.find((node) => node.kind === "event");
    if (event?.kind === "event" && event.fields[0]) event.fields[0].required = false;
    const manifest = assembleRuntime(ir, { name: target.name, persistenceId: target.persistenceId, dialect: target.dialect });
    const document = createRuntimeCodecDocument(ir, manifest);
    expect(document.definitions).toEqual(expect.objectContaining({
      LiteralNull: { type: "null" },
      LiteralString: { type: "string", enum: ["only"] },
      LiteralBoolean: { type: "boolean", enum: [true] },
      LiteralInteger: { type: "integer", enum: [1] },
      LiteralDecimal: { type: "number", enum: [1.5] },
      MissingNamed: { type: "unknown" },
      MissingReference: { type: "unknown" },
    }));
    const generated = emitTypeScript(ir);
    expect(generated).toContain("export type UnionValue = string | number");
    expect(generated).toContain("export interface ExpressionMatrixItem");
    expect(generated).toContain("callValue: unknown");
    const openApi = JSON.parse(emitOpenApi(ir, manifest)) as {
      components: { schemas: Record<string, Record<string, unknown>> };
    };
    expect(openApi.components.schemas.LiteralString).toEqual({ type: "string", enum: ["only"] });
    expect(openApi.components.schemas.LiteralBoolean).toEqual({ type: "boolean", enum: [true] });
    expect(openApi.components.schemas.LiteralDecimal).toEqual({ type: "number", enum: [1.5] });
    const restaurantSchema = openApi.components.schemas.Restaurant as {
      properties: Record<string, Record<string, unknown>>;
    };
    expect(restaurantSchema.properties.createdAt).toEqual({ type: "string", format: "date-time" });
  });

  it("fails closed in generated metadata when optional operational bindings dangle", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
    const ir = compiled.application;
    ir.edges = [];
    for (const node of ir.nodes) {
      if (node.kind === "effect" || node.kind === "job") {
        delete node.handlerId;
        delete node.handler;
      }
    }
    const generated = emitTypeScript(ir);
    expect(generated).toContain('"targetId": ""');
    expect(generated).toContain('"targetName": ""');
    expect(generated).toContain('"queryId": ""');
    expect(generated).toContain('"queryName": ""');
    expect(generated).toContain('"events": []');
    expect(generated).toContain('handler: ""');

    const dangling = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8")).application;
    const targetKinds = new Set([
      "limits",
      "governsIdempotency",
      "indexesEntity",
      "indexesVectorEntity",
      "handles",
      "calls",
      "bindsIntegration",
      "triggeredBy",
      "fires",
      "schedules",
    ]);
    dangling.edges = dangling.edges.map((edge) => edge.kind === "calls"
      ? { ...edge, to: "node.missing", arguments: [] }
      : targetKinds.has(edge.kind)
        ? { ...edge, to: "node.missing" }
        : edge);
    for (const node of dangling.nodes) {
      if (node.kind === "effect" || node.kind === "job") {
        node.handlerId = "handler.missing";
        delete node.handler;
      }
    }
    const danglingGenerated = emitTypeScript(dangling);
    expect(danglingGenerated).toContain('"targetName": ""');
    expect(danglingGenerated).toContain('"source": ""');
    expect(danglingGenerated).toContain('"integration":""');
    expect(danglingGenerated).toContain('bindings: [{"integration":""');
    expect(danglingGenerated).toContain('event: ""');
    expect(danglingGenerated).toContain('handler: "handler.missing"');
    expect(danglingGenerated).toContain('trigger: ""');
    expect(danglingGenerated).toContain('steps: []');

    const scheduled = compileProject(readFileSync(resolve("examples/scheduled-worker/app.slop"), "utf8")).application;
    scheduled.edges = scheduled.edges.map((edge) => edge.kind === "fires"
      ? { ...edge, to: "workflow.missing" }
      : edge);
    expect(emitTypeScript(scheduled)).toContain('workflow: ""');
  });

  it("generates reactive client roots from component-local and derived state", () => {
    const stateful = compile(`app ReactiveClient
entity Record { active: boolean required }
mutation SetActive { update Record by id input id: string required input active: boolean required set active from active }
action Toggle { invokes SetActive }
component ToggleControl { button "Toggle" dispatches Toggle }
localState ToggleUi { owner ToggleControl field showInactive: boolean }
derivedState Visible { from ToggleUi.showInactive compute not exposeTo ToggleControl }
`);
    const generated = emitHttpJsonClient(stateful);
    expect(generated).toContain("export interface ToggleControlReactiveRoots");
    expect(generated).toContain("state: RuntimeReactiveRoot");
    expect(generated).toContain("state: roots.state");
    const component = stateful.nodes.find((node) => node.kind === "component");
    if (component?.kind === "component" && component.renderTree[0]?.kind === "button") {
      component.renderTree[0].handler = { kind: "navigate", route: "elsewhere", arguments: [] };
    }
    expect(emitTypeScript(stateful)).toContain('action: ""');
  });

  it("keeps malformed action references non-authoritative across codec and transport artifacts", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
    const ir = compiled.application;
    const action = ir.nodes.find((node) => node.kind === "action")!;
    ir.edges = ir.edges.filter((edge) => !(edge.kind === "invokes" && edge.from === action.id));
    const target = compiled.targets.find((candidate) => candidate.name === "Local")!;
    const manifest = assembleRuntime(ir, { name: target.name, persistenceId: target.persistenceId, dialect: target.dialect });
    expect(createRuntimeCodecDocument(ir, manifest).entrypoints.some((entrypoint) => entrypoint.name === action.name)).toBe(false);
    expect(emitRuntimeEntrypoints(ir, manifest)).toContain("UnknownMutationInput");
    expect(emitRuntimeTransport(ir, manifest)).toContain(`"name": ${JSON.stringify(action.name)}`);
  });

  it("authorizes existing-resource query results after loading related context", () => {
    const compiled = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
    const operation = compiled.application.authorization.operations.find((candidate) => candidate.operationKind === "query");
    expect(operation).toBeDefined();
    if (!operation) return;
    operation.resource = { kind: "existing", entityId: operation.resource.entityId, keyInput: "id" };
    const permission = compiled.application.authorization.permissions.find((candidate) => candidate.id === operation.permissionId)!;
    const entity = compiled.application.nodes.find((node) => node.kind === "entity" && node.id === operation.resource.entityId)!;
    const field = compiled.application.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entity.id)
      .map((edge) => compiled.application.nodes.find((node) => node.id === edge.to))
      .find((node) => node?.kind === "field")!;
    compiled.application.authorization.relationships.push(
      {
        id: "relationship.related", name: "Related", resourceEntityId: entity.id,
        subject: { kind: "resource", entityId: entity.id }, fieldId: field.id, fieldName: field.name,
        cardinality: "one", mutability: "immutable",
      },
      {
        id: "relationship.principal", name: "Principal", resourceEntityId: entity.id,
        subject: { kind: "principal", identityId: "identity.missing" }, fieldId: field.id, fieldName: field.name,
        cardinality: "one", mutability: "immutable",
      },
    );
    permission.allows.push(
      { kind: "permission", permissionId: permission.id },
      { kind: "relatedPermission", relationshipId: "relationship.missing", permissionId: permission.id },
      { kind: "relatedPermission", relationshipId: "relationship.principal", permissionId: permission.id },
      { kind: "relatedPermission", relationshipId: "relationship.related", permissionId: permission.id },
      { kind: "relatedPermission", relationshipId: "relationship.related", permissionId: permission.id },
    );
    const generated = emitTypeScript(compiled.application);
    expect(generated).toContain("const result = await runtime.query");
    expect(generated).toContain("if (result !== null)");
    expect(generated).toContain("await runtime.authorizeResource(principal");
    expect(generated).toContain("authorizationRelatedResource0");
  });

  it("emits explicit unsupported persistence boundaries and every configuration scalar", () => {
    const compiled = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
    const target = compiled.targets[0]!;
    const manifest = assembleRuntime(compiled.application, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
      ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
    });
    const unsupported = structuredClone(manifest);
    unsupported.persistence.operations = [];
    const composition = emitApplicationRuntimeComposition(unsupported, {
      applicationModuleSpecifier: "virtual:application",
      bootstrapModuleSpecifier: "virtual:bootstrap",
    });
    for (const operation of ["query", "transaction", "create", "update", "delete"]) {
      expect(composition).toContain(`does not require persistence operation ${operation}`);
    }
    const bootstrapManifest = structuredClone(manifest);
    bootstrapManifest.persistence.operations = ["delete"];
    bootstrapManifest.configurations = [
      { id: "config.string", name: "StringConfig", environmentKey: "STRING", valueKind: "string", required: true, secret: false, environmentScopes: [] },
      { id: "config.boolean", name: "BooleanConfig", environmentKey: "BOOLEAN", valueKind: "boolean", required: true, secret: false, environmentScopes: [] },
      { id: "config.integer", name: "IntegerConfig", environmentKey: "INTEGER", valueKind: "integer", required: true, secret: false, environmentScopes: [] },
      { id: "config.duration", name: "DurationConfig", environmentKey: "DURATION", valueKind: "duration", required: true, secret: false, environmentScopes: [] },
    ];
    bootstrapManifest.configurationKeys = ["STRING", "BOOLEAN", "INTEGER", "DURATION", "UNDECLARED"];
    const bootstrap = emitRuntimeBootstrap(bootstrapManifest);
    expect(bootstrap).toContain("delete(entity: string, key: unknown)");
    expect(bootstrap).toContain('"BOOLEAN": boolean');
    expect(bootstrap).toContain('"INTEGER": number');
    expect(bootstrap).toContain('"DURATION": number');
    expect(bootstrap).toContain('"UNDECLARED": string');
    const cached = structuredClone(manifest);
    cached.persistence.operations = ["query", "transaction", "create", "update", "delete"];
    if (cached.cacheAdapters[0]) delete cached.cacheAdapters[0].staleWhileRevalidateSeconds;
    cached.featureFlags = [
      { id: "flag.boolean", name: "BooleanFlag", valueKind: "boolean", defaultValue: true, environments: {}, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
      { id: "flag.integer", name: "IntegerFlag", valueKind: "integer", defaultValue: 1, environments: {}, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
      { id: "flag.string", name: "StringFlag", valueKind: "string", defaultValue: "on", environments: {}, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
    ];
    const cachedComposition = emitApplicationRuntimeComposition(cached);
    expect(cachedComposition).toContain("await queryCache.invalidateAll()");
    expect(cachedComposition).toContain("runtime.adapters.persistence.delete(entity, key)");
    const flagBootstrap = emitRuntimeBootstrap(cached);
    expect(flagBootstrap).toContain('"BooleanFlag": boolean');
    expect(flagBootstrap).toContain('"IntegerFlag": number');
    expect(flagBootstrap).toContain('"StringFlag": string');
  });

  it("keeps unbound client operations isolated from invented codecs and refresh routes", () => {
    const source = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8")).application;
    const ir = compile("app UnboundClient");
    ir.nodes.push(...structuredClone(source.nodes.filter((node) => [
      "action", "mutation", "job", "serverState", "subscription", "event",
    ].includes(node.kind))));
    ir.edges = [];
    const generated = emitHttpJsonClient(ir);
    expect(generated).toContain("UnknownMutationInput");
    expect(generated).toContain("input: unknown");
    expect(generated).not.toContain("invalidate: (options) => cache.invalidateQuery");
    expect(generated).not.toContain("Subscription event ");
    const target = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8")).targets[0]!;
    const manifest = assembleRuntime(source, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
      ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
    });
    expect(emitRuntimeEntrypoints(ir, manifest)).toContain("RuntimeJobHandlers");
  });

  it("preserves unverified password success and anonymous OpenAPI fallbacks", () => {
    const compiled = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
    const password = compiled.application.authentication?.providers.find((provider) => provider.kind === "password");
    expect(password).toBeDefined();
    if (password?.kind === "password") password.requireVerifiedIdentifier = false;
    const target = compiled.targets[0]!;
    const manifest = assembleRuntime(compiled.application, {
      name: target.name,
      persistenceId: target.persistenceId,
      dialect: target.dialect,
      ...(target.deploymentId ? { deploymentId: target.deploymentId } : {}),
    });
    const document = JSON.parse(emitOpenApi(compiled.application, manifest)) as {
      paths: Record<string, { post?: { responses: Record<string, unknown> } }>;
    };
    expect(document.paths[`/auth/password/${encodeURIComponent(password!.name)}/sign-up`]?.post?.responses).toHaveProperty("200");

    const anonymous = compile("app AnonymousTitle");
    anonymous.nodes = anonymous.nodes.filter((node) => node.kind !== "application");
    expect(JSON.parse(emitOpenApi(anonymous, manifest)).info.title).toBe("Application Runtime API");
  });

  it("does not invent names for dangling relation, query, and navigation references", () => {
    const ir = compile(`app DanglingReferences
entity Parent { name: string required }
entity Child { name: string }
relation ParentChildren { from Parent to Child as children inverse parent cardinality oneToMany }
query Children { from Child as child select { id: child.id name: child.name } }
view ChildView { title "Children" data Children }
layout Main { region main place ChildView in main }
navigation Nav { layout Main start children route children at "/" view ChildView }
`);
    ir.edges = ir.edges.map((edge) => [
      "relatesFrom", "relatesTo", "reads", "usesLayout", "places", "routes", "binds",
    ].includes(edge.kind) ? { ...edge, to: "missing.target" } : edge);
    const generated = emitTypeScript(ir);
    expect(generated).toContain('from: ""');
    expect(generated).toContain('to: ""');
    expect(generated).toContain('source: ""');
    expect(generated).toContain('layout: ""');
    expect(generated).toContain('view":""');
    const baseline = compileProject(readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8"));
    const target = baseline.targets.find((candidate) => candidate.name === "Local")!;
    const manifest = assembleRuntime(baseline.application, {
      name: target.name, persistenceId: target.persistenceId, dialect: target.dialect,
    });
    const codecs = createRuntimeCodecDocument(ir, manifest);
    expect(codecs.definitions.Parent).toEqual(expect.objectContaining({ type: "object" }));
  });

  it("keeps dangling statement targets visibly unknown instead of binding another operation", () => {
    const ir = compile(`app DanglingStatements
entity Item { name: string required }
query FindItem(id: string): optionalOne<reference<Item>> { from Item as item where item.id == id select { id: item.id name: item.name } }
integration Gateway { operation notify }
event Changed { id: string required }
effect HandleChanged { on Changed handler "handleChanged" }
deployment Local { environment local bind Gateway using "GATEWAY_URL" }
mutation Exercise(id: string): string {
  transaction {
    let found = query FindItem(id)
    let made = create Item { name: "made" }
    let sent = invoke Gateway.notify { id: id }
    update Item by id { name: "updated" }
    delete Item by id
    emit Changed { id: id }
    return id
  }
}
`);
    const mutation = ir.nodes.find((node) => node.kind === "mutation")!;
    if (mutation.operation !== "statements") throw new Error("expected statement mutation");
    for (const statement of mutation.statements) {
      const operation = statement.kind === "let" ? statement.value : statement;
      if (operation.kind === "query") operation.queryId = "query.missing";
      if (operation.kind === "create" || operation.kind === "update" || operation.kind === "delete") operation.entityId = "entity.missing";
      if (operation.kind === "invoke") operation.integrationId = "integration.missing";
      if (operation.kind === "emit") operation.eventId = "event.missing";
    }
    ir.edges = ir.edges.map((edge) => edge.kind === "emits" ? { ...edge, to: "event.missing" } : edge);
    const generated = emitTypeScript(ir);
    expect(generated).toContain("const found = undefined");
    expect(generated).toContain('runtime.create<Unknown>("Unknown"');
    expect(generated).toContain('runtime.invoke<any>("Unknown"');
    expect(generated).toContain('runtime.update<Unknown>("Unknown"');
    expect(generated).toContain('runtime.delete("Unknown"');
  });

  it("emits literal legacy assignments outside optional transaction and event bindings", () => {
    const ir = compile(`app LegacyFallbacks
entity Item { active: boolean required }
mutation SetActive {
  update Item by id
  input id: string required
  input active: boolean required
  set active from active
}
`);
    const mutation = ir.nodes.find((node) => node.kind === "mutation")!;
    const assignment = ir.edges.find((edge) => edge.kind === "assigns" && edge.from === mutation.id);
    if (assignment?.kind === "assigns") assignment.value = { kind: "literal", value: false };
    ir.edges = ir.edges.filter((edge) => edge.kind !== "includes");
    const generated = emitTypeScript(ir);
    expect(generated).toContain("active: false");
    expect(generated).not.toContain('runtime.transaction("SetActive"');
  });
});
