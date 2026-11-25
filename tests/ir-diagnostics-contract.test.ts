import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze, applicationIrEdgeRules, applicationIrSchema, edgeSchema, type ApplicationIr, type Edge, type Expression, type NodeKind } from "@slopmissle/ir";
import { parsedNodeFixtures } from "./fixtures/ir-node-fixtures.js";
import { compile } from "@slopmissle/dsl";

const authorization = {
  schemaVersion: 1 as const,
  defaultEffect: "deny" as const,
  relationships: [], permissions: [], operations: [], visibilityPredicates: [],
};
const analyzerSource = readFileSync("packages/ir/src/index.ts", "utf8");
const diagnosticInventory = [...new Set(
  [...analyzerSource.matchAll(/code:\s*"([A-Z][A-Z0-9_]+)"/g)].map((match) => match[1]!),
)].sort();
const emittedDiagnosticCodes = new Set<string>();
const diagnosticTriggerFixtures = new Map<string, { ir: ApplicationIr; options?: Parameters<typeof analyze>[1] }>();

function collectDiagnostics(ir: ApplicationIr, options?: Parameters<typeof analyze>[1]) {
  const diagnostics = analyze(ir, options);
  for (const { code } of diagnostics) {
    emittedDiagnosticCodes.add(code);
    if (!diagnosticTriggerFixtures.has(code)) diagnosticTriggerFixtures.set(code, { ir: structuredClone(ir), options: options ? structuredClone(options) : undefined });
  }
  return diagnostics;
}

const catalogStressIr: ApplicationIr = {
  schemaVersion: 1,
  root: parsedNodeFixtures.application.id,
  nodes: Object.values(parsedNodeFixtures),
  edges: [], authorization, authentication: null,
};

function minimalIr(nodes: unknown[]): ApplicationIr {
  return {
    schemaVersion: 1, root: "app.contract",
    nodes: [{ id: "app.contract", kind: "application", name: "Contract" }, ...nodes] as ApplicationIr["nodes"],
    edges: [], authorization, authentication: null,
  };
}

function duplicateEveryPopulatedArray(value: unknown, depth = 0): void {
  if (depth > 8) return;
  if (Array.isArray(value)) {
    for (const item of value) duplicateEveryPopulatedArray(item, depth + 1);
    if (value.length > 0) value.push(structuredClone(value[0]));
  } else if (value !== null && typeof value === "object") {
    for (const member of Object.values(value)) duplicateEveryPopulatedArray(member, depth + 1);
  }
}

describe("canonical IR diagnostic inventory", () => {
  it("keeps diagnostic codes explicit, stable, and uniquely inventoried", () => {
    expect(diagnosticInventory).toHaveLength(467);
    expect(diagnosticInventory).toContain("INVALID_ROOT");
    expect(diagnosticInventory).toContain("INVALID_EDGE");
    expect(diagnosticInventory).toContain("UNKNOWN_CALLABLE_TARGET");
    expect(diagnosticInventory.every((code) => /^[A-Z][A-Z0-9_]+$/.test(code))).toBe(true);
    const dynamicCodeFields = analyzerSource.split("\n").filter((line) => {
      const member = /\bcode:\s*(.*)$/.exec(line)?.[1]?.trim();
      return member !== undefined && member !== "string;" && !member.startsWith('"');
    });
    expect(dynamicCodeFields).toEqual([]);
  });

  it("emits deterministic root and duplicate-node diagnostics", () => {
    const invalid = {
      schemaVersion: 1, root: "entity.missing",
      nodes: [
        { id: "entity.item", kind: "entity", name: "First" },
        { id: "entity.item", kind: "entity", name: "Second" },
      ], edges: [],
      authorization: { schemaVersion: 1, defaultEffect: "deny", relationships: [], permissions: [], operations: [], visibilityPredicates: [] },
      authentication: null,
    } as unknown as ApplicationIr;
    expect(collectDiagnostics(invalid).slice(0, 2)).toEqual([
      { code: "DUPLICATE_NODE_ID", message: "Duplicate node id: entity.item", targetId: "entity.item" },
      { code: "INVALID_ROOT", message: "Root must reference an application node: entity.missing", targetId: "entity.missing" },
    ]);
  });

  it("maps dangling, invalid, and duplicate edge diagnostics", () => {
    const invalid = minimalIr([
      { id: "entity.from", kind: "entity", name: "From" },
    ]);
    invalid.edges = [
      { kind: "contains", from: "entity.from", to: "app.contract" },
      { kind: "contains", from: "node.missing", to: "node.also-missing" },
      { kind: "contains", from: "node.missing", to: "node.also-missing" },
    ];
    expect(collectDiagnostics(invalid).filter(({ code }) => ["INVALID_EDGE", "UNKNOWN_EDGE_SOURCE", "UNKNOWN_EDGE_TARGET", "DUPLICATE_EDGE"].includes(code)))
      .toMatchSnapshot();
  });

  it("runs every semantic node payload through analyze and builds a stable trigger index", () => {
    const first = collectDiagnostics(catalogStressIr);
    const second = collectDiagnostics(structuredClone(catalogStressIr));
    expect(second).toEqual(first);
    expect(first).toHaveLength(110);

    const triggerIndex = new Map<string, typeof first>();
    for (const diagnostic of first) {
      const entries = triggerIndex.get(diagnostic.code) ?? [];
      entries.push(diagnostic);
      triggerIndex.set(diagnostic.code, entries);
      expect(diagnostic.message.length).toBeGreaterThan(0);
      expect(diagnostic.targetId).toMatch(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/);
    }
    expect(triggerIndex.size).toBe(102);
    expect([...triggerIndex.keys()].sort()).toMatchSnapshot();
  });

  it("detects duplicate semantic members across every populated catalog collection", () => {
    const duplicateStressIr = structuredClone(catalogStressIr);
    duplicateEveryPopulatedArray(duplicateStressIr.nodes);
    const diagnostics = collectDiagnostics(duplicateStressIr);
    const duplicateCodes = [...new Set(diagnostics.map(({ code }) => code).filter((code) => code.startsWith("DUPLICATE_")))].sort();
    expect(diagnostics).toHaveLength(161);
    expect(duplicateCodes).toHaveLength(29);
    expect(duplicateCodes).toMatchSnapshot();
  });

  it("maps every recursive type diagnostic to a schema-valid minimal fixture", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const fixture = minimalIr([
      { id: "type.unknown", kind: "type", name: "Unknown", value: { kind: "named", typeId: "type.missing" } },
      { id: "type.cycle", kind: "type", name: "Cycle", value: { kind: "named", typeId: "type.cycle" } },
      { id: "type.reference", kind: "type", name: "Reference", value: { kind: "reference", entityId: "entity.missing" } },
      { id: "type.object", kind: "type", name: "Object", value: { kind: "object", fields: [
        { name: "same", valueType: stringType }, { name: "same", valueType: stringType },
      ] } },
      { id: "type.union", kind: "type", name: "Union", value: { kind: "union", members: [stringType, stringType] } },
    ]);
    expect(collectDiagnostics(fixture)).toEqual([
      { code: "UNKNOWN_NAMED_TYPE", message: "Type expression on type.unknown references unknown type type.missing", targetId: "type.unknown" },
      { code: "CYCLIC_NAMED_TYPE", message: "Type expression on type.cycle contains a named type cycle through type.cycle", targetId: "type.cycle" },
      { code: "UNKNOWN_REFERENCE_ENTITY", message: "Type expression on type.reference references unknown entity entity.missing", targetId: "type.reference" },
      { code: "DUPLICATE_OBJECT_TYPE_FIELD", message: "Object type on type.object has duplicate field same", targetId: "type.object" },
      { code: "DUPLICATE_UNION_MEMBER", message: "Union type on type.union contains a duplicate member", targetId: "type.union" },
    ]);
  });

  it("maps malformed authorization relationships, rules, operations, and visibility", () => {
    const relationshipEntity = { ...parsedNodeFixtures.entity, id: "entity.relationship", name: "Relationship" };
    const relationshipField = { ...parsedNodeFixtures.field, id: "field.relationship", name: "owner", required: false, valueType: { kind: "optional" as const, value: { kind: "primitive" as const, name: "string" as const } } };
    const unsupportedExpression = {
      kind: "call" as const,
      callee: { kind: "builtinFunction" as const, name: "now" },
      arguments: [{ kind: "path" as const, root: "outside", segments: [], target: { kind: "builtin" as const, name: "outside" } }],
    };
    const permission = (id: string, allows: any[] = []) => ({
      id, name: id, resourceEntityId: "entity.missing", allows,
      restrictions: [], denies: [], fields: { read: ["missing", "missing"], write: [] },
    });
    const operation = (id: string) => ({
      id, name: id, operationId: "mutation.missing", operationKind: "mutation" as const,
      permissionId: "permission.missing", resource: { kind: "collection" as const, entityId: "entity.other" },
      serverAssignments: [{ relationshipId: "relationship.missing", source: "principal" as const }],
      relationshipChanges: [{ kind: "transfer" as const, relationshipId: "relationship.missing", input: "missing" }],
    });
    const missingExistingOperation = {
      ...operation("operation.existing-missing"),
      resource: { kind: "existing" as const, entityId: "entity.missing", keyInput: "id" },
    };
    const fixture = applicationIrSchema.parse({
      ...minimalIr([relationshipEntity, relationshipField]),
      edges: [{ kind: "contains", from: relationshipEntity.id, to: relationshipField.id }],
      authorization: {
        schemaVersion: 1, defaultEffect: "deny",
        relationships: [{
          id: "duplicate", name: "Broken", resourceEntityId: "entity.missing",
          subject: { kind: "resource", entityId: "entity.subject" }, fieldId: "field.missing", fieldName: "owner",
          cardinality: "one", mutability: "immutable", onCreate: "principal",
        }, {
          id: "relationship.optional", name: "OptionalOwner", resourceEntityId: relationshipEntity.id,
          subject: { kind: "principal", identityId: "identity.missing" }, fieldId: relationshipField.id, fieldName: relationshipField.name,
          cardinality: "one", mutability: "mutable", onCreate: "input",
        }],
        permissions: [
          permission("duplicate"),
          permission("permission.rules", [
            { kind: "role", roleId: "role.missing", roleName: "Missing" },
            { kind: "relationship", relationshipId: "relationship.missing" },
            { kind: "permission", permissionId: "permission.rules" },
            { kind: "relatedPermission", relationshipId: "relationship.missing", permissionId: "permission.missing" },
            { kind: "scopedRole", roleId: "role.missing", roleName: "Missing", relationshipId: "relationship.missing" },
            { kind: "condition", expression: unsupportedExpression },
            { kind: "condition", expression: { kind: "unary", operator: "not", operand: { kind: "literal", value: true } } },
            { kind: "condition", expression: { kind: "aggregate", function: "count", operand: { kind: "list", items: [] } } },
            { kind: "condition", expression: { kind: "binary", operator: "and", left: { kind: "literal", value: true }, right: { kind: "path", root: "principal", segments: [], target: { kind: "builtin", name: "principal" } } } },
            { kind: "condition", expression: { kind: "conditional", condition: { kind: "literal", value: true }, whenTrue: { kind: "literal", value: true }, whenFalse: { kind: "literal", value: false } } },
            { kind: "condition", expression: { kind: "object", fields: [{ name: "value", value: { kind: "literal", value: true } }] } },
            { kind: "condition", expression: { kind: "list", items: [{ kind: "literal", value: true }] } },
          ]),
        ],
        operations: [operation("operation.one"), operation("operation.two"), missingExistingOperation],
        visibilityPredicates: [{
          id: "visibility.broken", name: "Broken", queryId: "query.missing", permissionId: "permission.missing",
          entityId: "entity.missing", alias: "row",
          predicate: { kind: "any", predicates: [
            { kind: "related", relationshipId: "relationship.missing", predicate: { kind: "constant", value: true } },
            { kind: "scopedRole", relationshipId: "relationship.missing", roleId: "role.missing", roleName: "Missing", fieldName: "owner" },
          ] },
        }],
      },
    });
    const diagnostics = collectDiagnostics(fixture);
    const codes = [...new Set(diagnostics.map(({ code }) => code))].sort();
    expect(codes).toMatchSnapshot();
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps authentication provider, operation, and both session transport failures", () => {
    const password = {
      kind: "password" as const, id: "provider.password", name: "Password", identifierClaim: "missing",
      identifierInput: "email" as const, requireVerifiedIdentifier: true, passwordReset: true,
      minimumLength: 100, maximumLength: 64,
    };
    const oidc = {
      kind: "oidc" as const, id: "provider.oidc", name: "OIDC", issuer: "http://example.com",
      clientIdConfigurationKey: "OIDC_KEY", clientSecretConfigurationKey: "OIDC_KEY",
      scopes: ["profile", "profile"], accountLinking: "explicit" as const,
    };
    const operation = (id: string, name: string, kind: string, providerId?: string, providerName?: string) => ({
      id, name, kind, providerId, providerName, authorization: { kind: "public" }, parameters: [], result: "none",
    });
    const manifest = (transport: "cookie" | "bearer") => ({
      schemaVersion: 1, id: `authentication.${transport}`, name: "Authentication", identityId: "identity.auth",
        providers: [password, { ...password }, { ...password, id: "provider.integer", name: "IntegerPassword", identifierClaim: "integer", passwordReset: false, requireVerifiedIdentifier: false }, oidc],
      operations: [
        operation("operation.one", "Repeated", "password-sign-in", oidc.id, oidc.name),
        operation("operation.two", "Repeated", "password-sign-in", oidc.id, oidc.name),
        operation("operation.three", "OIDC mismatch", "oidc-start", password.id, password.name),
        operation("operation.four", "Missing provider", "oidc-callback", "provider.missing", "Missing"),
        operation("operation.five", "Session provider", "session-resolve", password.id, password.name),
        operation("operation.six", "Missing provider binding", "password-sign-in"),
        operation("operation.seven", "Session provider name", "session-resolve", undefined, password.name),
      ],
      session: {
        id: `session.${transport}`, name: "Session", transport,
        ...(transport === "bearer" ? { cookieName: "unexpected" } : {}),
        sameSite: "lax", secure: true, httpOnly: true,
        idleTimeoutSeconds: 20, absoluteTimeoutSeconds: 10,
        rotateOn: ["passwordChange", "passwordChange"],
      },
    });
    const identity = { ...parsedNodeFixtures.identity, id: "identity.auth", claims: [
      { name: "missing", valueType: { kind: "primitive" as const, name: "string" as const }, many: true },
      { name: "integer", valueType: { kind: "primitive" as const, name: "integer" as const }, many: false },
    ] };
    const diagnostics = (["cookie", "bearer"] as const).flatMap((transport) => collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([identity]), authentication: manifest(transport),
    })));
    expect([...new Set(diagnostics.map(({ code }) => code))].sort()).toMatchSnapshot();
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps the recursive query expression algebra diagnostics", () => {
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const binary = (operator: any, left: any, right: any) => ({ kind: "binary" as const, operator, left, right });
    const callable = {
      ...parsedNodeFixtures.function, id: "function.accept-integer", name: "AcceptInteger",
      parameters: [{ name: "value", valueType: { kind: "primitive" as const, name: "integer" as const } }],
      resultType: { kind: "primitive" as const, name: "integer" as const }, body: literal(1),
    };
    const cycle = { ...parsedNodeFixtures.type, id: "type.query-cycle", name: "QueryCycle", value: { kind: "named" as const, typeId: "type.query-cycle" } };
    const expressions = [
      { kind: "unary", operator: "not", operand: literal(1) },
      { kind: "aggregate", function: "sum", operand: literal("text") },
      { kind: "call", callee: { kind: "function", id: callable.id, name: callable.name }, arguments: [] },
      { kind: "call", callee: { kind: "function", id: callable.id, name: callable.name }, arguments: [literal("text")] },
      { kind: "call", callee: { kind: "function", id: "function.missing-query", name: "Missing" }, arguments: [] },
      { kind: "call", callee: { kind: "builtinFunction", name: "unsupported" }, arguments: [literal(1)] },
      { kind: "path", root: "missingAlias", segments: [], target: { kind: "queryAlias", name: "missingAlias", queryId: "query.expressions", entityId: "entity.source" } },
      { kind: "path", root: "invalid", segments: [], target: { kind: "builtin", name: "invalid" } },
      { kind: "conditional", condition: literal(1), whenTrue: literal("text"), whenFalse: literal(1) },
      { kind: "conditional", condition: literal(true), whenTrue: { kind: "list", items: [] }, whenFalse: literal(1) },
      { kind: "list", items: [literal("text"), literal(1)] },
      { kind: "list", items: [] },
      literal(1.5),
      { kind: "aggregate", function: "sum", operand: { kind: "list", items: [] } },
      binary("and", literal(1), literal(true)),
      binary("+", literal("text"), literal(1)),
      binary("+", { kind: "list", items: [] }, literal(1)),
      binary("+", literal(1), { kind: "list", items: [] }),
      binary("contains", literal(1), literal("text")),
      binary("==", literal(null), literal(1)),
      binary("==", literal(1), literal("text")),
    ];
    const selections: Array<{ name: string; expression: Expression }> = expressions.map((expression, index) => ({ name: `value${index}`, expression: expression as Expression }));
    selections.push({ name: "missingProjection", expression: { kind: "path", root: "objects", segments: ["missing"], target: { kind: "parameter", name: "objects", ownerId: "query.expressions" } } });
    selections.push({ name: "cyclePath", expression: { kind: "path", root: "cycle", segments: ["value"], target: { kind: "parameter", name: "cycle", ownerId: "query.expressions" } } });
    selections.push({ name: "optionalCyclePath", expression: { kind: "path", root: "optionalCycle", segments: ["value"], target: { kind: "parameter", name: "optionalCycle", ownerId: "query.expressions" } } });
    selections.push({ name: "cycleProjection", expression: { kind: "path", root: "cycles", segments: ["value"], target: { kind: "parameter", name: "cycles", ownerId: "query.expressions" } } });
    selections.push({ name: "optionalCycleProjection", expression: { kind: "path", root: "optionalCycles", segments: ["value"], target: { kind: "parameter", name: "optionalCycles", ownerId: "query.expressions" } } });
    selections.push({ name: "cycleAggregate", expression: { kind: "aggregate", function: "sum", operand: { kind: "path", root: "cycle", segments: [], target: { kind: "parameter", name: "cycle", ownerId: "query.expressions" } } } });
    const query = {
      ...parsedNodeFixtures.query, id: "query.expressions", name: "Expressions", cardinality: "many" as const,
      parameters: [
        { name: "wrongKind", valueType: { kind: "named" as const, typeId: "entity.source" }, defaultValue: "wrong" },
        { name: "fractionalInteger", valueType: { kind: "primitive" as const, name: "integer" as const }, defaultValue: 1.5 },
        { name: "objects", valueType: { kind: "list" as const, item: { kind: "object" as const, fields: [{ name: "value", valueType: { kind: "primitive" as const, name: "string" as const } }] } } },
        { name: "cycle", valueType: { kind: "named" as const, typeId: cycle.id } },
        { name: "optionalCycle", valueType: { kind: "optional" as const, value: { kind: "named" as const, typeId: cycle.id } } },
        { name: "cycles", valueType: { kind: "list" as const, item: { kind: "named" as const, typeId: cycle.id } } },
        { name: "optionalCycles", valueType: { kind: "list" as const, item: { kind: "optional" as const, value: { kind: "named" as const, typeId: cycle.id } } } },
      ],
      predicate: { kind: "path" as const, root: "wrongKind", segments: [], target: { kind: "parameter" as const, name: "wrongKind", ownerId: "query.expressions" } },
      selections,
    };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.source", name: "Source" };
    const fixture = applicationIrSchema.parse({
      ...minimalIr([entity, callable, cycle, query]),
      edges: [{ kind: "reads", from: query.id, to: entity.id }],
    });
    const diagnostics = collectDiagnostics(fixture);
    expect([...new Set(diagnostics.map(({ code }) => code))].sort()).toMatchSnapshot();
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps asset multiplicity/ownership and each invalid schedule timing branch", () => {
    const asset = { ...parsedNodeFixtures.asset, id: "asset.private", access: "owner" as const, ownership: "none" as const };
    const firstStore = { ...parsedNodeFixtures.blobStore, id: "blob.first", name: "First" };
    const secondStore = { ...parsedNodeFixtures.blobStore, id: "blob.second", name: "Second" };
    const cron = { ...parsedNodeFixtures.schedule, id: "schedule.cron", timing: "cron" as const, expression: "invalid", timezone: "UTC" };
    const interval = { ...parsedNodeFixtures.schedule, id: "schedule.interval", timing: "interval" as const, expression: "invalid", timezone: "UTC" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([asset, firstStore, secondStore, cron, interval]),
      edges: [
        { kind: "storesAsset", from: firstStore.id, to: asset.id },
        { kind: "storesAsset", from: secondStore.id, to: asset.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps configuration, design-token, and field declaration contradictions", () => {
    const firstConfiguration = { ...parsedNodeFixtures.configuration, id: "configuration.first", environmentKey: "SHARED_KEY", secret: true, defaultValue: "leak" };
    const secondConfiguration = { ...parsedNodeFixtures.configuration, id: "configuration.second", environmentKey: "SHARED_KEY" };
    const firstToken = {
      ...parsedNodeFixtures.designToken, id: "token.first", role: "spacing.primary", category: "spacing" as const,
      values: [{ mode: "light", value: -1 }, { mode: "dark", value: "wrong" }],
    };
    const secondToken = {
      ...parsedNodeFixtures.designToken, id: "token.second", role: "spacing.primary", category: "spacing" as const,
      values: [{ mode: "light", value: 1 }, { mode: "light", value: 2 }],
    };
    const field = {
      ...parsedNodeFixtures.field, id: "field.optional", required: true,
      valueType: { kind: "optional" as const, value: { kind: "primitive" as const, name: "string" as const } },
    };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse(minimalIr([
      firstConfiguration, secondConfiguration, firstToken, secondToken, field,
    ])));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps component instances, forms, assets, images, and navigation render failures", () => {
    const component = {
      ...parsedNodeFixtures.component, id: "component.definition", name: "Definition",
      props: [{ name: "required", valueType: { kind: "primitive" as const, name: "string" as const } }],
      slots: ["content"], variants: ["primary"],
    };
    const instance = {
      kind: "componentInstance" as const, id: "instance.same", componentId: component.id,
      bindings: [{ prop: "unknown", value: { kind: "literal" as const, value: 1 } }, { prop: "unknown", value: { kind: "literal" as const, value: 2 } }],
      slots: [{ slot: "unknown", children: [] }, { slot: "unknown", children: [] }], children: [], variants: ["unknown"],
    };
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.form", name: "FormMutation",
      inputs: [{ name: "required", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    };
    const action = { ...parsedNodeFixtures.action, id: "action.form", name: "FormAction" };
    const form = {
      kind: "form" as const, id: "form.same", actionId: action.id, submitLabel: "Submit",
      fields: [
        { name: "unknown", label: "Unknown", input: "enum" as const, required: true, options: [] },
        { name: "unknown", label: "Unknown again", input: "text" as const, required: true, options: ["same", "same"] },
      ],
    };
    const view = {
      ...parsedNodeFixtures.view, id: "view.render", name: "Render", title: "Render",
      renderTree: [
        { kind: "asset", assetId: "design-asset.missing", identity: "same" },
        { kind: "image", source: { kind: "literal", value: "source" }, alt: { kind: "literal", value: "alt" }, fit: "cover", identity: "same" },
        instance, structuredClone(instance), form, structuredClone(form),
        { kind: "button", label: "Go", handler: { kind: "navigate", route: "missing", arguments: [] } },
      ],
    };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([component, mutation, action, view]),
      edges: [{ kind: "invokes", from: action.id, to: mutation.id }],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps query symbols, traversals, grouping, results, pagination, and authorization", () => {
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const path = (root: string, segments: string[], target: any) => ({ kind: "path" as const, root, segments, target });
    const query = {
      ...parsedNodeFixtures.query, id: "query.structure", name: "Structure", sourceAlias: "source", cardinality: "page" as const,
      parameters: [
        { name: "source", valueType: integer, defaultValue: "wrong" },
        { name: "source", valueType: integer },
      ],
      traversals: [
        { path: { kind: "path" as const, root: "source", segments: ["relation"] }, alias: "source", optional: false },
        { path: { kind: "path" as const, root: "missing", segments: ["relation", "extra"] }, alias: "invalid", optional: false },
        { path: { kind: "path" as const, root: "source", segments: ["missing"] }, alias: "unknown", optional: false },
      ],
      predicate: { kind: "literal" as const, value: 1 },
      pagination: { limit: { kind: "literal" as const, value: "wrong" }, offset: { kind: "literal" as const, value: "wrong" } },
      groupBy: [{ kind: "literal" as const, value: 1 }],
      selections: [
        { name: "same", expression: path("missing", [], { kind: "parameter", name: "missing", ownerId: "query.structure" }) },
        { name: "same", expression: path("source", ["missing"], { kind: "queryAlias", name: "source", queryId: "query.structure", entityId: "entity.source" }) },
      ],
      resultType: { kind: "object" as const, fields: [{ name: "expected", valueType: integer }] },
    };
    const unbounded = {
      ...parsedNodeFixtures.query, id: "query.unbounded", name: "Unbounded", cardinality: "page" as const,
      selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }],
    };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.source", name: "Source" };
    const outsideField = { ...parsedNodeFixtures.field, id: "field.outside", name: "Outside", valueType: integer };
    const capability = { ...parsedNodeFixtures.capability, id: "capability.read", name: "Read" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, outsideField, capability, query, unbounded]),
      edges: [
        { kind: "reads", from: query.id, to: entity.id }, { kind: "reads", from: unbounded.id, to: entity.id },
        { kind: "selects", from: query.id, to: outsideField.id },
        { kind: "requires", from: query.id, to: capability.id }, { kind: "requires", from: query.id, to: capability.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps process state, migration lifecycle, sync merge, and budget failures", () => {
    const process = {
      ...parsedNodeFixtures.process, id: "process.invalid", states: ["known"], start: "missing",
      transitions: [{ from: "missing", to: "alsoMissing", operation: "run", operationId: "operation.missing" }],
      timeouts: [{ state: "missing", after: { value: 1, unit: "seconds" as const }, operation: "run", operationId: "operation.missing", goto: "alsoMissing" }],
    };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.advanced", name: "Advanced" };
    const field = { ...parsedNodeFixtures.field, id: "field.existing", name: "existing" };
    const addition = { entityId: entity.id, field: field.name, valueType: { kind: "primitive" as const, name: "string" as const }, required: true };
    const migration = {
      ...parsedNodeFixtures.migration, id: "migration.invalid", fromVersion: 1, toVersion: 2,
      additions: [addition, addition], backfills: [{ entityId: entity.id, field: "missing", value: { kind: "literal" as const, value: "x" } }],
    };
    const deprecation = { ...parsedNodeFixtures.deprecation, id: "deprecation.expired", entityId: entity.id, field: field.name, replacement: { entityId: entity.id, field: field.name }, removeAfter: "2000-01-01" };
    const sync = { ...parsedNodeFixtures.sync, id: "sync.merge", entityId: entity.id, conflict: { kind: "merge" as const, fields: [{ field: field.name, strategy: "append" as const }, { field: field.name, strategy: "append" as const }] } };
    const budget = { ...parsedNodeFixtures.performanceBudget, id: "budget.invalid", constraints: [{ metric: "latency", percentile: "p50", operator: "<" as const, value: 1 }] };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, process, migration, deprecation, sync, budget]),
      edges: [{ kind: "contains", from: entity.id, to: field.id }],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("validates advanced typed bindings, observability closure, and deterministic policy time", () => {
    const entity = { ...parsedNodeFixtures.entity, id: "entity.review", name: "Review" };
    const capability = { ...parsedNodeFixtures.capability, id: "capability.review", name: "Review" };
    const agent = { ...parsedNodeFixtures.agent, id: "agent.review", name: "Review",
      reads: ["entity.missing"], tools: ["WrongKind"], toolIds: [entity.id], capabilityId: capability.id,
      emits: [entity.id], guards: [] };
    const migration = { ...parsedNodeFixtures.migration, id: "migration.review", name: "Review", fromVersion: 1, toVersion: 2,
      additions: [{ entityId: "entity.missing", field: "newField", valueType: { kind: "primitive" as const, name: "string" as const }, required: false }],
      backfills: [
        { entityId: "entity.missing", field: "newField", value: { kind: "literal" as const, value: "a" } },
        { entityId: "entity.missing", field: "newField", value: { kind: "literal" as const, value: "b" } },
      ], validations: [] };
    const process = { ...parsedNodeFixtures.process, id: "process.review", name: "Review", parameters: [], states: ["a", "b"], start: "a",
      transitions: [{ from: "a", to: "b", eventId: entity.id, operation: "Wrong", operationId: entity.id }], timeouts: [], compensations: [] };
    const saga = { ...parsedNodeFixtures.saga, id: "saga.review", name: "Review",
      steps: [{ operation: "Wrong", operationId: entity.id, compensateWith: "AlsoWrong", compensatorId: entity.id }] };
    const spec = { ...parsedNodeFixtures.spec, id: "spec.review", name: "Review", entityId: "entity.missing", assertion: { kind: "literal" as const, value: 1 } };
    const semanticTest = { ...parsedNodeFixtures.semanticTest, id: "semantic-test.review", name: "Review", statements: [
      { kind: "given" as const, name: "same", factory: "MissingFactory", arguments: [{ name: "same", value: { kind: "literal" as const, value: 1 } }, { name: "same", value: { kind: "literal" as const, value: 2 } }] },
      { kind: "when" as const, name: "same", call: "MissingCall", arguments: [] },
      { kind: "expect" as const, assertion: { kind: "literal" as const, value: 1 } },
      { kind: "expectEvent" as const, eventId: entity.id, count: "twice-ish" },
    ] };
    const property = { ...parsedNodeFixtures.property, id: "property.review", name: "Review", assertion: { kind: "literal" as const, value: 1 } };
    const observe = { ...parsedNodeFixtures.observe, id: "observe.review", name: "OrphanObserve", target: "OrphanObserve",
      metrics: [{ name: "same", kind: "counter" as const, dimensions: ["x", "x"] }, { name: "same", kind: "gauge" as const, dimensions: [] }],
      log: { inputs: true, redact: ["secret", "secret"] },
      alert: { metric: "absent", operator: ">" as const, value: 1, unit: "count", for: { value: 1, unit: "seconds" as const } } };
    const deprecation = { ...parsedNodeFixtures.deprecation, id: "deprecation.review", name: "Review", entityId: entity.id, field: "missing",
      replacement: { entityId: entity.id, field: "missing" }, removeAfter: "2030-01-01" };
    const fixture = applicationIrSchema.parse(minimalIr([
      entity, capability, agent, migration, process, saga, spec, semanticTest, property, observe, deprecation,
    ]));
    const codes = collectDiagnostics(fixture).map(({ code }) => code);
    for (const code of [
      "INVALID_AGENT_RESOURCE", "INVALID_AGENT_TOOL", "INVALID_AGENT_EVENT", "INVALID_MIGRATION_ENTITY",
      "INVALID_PROCESS_EVENT", "INVALID_PROCESS_OPERATION", "INVALID_SAGA_OPERATION", "INVALID_SPEC_ENTITY",
      "DUPLICATE_MIGRATION_BACKFILL", "INVALID_SPEC_ASSERTION", "DUPLICATE_SEMANTIC_TEST_BINDING", "DUPLICATE_SEMANTIC_TEST_ARGUMENT",
      "INVALID_SEMANTIC_TEST_FACTORY", "INVALID_SEMANTIC_TEST_CALL", "INVALID_SEMANTIC_TEST_ASSERTION", "INVALID_PROPERTY_ASSERTION",
      "INVALID_SEMANTIC_TEST_EVENT", "INVALID_SEMANTIC_TEST_EVENT_COUNT",
      "INVALID_OBSERVE_TARGET", "DUPLICATE_OBSERVE_METRIC", "DUPLICATE_OBSERVE_DIMENSION",
      "DUPLICATE_OBSERVE_REDACTION", "INVALID_OBSERVE_ALERT_METRIC",
    ]) expect(codes).toContain(code);
    expect(analyze(fixture).map(({ code }) => code)).not.toContain("EXPIRED_DEPRECATION");
    expect(collectDiagnostics(fixture, { referenceTime: "2031-01-01T00:00:00.000Z" }).map(({ code }) => code)).toContain("EXPIRED_DEPRECATION");
    expect(analyze(fixture, { referenceTime: new Date("2029-01-01T00:00:00.000Z") }).map(({ code }) => code)).not.toContain("EXPIRED_DEPRECATION");
    expect(analyze(fixture, { referenceTime: Date.parse("2031-01-01T00:00:00.000Z") }).map(({ code }) => code)).toContain("EXPIRED_DEPRECATION");
    for (const referenceTime of ["not-a-date", Number.NaN, Number.POSITIVE_INFINITY, new Date(Number.NaN)]) {
      expect(() => analyze(fixture, { referenceTime })).toThrow("valid finite instant");
    }
  });

  it("reports unresolved paths in every advanced verification expression scope", () => {
    const entity = { ...parsedNodeFixtures.entity, id: "entity.verification", name: "Verification" };
    const field = { ...parsedNodeFixtures.field, id: "field.verification.known", name: "known" };
    const path = (ownerId: string, root: string, segments: string[] = [], kind: "local" | "builtin" = "local") => ({
      kind: "path" as const,
      root,
      segments,
      target: kind === "local"
        ? { kind: "local" as const, name: root, ownerId }
        : { kind: "builtin" as const, name: root },
    });
    const spec = { ...parsedNodeFixtures.spec, id: "spec.unresolved", name: "UnresolvedSpec", variable: "row", entityId: entity.id,
      assertion: path("spec.unresolved", "row", ["missing"]) };
    const property = { ...parsedNodeFixtures.property, id: "property.unresolved", name: "UnresolvedProperty",
      assertion: path("property.unresolved", "MissingGlobal", [], "builtin") };
    const semanticTest = { ...parsedNodeFixtures.semanticTest, id: "semantic-test.unresolved", name: "UnresolvedTest", statements: [
      { kind: "given" as const, name: "fixture", factory: "VerificationFactory", arguments: [{ name: "value", value: path("semantic-test.unresolved", "missingGiven") }] },
      { kind: "when" as const, name: "result", call: "MissingCall", arguments: [path("semantic-test.unresolved", "missingWhen")] },
      { kind: "expect" as const, assertion: path("semantic-test.unresolved", "missingExpect") },
    ] };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, spec, property, semanticTest]),
      edges: [{ kind: "contains", from: entity.id, to: field.id }],
    })).filter(({ code, targetId }) =>
      (code === "UNKNOWN_MUTATION_SYMBOL" || code === "UNKNOWN_MUTATION_PATH") &&
      targetId !== undefined && [spec.id, property.id, semanticTest.id].includes(targetId)
    );
    expect(diagnostics.map(({ code, targetId }) => [code, targetId])).toEqual([
      ["UNKNOWN_MUTATION_PATH", spec.id],
      ["UNKNOWN_MUTATION_SYMBOL", property.id],
      ["UNKNOWN_MUTATION_SYMBOL", semanticTest.id],
      ["UNKNOWN_MUTATION_SYMBOL", semanticTest.id],
      ["UNKNOWN_MUTATION_SYMBOL", semanticTest.id],
    ]);
  });

  it("validates every advanced expression sink and rejects forged local ownership", () => {
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const missing = () => ({
      kind: "path" as const,
      root: "missing",
      segments: [],
      target: { kind: "builtin" as const, name: "missing" },
    });
    const entity = { ...parsedNodeFixtures.entity, id: "entity.advanced-expression", name: "AdvancedExpression" };
    const field = { ...parsedNodeFixtures.field, id: "field.advanced-expression.value", name: "value", valueType: { kind: "primitive" as const, name: "string" as const } };
    const capability = { ...parsedNodeFixtures.capability, id: "capability.advanced-expression", name: "AdvancedExpression" };
    const firstAgent = { ...parsedNodeFixtures.agent, id: "agent.expression-first", name: "ExpressionFirst", reads: [entity.id], tools: [], toolIds: [], capabilityId: capability.id, emits: [], guards: [{ policy: "review", condition: literal(1) }] };
    const secondAgent = { ...firstAgent, id: "agent.expression-second", name: "ExpressionSecond", guards: [] };
    const handoff = { ...parsedNodeFixtures.handoff, id: "handoff.expression", name: "Expression", fromAgentId: firstAgent.id, toAgentId: secondAgent.id, condition: literal(1), transfer: ["context"] };
    const event = { ...parsedNodeFixtures.event, id: "event.expression", name: "Expression", fields: [{ name: "optional", valueType: { kind: "primitive" as const, name: "string" as const }, required: false }] };
    const action = { ...parsedNodeFixtures.action, id: "action.expression", name: "ExpressionAction" };
    const process = { ...parsedNodeFixtures.process, id: "process.expression", name: "Expression", parameters: [], states: ["before", "after"], start: "before", transitions: [
      { from: "before", to: "after", eventId: event.id, condition: literal(1) },
      { from: "after", to: "before", operation: action.name, operationId: action.id, condition: literal(true) },
    ], timeouts: [], compensations: [] };
    const consistency = { ...parsedNodeFixtures.consistency, id: "consistency.expression", name: "Expression", resourceId: entity.id, partitionBy: field.name, invariant: literal(1) };
    const migration = { ...parsedNodeFixtures.migration, id: "migration.expression", name: "Expression", fromVersion: 1, toVersion: 2,
      additions: [
        { entityId: entity.id, field: "added", valueType: { kind: "primitive" as const, name: "string" as const }, required: true },
        { entityId: entity.id, field: "optionalAdded", valueType: { kind: "primitive" as const, name: "string" as const }, required: false },
      ],
      backfills: [
        { entityId: entity.id, field: "added", value: literal(1) },
        { entityId: entity.id, field: "optionalAdded", value: literal(null) },
      ], validations: [literal(1), missing()] };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.expression", name: "Expression" };
    const sync = { ...parsedNodeFixtures.sync, id: "sync.expression", name: "Expression", entityId: entity.id, remotePersistenceId: persistence.id,
      conflict: { kind: "serverWins" as const }, scope: literal(1) };
    const forged = { kind: "path" as const, root: "row", segments: [field.name], target: { kind: "local" as const, name: "row", ownerId: "spec.someone-else" } };
    const spec = { ...parsedNodeFixtures.spec, id: "spec.expression-owner", name: "ExpressionOwner", variable: "row", entityId: entity.id,
      assertion: { kind: "binary" as const, operator: "==" as const, left: forged, right: literal("value") } };
    const wrongKind = { kind: "path" as const, root: "row", segments: [field.name], target: { kind: "parameter" as const, name: "row", ownerId: "spec.expression-kind" } };
    const specKind = { ...parsedNodeFixtures.spec, id: "spec.expression-kind", name: "ExpressionKind", variable: "row", entityId: entity.id,
      assertion: { kind: "binary" as const, operator: "==" as const, left: wrongKind, right: literal("value") } };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, capability, firstAgent, secondAgent, handoff, event, action, process, consistency, migration, persistence, sync, spec, specKind]),
      edges: [{ kind: "contains", from: entity.id, to: field.id }],
    }));
    const codes = diagnostics.map(({ code }) => code);
    for (const code of [
      "INVALID_AGENT_GUARD_CONDITION", "INVALID_HANDOFF_CONDITION", "INVALID_PROCESS_CONDITION",
      "INVALID_CONSISTENCY_INVARIANT", "INVALID_MIGRATION_BACKFILL_VALUE", "INVALID_MIGRATION_VALIDATION",
      "INVALID_SYNC_SCOPE",
    ]) expect(codes).toContain(code);
    expect(diagnostics.filter(({ code, targetId }) => code === "UNKNOWN_MUTATION_SYMBOL" && targetId === migration.id)).toHaveLength(1);
    expect(diagnostics.filter(({ code, targetId }) => code === "UNKNOWN_MUTATION_SYMBOL" && targetId === spec.id)).toHaveLength(1);
    expect(diagnostics.filter(({ code, targetId }) => code === "UNKNOWN_MUTATION_SYMBOL" && targetId === specKind.id)).toHaveLength(1);
    expect(diagnostics.filter(({ code, targetId }) => code === "INVALID_MIGRATION_BACKFILL_VALUE" && targetId === migration.id)).toHaveLength(1);
  });

  it("executes valid defensive analyzer alternatives without hiding them behind aggregate fixtures", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const optionalString = { kind: "optional" as const, value: stringType };
    const extern = { ...parsedNodeFixtures.externFunction, id: "extern-function.clock", name: "Clock", parameters: [], resultType: stringType, purity: "pure" as const, determinism: "nondeterministic" as const };
    const call = { kind: "call" as const, callee: { kind: "externFunction" as const, id: extern.id, name: extern.name }, arguments: [] };
    const fn = { ...parsedNodeFixtures.function, id: "function.clock", name: "ClockWrapper", parameters: [], resultType: stringType, body: call };
    const invariant = { ...parsedNodeFixtures.invariant, id: "invariant.clock", name: "ClockInvariant", entityId: "entity.source", condition: call };
    const missingOperandInvariant = { ...parsedNodeFixtures.invariant, id: "invariant.missing-operand", name: "MissingOperand", entityId: "entity.source", condition: {
      kind: "binary" as const, operator: ">" as const,
      left: { kind: "path" as const, root: "missing", segments: [], target: { kind: "local" as const, name: "missing", ownerId: "invariant.missing-operand" } },
      right: { kind: "literal" as const, value: 1 },
    } };
    const source = { ...parsedNodeFixtures.entity, id: "entity.source", name: "Source" };
    const target = { ...parsedNodeFixtures.entity, id: "entity.target", name: "Target" };
    const optionalField = { ...parsedNodeFixtures.field, id: "field.optional", name: "optional", valueType: optionalString, required: false };
    const relation = { ...parsedNodeFixtures.relation, id: "relation.optional", name: "OptionalTarget", property: "target", inverse: "sources", relationType: "manyToOne" as const, required: false };
    const requiredRelation = { ...relation, id: "relation.required", name: "RequiredTarget", property: "requiredTarget", inverse: "requiredSources", relationType: "oneToOne" as const, required: true };
    const query = { ...parsedNodeFixtures.query, id: "query.optional", name: "OptionalQuery", sourceAlias: "source", resultType: { kind: "reference" as const, entityId: source.id },
      parameters: [], traversals: [], predicate: call, groupBy: [], orderBy: [],
      selections: [{ name: "target", expression: { kind: "path" as const, root: "source", segments: ["target"], target: { kind: "queryAlias" as const, name: "source", queryId: "query.optional", entityId: source.id } } }] };
    const cache = { ...parsedNodeFixtures.queryCache, id: "query-cache.optional", name: "OptionalCache" };
    const inferredQuery = (id: string, traversals: any[] = []) => ({ ...parsedNodeFixtures.query, id, name: id, sourceAlias: "source", resultType: undefined, cardinality: "many" as const,
      parameters: [], traversals, predicate: undefined, groupBy: [], orderBy: [], selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }] });
    const queryVariants = [
      inferredQuery("query.no-source"),
      inferredQuery("query.bad-parent", [{ path: { kind: "path", root: "missing", segments: ["target"] }, alias: "bad", optional: false }]),
      inferredQuery("query.no-relation", [{ path: { kind: "path", root: "source", segments: ["missing"] }, alias: "bad", optional: false }]),
      inferredQuery("query.required-traversal", [{ path: { kind: "path", root: "source", segments: ["requiredTarget"] }, alias: "target", optional: false }]),
    ];
    const inverseQuery = inferredQuery("query.inverse-traversal", [{ path: { kind: "path", root: "source", segments: ["requiredSources"] }, alias: "sourceOwner", optional: false }]);
    const queryViews = queryVariants.map((candidate, index) => ({ ...parsedNodeFixtures.view, id: `view.query-variant-${index}`, name: `QueryVariant${index}`, renderTree: [] }));
    const unboundServerState = { ...parsedNodeFixtures.serverState, id: "server-state.unbound", name: "Unbound" };
    const serverView = { ...parsedNodeFixtures.view, id: "view.server-unbound", name: "ServerUnbound", renderTree: [] };
    const mutation = { ...parsedNodeFixtures.mutation, id: "mutation.optional", name: "OptionalMutation", operation: "statements" as const, inputs: [], resultType: undefined,
      statements: [{ kind: "create" as const, entityId: source.id, fields: [{ name: optionalField.name, value: { kind: "literal" as const, value: "ok" } }] }] };
    const store = { ...parsedNodeFixtures.keyValueStore, id: "key-value-store.rate", name: "RateStore", namespaces: ["rate"] };
    const protectedRate = { ...parsedNodeFixtures.rateLimit, id: "rate-limit.query", name: "QueryRate", key: "principal" as const, namespace: "rate" };
    const action = { ...parsedNodeFixtures.action, id: "action.uninvoked", name: "Uninvoked" };
    const actionRate = { ...parsedNodeFixtures.rateLimit, id: "rate-limit.action", name: "ActionRate", key: "principal" as const, namespace: "rate" };
    const protectedAction = { ...parsedNodeFixtures.action, id: "action.protected", name: "Protected" };
    const protectedActionRate = { ...parsedNodeFixtures.rateLimit, id: "rate-limit.protected-action", name: "ProtectedActionRate", key: "principal" as const, namespace: "rate" };
    const protectedMutation = { ...mutation, id: "mutation.protected", name: "ProtectedMutation", statements: [{
      kind: "create" as const, entityId: source.id, fields: [
        { name: optionalField.name, value: { kind: "literal" as const, value: null } },
        { name: optionalField.name, value: { kind: "path" as const, root: "missing", segments: [], target: { kind: "local" as const, name: "missing", ownerId: "mutation.protected" } } },
      ],
    }] };
    const rateCapability = { ...parsedNodeFixtures.capability, id: "capability.rate", name: "Rate" };
    const invalidTargetRate = { ...parsedNodeFixtures.rateLimit, id: "rate-limit.entity", name: "EntityRate", key: "principal" as const, namespace: "rate" };
    const session = { ...parsedNodeFixtures.sessionState, id: "session-state.wrong", name: "WrongSession" };
    const role = { ...parsedNodeFixtures.role, id: "role.session", name: "SessionRole" };
    const stringFeature = { ...parsedNodeFixtures.featureFlag, id: "feature.string", name: "StringFeature", valueKind: "string" as const, defaultValue: "on", environments: { production: "off" } };
    const integerFeature = { ...parsedNodeFixtures.featureFlag, id: "feature.integer", name: "IntegerFeature", valueKind: "integer" as const, defaultValue: 1, environments: { production: 1.5 } };
    const wrongOutbox = { ...parsedNodeFixtures.outbox, id: "outbox.wrong", name: "WrongOutbox", persistenceId: source.id };
    const fixture = applicationIrSchema.parse({
      ...minimalIr([extern, fn, invariant, missingOperandInvariant, source, target, optionalField, relation, requiredRelation, query, cache, ...queryVariants, inverseQuery, ...queryViews, unboundServerState, serverView, mutation, protectedMutation, store, protectedRate, action, actionRate, protectedAction, protectedActionRate, rateCapability, invalidTargetRate, session, role, stringFeature, integerFeature, wrongOutbox]),
      edges: [
        { kind: "contains", from: source.id, to: optionalField.id },
        { kind: "relatesFrom", from: relation.id, to: source.id }, { kind: "relatesTo", from: relation.id, to: target.id },
        { kind: "relatesFrom", from: requiredRelation.id, to: source.id }, { kind: "relatesTo", from: requiredRelation.id, to: target.id },
        { kind: "reads", from: query.id, to: source.id }, { kind: "cachesQuery", from: cache.id, to: query.id },
        { kind: "constrains", from: invariant.id, to: source.id }, { kind: "writes", from: mutation.id, to: source.id },
        { kind: "constrains", from: missingOperandInvariant.id, to: source.id },
        { kind: "limits", from: protectedRate.id, to: query.id }, { kind: "usesKeyValueStore", from: protectedRate.id, to: store.id },
        { kind: "limits", from: actionRate.id, to: action.id }, { kind: "usesKeyValueStore", from: actionRate.id, to: store.id },
        { kind: "invokes", from: action.id, to: mutation.id },
        { kind: "limits", from: protectedActionRate.id, to: protectedAction.id }, { kind: "usesKeyValueStore", from: protectedActionRate.id, to: store.id },
        { kind: "invokes", from: protectedAction.id, to: protectedMutation.id }, { kind: "requires", from: protectedMutation.id, to: rateCapability.id },
        { kind: "limits", from: invalidTargetRate.id, to: source.id }, { kind: "usesKeyValueStore", from: invalidTargetRate.id, to: store.id },
        { kind: "represents", from: session.id, to: source.id }, { kind: "holdsRole", from: session.id, to: role.id },
        ...queryVariants.slice(1).map((candidate) => ({ kind: "reads" as const, from: candidate.id, to: source.id })),
        { kind: "reads", from: inverseQuery.id, to: target.id },
        ...queryViews.map((view, index) => ({ kind: "binds" as const, from: view.id, to: queryVariants[index]!.id })),
        { kind: "binds", from: serverView.id, to: unboundServerState.id },
      ],
      authorization: { ...authorization, operations: [{ id: "operation.query", name: "ProtectedQuery", operationId: query.id, operationKind: "query", permissionId: "permission.missing", resource: { kind: "collection", entityId: source.id }, serverAssignments: [], relationshipChanges: [] }] },
    });
    const codes = collectDiagnostics(fixture).map(({ code }) => code);
    expect(codes).toEqual(expect.arrayContaining(["IMPURE_FUNCTION_CALL", "UNSAFE_INVARIANT_CALL", "UNSAFE_CACHEABLE_QUERY_CALL", "RATE_LIMIT_PRINCIPAL_UNAVAILABLE", "INVALID_SESSION_ROLE_CLAIM"]));
    expect(codes).toContain("MUTATION_FIELD_TYPE_MISMATCH");
    expect(codes.filter((code) => code === "RATE_LIMIT_PRINCIPAL_UNAVAILABLE")).toHaveLength(2);
  });

  it("maps statement mutation dataflow, dependency, payload, and transaction failures", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const integerType = { kind: "primitive" as const, name: "integer" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.mutation", name: "Entity" };
    const field = { ...parsedNodeFixtures.field, id: "field.required", name: "required", valueType: stringType, required: true };
    const query = {
      ...parsedNodeFixtures.query, id: "query.called", name: "Called", cardinality: "one" as const,
      parameters: [{ name: "value", valueType: integerType }], selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }],
    };
    const integration = { ...parsedNodeFixtures.integration, id: "integration.api", name: "API", operations: [{
      name: "fixture", parameters: [{ name: "value", valueType: integerType }], resultType: integerType, legacy: false,
    }] };
    const event = { ...parsedNodeFixtures.event, id: "event.changed", name: "Changed", fields: [{ name: "required", valueType: stringType, required: true }] };
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.statements", name: "Statements", operation: "statements" as const,
      transactional: false, resultType: stringType,
      inputs: [{ name: "same", valueType: integerType, required: true }, { name: "same", valueType: integerType, required: true }],
      statements: [
        { kind: "let" as const, name: "same", value: { kind: "literal" as const, value: 1 } },
        { kind: "create" as const, entityId: entity.id, fields: [{ name: "unknown", value: { kind: "literal" as const, value: 1 } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } }] },
        { kind: "query" as const, queryId: query.id, arguments: [] },
        { kind: "query" as const, queryId: "query.missing", arguments: [] },
        { kind: "invoke" as const, integrationId: integration.id, operation: "fixture", arguments: [{ name: "value", value: { kind: "literal" as const, value: "bad" } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } }] },
        { kind: "invoke" as const, integrationId: integration.id, operation: "fixture", arguments: [] },
        { kind: "invoke" as const, integrationId: "integration.missing", operation: "missing", arguments: [] },
        { kind: "update" as const, entityId: entity.id, key: { kind: "literal" as const, value: 1 }, fields: [{ name: field.name, value: { kind: "literal" as const, value: 1 } }] },
        { kind: "assert" as const, condition: { kind: "literal" as const, value: 1 }, message: "Must hold" },
        { kind: "emit" as const, eventId: event.id, fields: [{ name: "unknown", value: { kind: "literal" as const, value: 1 } }] },
        { kind: "return" as const, value: { kind: "literal" as const, value: 1 } },
        { kind: "return" as const, value: { kind: "literal" as const, value: 1 } },
      ],
    };
    const undeclared = { ...parsedNodeFixtures.mutation, id: "mutation.undeclared", operation: "statements" as const, transactional: true, statements: [{ kind: "return" as const, value: { kind: "literal" as const, value: 1 } }] };
    const firstTransaction = { ...parsedNodeFixtures.transaction, id: "transaction.first", name: "First" };
    const secondTransaction = { ...parsedNodeFixtures.transaction, id: "transaction.second", name: "Second" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, query, integration, event, mutation, undeclared, firstTransaction, secondTransaction]),
      edges: [
        { kind: "contains", from: entity.id, to: field.id }, { kind: "reads", from: query.id, to: entity.id },
        { kind: "includes", from: firstTransaction.id, to: mutation.id }, { kind: "includes", from: secondTransaction.id, to: mutation.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps runtime adapter configuration and audit policy failures", () => {
    const deployment = { ...parsedNodeFixtures.deployment, id: "deployment.runtime" };
    const search = { ...parsedNodeFixtures.searchAdapter, id: "search-adapter.invalid", authentication: "basic" as const, usernameConfigurationKey: "SAME_KEY", passwordConfigurationKey: "SAME_KEY", urlConfigurationKey: "SAME_KEY" };
    const vectorIndex = { ...parsedNodeFixtures.vectorIndex, id: "vector-index.runtime", dimensions: 3 };
    const embedding = { ...parsedNodeFixtures.embeddingProvider, id: "embedding.invalid", protocol: "http" as const, authentication: "apiKey" as const, dimensions: 2 };
    const vector = { ...parsedNodeFixtures.vectorAdapter, id: "vector-adapter.invalid", authentication: "apiKey" as const };
    const mutation = { ...parsedNodeFixtures.mutation, id: "mutation.audited", operation: "statements" as const, transactional: false, inputs: [], statements: [{ kind: "assert" as const, condition: { kind: "literal" as const, value: true }, message: "ok" }] };
    const firstAudit = { ...parsedNodeFixtures.audit, id: "audit.first", subjectInput: "missing", redactInputs: ["alsoMissing"] };
    const secondAudit = { ...parsedNodeFixtures.audit, id: "audit.second", subjectInput: "missing", redactInputs: [] };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([deployment, search, vectorIndex, embedding, vector, mutation, firstAudit, secondAudit]),
      edges: [
        { kind: "bindsSearchAdapter", from: deployment.id, to: search.id },
        { kind: "bindsEmbeddingProvider", from: deployment.id, to: embedding.id },
        { kind: "bindsVectorAdapter", from: deployment.id, to: vector.id },
        { kind: "embedsVectorIndex", from: embedding.id, to: vectorIndex.id },
        { kind: "adaptsVectorIndex", from: vector.id, to: vectorIndex.id },
        { kind: "audits", from: firstAudit.id, to: mutation.id }, { kind: "audits", from: secondAudit.id, to: mutation.id },
        { kind: "audits", from: firstAudit.id, to: deployment.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps duplicate deployment bindings for every runtime adapter class", () => {
    const deployment = { ...parsedNodeFixtures.deployment, id: "deployment.duplicates" };
    const integration = { ...parsedNodeFixtures.integration, id: "integration.one" };
    const secondIntegration = { ...parsedNodeFixtures.integration, id: "integration.two" };
    const blob = { ...parsedNodeFixtures.blobAdapter, id: "blob-adapter.one" };
    const cache = { ...parsedNodeFixtures.cacheAdapter, id: "cache-adapter.one" };
    const keyValue = { ...parsedNodeFixtures.keyValueAdapter, id: "key-value-adapter.one" };
    const scheduler = { ...parsedNodeFixtures.schedulerAdapter, id: "scheduler-adapter.one" };
    const secondScheduler = { ...parsedNodeFixtures.schedulerAdapter, id: "scheduler-adapter.two" };
    const search = { ...parsedNodeFixtures.searchAdapter, id: "search-adapter.one" };
    const twice = (kind: string, to: string) => [{ kind, from: deployment.id, to }, { kind, from: deployment.id, to }];
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([deployment, integration, secondIntegration, blob, cache, keyValue, scheduler, secondScheduler, search]),
      edges: [
        { kind: "bindsIntegration", from: deployment.id, to: integration.id, configurationKey: "SHARED_KEY" },
        { kind: "bindsIntegration", from: deployment.id, to: integration.id, configurationKey: "SECOND_KEY" },
        { kind: "bindsIntegration", from: deployment.id, to: secondIntegration.id, configurationKey: "SHARED_KEY" },
        ...twice("bindsBlobAdapter", blob.id), ...twice("bindsCacheAdapter", cache.id),
        ...twice("bindsKeyValueAdapter", keyValue.id),
        { kind: "bindsSchedulerAdapter", from: deployment.id, to: scheduler.id },
        { kind: "bindsSchedulerAdapter", from: deployment.id, to: secondScheduler.id },
        ...twice("bindsSearchAdapter", search.id),
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps relation storage/join collisions and function/invariant purity contracts", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const source = { ...parsedNodeFixtures.entity, id: "entity.source-relation", name: "Source" };
    const target = { ...parsedNodeFixtures.entity, id: "entity.target-relation", name: "Target" };
    const join = { ...parsedNodeFixtures.entity, id: "entity.join", name: "Join" };
    const collision = { ...parsedNodeFixtures.field, id: "field.owner-id", name: "ownerId", valueType: stringType };
    const reference = { ...parsedNodeFixtures.field, id: "field.reference", name: "reference", valueType: { kind: "reference" as const, entityId: target.id } };
    const relation = { ...parsedNodeFixtures.relation, id: "relation.first", property: "owner", inverse: "sources", joinEntityId: join.id, relationType: "oneToOne" as const };
    const duplicateRelation = { ...relation, id: "relation.second", name: "Second" };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.source", name: "Persistence" };
    const impureExtern = { ...parsedNodeFixtures.externFunction, id: "extern.impure", name: "Impure", purity: "readonly" as const, determinism: "nondeterministic" as const };
    const functionNode = {
      ...parsedNodeFixtures.function, id: "function.invalid", name: "Invalid", resultType: stringType,
      body: { kind: "object" as const, fields: [
        { name: "state", value: { kind: "path" as const, root: "state", segments: [], target: { kind: "state" as const, name: "state", stateId: "state.missing" } } },
        { name: "builtin", value: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "now" }, arguments: [] } },
        { name: "extern", value: { kind: "call" as const, callee: { kind: "externFunction" as const, id: impureExtern.id, name: impureExtern.name }, arguments: [] } },
        { name: "missing", value: { kind: "call" as const, callee: { kind: "function" as const, id: "function.missing", name: "Missing" }, arguments: [] } },
      ] },
    };
    const invariant = { ...parsedNodeFixtures.invariant, id: "invariant.type", entityId: source.id, condition: { kind: "literal" as const, value: "wrong" } };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([source, target, join, collision, reference, relation, duplicateRelation, persistence, impureExtern, functionNode, invariant]),
      edges: [
        { kind: "contains", from: source.id, to: collision.id }, { kind: "contains", from: source.id, to: reference.id },
        { kind: "relatesFrom", from: relation.id, to: source.id }, { kind: "relatesTo", from: relation.id, to: target.id },
        { kind: "relatesFrom", from: duplicateRelation.id, to: source.id }, { kind: "relatesTo", from: duplicateRelation.id, to: target.id },
        { kind: "stores", from: persistence.id, to: source.id }, { kind: "constrains", from: invariant.id, to: source.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps rate-limit, idempotency, and inbound-webhook governance failures", () => {
    const store = { ...parsedNodeFixtures.keyValueStore, id: "key-value.runtime", namespaces: ["declared"] };
    const action = { ...parsedNodeFixtures.action, id: "action.public" };
    const rate = { ...parsedNodeFixtures.rateLimit, id: "rate.invalid", namespace: "missing", key: "principal" as const };
    const firstPolicy = { ...parsedNodeFixtures.idempotencyPolicy, id: "idempotency.first", namespace: "missing" };
    const secondPolicy = { ...parsedNodeFixtures.idempotencyPolicy, id: "idempotency.second", namespace: "missing" };
    const event = { ...parsedNodeFixtures.event, id: "event.webhook" };
    const invalidInbound = { ...parsedNodeFixtures.webhook, id: "webhook.invalid", direction: "receives" as const };
    const unknownNamespace = { ...parsedNodeFixtures.webhook, id: "webhook.namespace", direction: "receives" as const, replayWindowSeconds: 60, replayNamespace: "missing" };
    const outbound = (id: string, overrides: Record<string, unknown> = {}) => ({ ...parsedNodeFixtures.webhook, id, name: id, direction: "sends" as const,
      endpointConfigurationKey: "ENDPOINT", retries: 1, backoff: "fixed" as const, timeoutSeconds: 1, deadLetter: false, ...overrides });
    const outboundNodes = [
      outbound("webhook.outbound-valid"), outbound("webhook.outbound-endpoint", { endpointConfigurationKey: undefined }),
      outbound("webhook.outbound-retries", { retries: undefined }), outbound("webhook.outbound-backoff", { backoff: undefined }),
      outbound("webhook.outbound-timeout", { timeoutSeconds: undefined }), outbound("webhook.outbound-dead-letter", { deadLetter: undefined }),
      outbound("webhook.outbound-store"),
    ];
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([store, action, rate, firstPolicy, secondPolicy, event, invalidInbound, unknownNamespace, ...outboundNodes]),
      edges: [
        { kind: "limits", from: rate.id, to: action.id }, { kind: "usesKeyValueStore", from: rate.id, to: store.id },
        { kind: "governsIdempotency", from: firstPolicy.id, to: action.id }, { kind: "usesKeyValueStore", from: firstPolicy.id, to: store.id },
        { kind: "governsIdempotency", from: secondPolicy.id, to: action.id }, { kind: "usesKeyValueStore", from: secondPolicy.id, to: store.id },
        { kind: "webhookEvent", from: invalidInbound.id, to: event.id },
        { kind: "webhookEvent", from: unknownNamespace.id, to: event.id }, { kind: "usesKeyValueStore", from: unknownNamespace.id, to: store.id },
        ...outboundNodes.map((webhook) => ({ kind: "webhookEvent" as const, from: webhook.id, to: event.id })),
        { kind: "usesKeyValueStore", from: "webhook.outbound-store", to: store.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps cache multiplicity and search/vector index projection refresh failures", () => {
    const entity = { ...parsedNodeFixtures.entity, id: "entity.indexed" };
    const objectField = { ...parsedNodeFixtures.field, id: "field.object", name: "object", valueType: { kind: "object" as const, fields: [{ name: "value", valueType: { kind: "primitive" as const, name: "string" as const } }] } };
    const query = { ...parsedNodeFixtures.query, id: "query.cached", cardinality: "many" as const, selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }] };
    const firstCache = { ...parsedNodeFixtures.queryCache, id: "cache.first" };
    const secondCache = { ...parsedNodeFixtures.queryCache, id: "cache.second" };
    const event = { ...parsedNodeFixtures.event, id: "event.refresh", fields: [] };
    const noSearch = { ...parsedNodeFixtures.searchIndex, id: "search-index.no-search", documentId: "id", fields: [{ name: "id", type: "keyword" as const, capabilities: ["stored" as const] }] };
    const nonScalar = { ...parsedNodeFixtures.searchIndex, id: "search-index.non-scalar", documentId: "id", fields: [{ name: objectField.name, type: "keyword" as const, capabilities: ["filterable" as const] }] };
    const vector = { ...parsedNodeFixtures.vectorIndex, id: "vector-index.refresh", documentId: "id" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, objectField, query, firstCache, secondCache, event, noSearch, nonScalar, vector]),
      edges: [
        { kind: "contains", from: entity.id, to: objectField.id }, { kind: "contains", from: entity.id, to: event.id }, { kind: "reads", from: query.id, to: entity.id },
        { kind: "cachesQuery", from: firstCache.id, to: query.id }, { kind: "cachesQuery", from: secondCache.id, to: query.id },
        { kind: "invalidatedBy", from: firstCache.id, to: event.id }, { kind: "invalidatedBy", from: firstCache.id, to: event.id },
        { kind: "indexesEntity", from: noSearch.id, to: entity.id }, { kind: "indexesEntity", from: nonScalar.id, to: entity.id },
        { kind: "refreshesSearchIndex", from: noSearch.id, to: event.id },
        { kind: "indexesVectorEntity", from: vector.id, to: entity.id }, { kind: "refreshesVectorIndex", from: vector.id, to: event.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps component declaration, slot, recursive render, and dependency failures", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const selfInstance = { kind: "componentInstance" as const, id: "instance.self", componentId: "component.structural", bindings: [], slots: [], children: [], variants: [] };
    const component = {
      ...parsedNodeFixtures.component, id: "component.structural", name: "Structural",
      props: [{ name: "same", valueType: stringType }, { name: "same", valueType: stringType }],
      slots: ["declared", "declared"], variants: ["same", "same"], emittedEventIds: ["event.missing", "entity.not-event"],
      renderTree: [
        { kind: "slot" as const, name: "undeclared", fallback: [] }, { kind: "slot" as const, name: "undeclared", fallback: [] },
        selfInstance,
        { kind: "button" as const, label: "Dispatch", handler: { kind: "dispatch" as const, actionId: "action.missing" } },
      ],
    };
    expect(collectDiagnostics(applicationIrSchema.parse(minimalIr([component, { ...parsedNodeFixtures.entity, id: "entity.not-event", name: "NotEvent" }])))).toMatchSnapshot();
  });

  it("maps form input type, upload asset, and currency diagnostics", () => {
    const stringType = { kind: "primitive" as const, name: "string" as const };
    const integerType = { kind: "primitive" as const, name: "integer" as const };
    const cycle = { ...parsedNodeFixtures.type, id: "type.form-cycle", name: "FormCycle", value: { kind: "named" as const, typeId: "type.form-cycle" } };
    const names = ["badType", "unknownType", "uploadNoId", "uploadMissing", "uploadDocument", "moneyDecimal", "moneyMissing", "moneyInvalid"];
    const mutation = { ...parsedNodeFixtures.mutation, id: "mutation.form-types", operation: "statements" as const, transactional: true, inputs: names.map((name) => ({ name, valueType: name.startsWith("upload") ? stringType : name === "unknownType" ? { kind: "named" as const, typeId: cycle.id } : name === "moneyDecimal" ? { kind: "primitive" as const, name: "decimal" as const } : integerType, required: true })), statements: [] };
    const action = { ...parsedNodeFixtures.action, id: "action.form-types" };
    const documentAsset = { ...parsedNodeFixtures.asset, id: "asset.document", content: "document" as const };
    const common = { label: "Field", required: true, options: [] as string[] };
    const view = { ...parsedNodeFixtures.view, id: "view.form-types", renderTree: [{
      kind: "form" as const, id: "form.types", actionId: action.id, submitLabel: "Submit", fields: [
        { ...common, name: "badType", input: "boolean" as const },
        { ...common, name: "unknownType", input: "text" as const },
        { ...common, name: "uploadNoId", input: "upload" as const },
        { ...common, name: "uploadMissing", input: "upload" as const, assetId: "asset.missing" },
        { ...common, name: "uploadDocument", input: "upload" as const, assetId: documentAsset.id },
        { ...common, name: "moneyDecimal", input: "money" as const, currency: "USD" },
        { ...common, name: "moneyMissing", input: "money" as const },
        { ...common, name: "moneyInvalid", input: "money" as const, currency: "123" },
      ],
    }] };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([cycle, mutation, action, documentAsset, view]), edges: [{ kind: "invokes", from: action.id, to: mutation.id }],
    }))).toMatchSnapshot();
  });

  it("maps layout/navigation ordering and session role/capability closure failures", () => {
    const layout = { ...parsedNodeFixtures.layout, id: "layout.routes", regions: ["main"] };
    const placed = { ...parsedNodeFixtures.view, id: "view.placed" };
    const outside = { ...parsedNodeFixtures.view, id: "view.outside" };
    const navigation = { ...parsedNodeFixtures.navigation, id: "navigation.routes", startRoute: "same" };
    const identity = { ...parsedNodeFixtures.identity, id: "identity.session", claims: [] };
    const role = { ...parsedNodeFixtures.role, id: "role.session" };
    const capability = { ...parsedNodeFixtures.capability, id: "capability.session" };
    const session = { ...parsedNodeFixtures.sessionState, id: "session.invalid" };
    const legacyButton = { ...parsedNodeFixtures.component, id: "component.legacy", componentType: "button" as const, label: "Legacy" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([layout, placed, outside, navigation, identity, role, capability, session, legacyButton]),
      edges: [
        { kind: "places", from: layout.id, to: placed.id, region: "missing" }, { kind: "places", from: layout.id, to: placed.id, region: "missing" },
        { kind: "usesLayout", from: navigation.id, to: layout.id },
        { kind: "routes", from: navigation.id, to: placed.id, name: "same", path: "/same", order: 1 },
        { kind: "routes", from: navigation.id, to: outside.id, name: "same", path: "/same", order: 3 },
        { kind: "represents", from: session.id, to: identity.id }, { kind: "holdsRole", from: session.id, to: role.id },
        { kind: "grants", from: role.id, to: capability.id },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps workflow ordering and typed job integration call failures", () => {
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const event = { ...parsedNodeFixtures.event, id: "event.workflow" };
    const workflow = { ...parsedNodeFixtures.workflow, id: "workflow.invalid" };
    const firstJob = { ...parsedNodeFixtures.job, id: "job.first" };
    const secondJob = { ...parsedNodeFixtures.job, id: "job.second" };
    const integration = { ...parsedNodeFixtures.integration, id: "integration.typed", operations: [{ name: "run", parameters: [{ name: "value", valueType: integer }], resultType: integer, legacy: false }] };
    const deployment = { ...parsedNodeFixtures.deployment, id: "deployment.integration" };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([event, workflow, firstJob, secondJob, integration, deployment]),
      edges: [
        { kind: "triggeredBy", from: workflow.id, to: event.id },
        { kind: "schedules", from: workflow.id, to: firstJob.id, order: 2 },
        { kind: "schedules", from: workflow.id, to: secondJob.id, order: 2 },
        { kind: "calls", from: firstJob.id, to: integration.id, operation: "run", arguments: [
          { name: "value", value: { kind: "literal", value: "bad" } }, { name: "value", value: { kind: "literal", value: 1 } },
          { name: "value", value: { kind: "path", root: "missing", segments: [], target: { kind: "local", name: "missing", ownerId: firstJob.id } } },
          { name: "value", value: { kind: "call", callee: { kind: "builtinFunction", name: "unsupported" }, arguments: [] } },
          { name: "value", value: { kind: "literal", value: null } }, { name: "value", value: { kind: "literal", value: "bad" } },
          { name: "unknown", value: { kind: "literal", value: 1 } },
        ] },
        { kind: "calls", from: secondJob.id, to: integration.id, operation: "missing", arguments: [] },
        { kind: "calls", from: secondJob.id, to: integration.id, operation: "run" },
        { kind: "bindsIntegration", from: deployment.id, to: integration.id, configurationKey: "INTEGRATION_KEY" },
      ],
    }));
    expect(diagnostics).toMatchSnapshot();
  });

  it("maps recursive mutation expression and return diagnostics", () => {
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const string = { kind: "primitive" as const, name: "string" as const };
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const entity = { ...parsedNodeFixtures.entity, id: "entity.expression" };
    const query = { ...parsedNodeFixtures.query, id: "query.expression", parameters: [{ name: "value", valueType: integer }], cardinality: "one" as const, selections: [{ name: "value", expression: literal(1) }] };
    const optionalQuery = { ...parsedNodeFixtures.query, id: "query.expression-optional", parameters: [], cardinality: "optionalOne" as const, resultType: integer, selections: [{ name: "value", expression: literal(1) }] };
    const manyQuery = { ...parsedNodeFixtures.query, id: "query.expression-many", parameters: [], cardinality: "many" as const, resultType: integer, selections: [{ name: "value", expression: literal(1) }] };
    const event = { ...parsedNodeFixtures.event, id: "event.expression", fields: [{ name: "value", valueType: string, required: true }] };
    const cycle = { ...parsedNodeFixtures.type, id: "type.mutation-cycle", name: "MutationCycle", value: { kind: "named" as const, typeId: "type.mutation-cycle" } };
    const callable = {
      ...parsedNodeFixtures.function, id: "function.mutation-expression", name: "MutationExpression",
      parameters: [{ name: "value", valueType: string }], resultType: string, body: literal("ok"),
    };
    const expressions = [
      { kind: "unary" as const, operator: "not" as const, operand: literal(1) },
      { kind: "unary" as const, operator: "-" as const, operand: literal(true) },
      { kind: "aggregate" as const, function: "sum" as const, operand: literal("text") },
      { kind: "aggregate" as const, function: "count" as const, operand: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "unsupported" }, arguments: [literal(1)] } },
      { kind: "conditional" as const, condition: literal(1), whenTrue: literal(1), whenFalse: literal("text") },
      { kind: "conditional" as const, condition: literal(true), whenTrue: { kind: "path" as const, root: "missing", segments: [], target: { kind: "local" as const, name: "missing", ownerId: "mutation.expressions" } }, whenFalse: literal("fallback") },
      { kind: "binary" as const, operator: "and" as const, left: literal(1), right: literal(true) },
      { kind: "binary" as const, operator: "+" as const, left: literal("text"), right: literal(1) },
      { kind: "binary" as const, operator: "+" as const, left: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "unsupported" }, arguments: [literal(1)] }, right: literal(1) },
      { kind: "binary" as const, operator: "+" as const, left: literal(1), right: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "unsupported" }, arguments: [literal(1)] } },
      { kind: "path" as const, root: "missing", segments: [], target: { kind: "local" as const, name: "missing", ownerId: "mutation.expressions" } },
      { kind: "path" as const, root: "input", segments: ["missing"], target: { kind: "parameter" as const, name: "input", ownerId: "mutation.expressions" } },
      { kind: "path" as const, root: "cycle", segments: ["value"], target: { kind: "parameter" as const, name: "cycle", ownerId: "mutation.expressions" } },
      { kind: "path" as const, root: "optionalCycle", segments: ["value"], target: { kind: "parameter" as const, name: "optionalCycle", ownerId: "mutation.expressions" } },
      { kind: "call" as const, callee: { kind: "function" as const, id: "function.missing", name: "Missing" }, arguments: [] },
      { kind: "call" as const, callee: { kind: "function" as const, id: callable.id, name: callable.name }, arguments: [] },
      { kind: "call" as const, callee: { kind: "function" as const, id: callable.id, name: callable.name }, arguments: [literal(1)] },
      { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "unsupported" }, arguments: [literal(1)] },
      { kind: "list" as const, items: [] },
    ];
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.expressions", operation: "statements" as const, transactional: true,
      inputs: [{ name: "input", valueType: integer, required: true }, { name: "cycle", valueType: { kind: "named" as const, typeId: cycle.id }, required: true }, { name: "optionalCycle", valueType: { kind: "optional" as const, value: { kind: "named" as const, typeId: cycle.id } }, required: true }], resultType: string,
      statements: [
        ...expressions.map((value, index) => ({ kind: "let" as const, name: `value${index}`, value })),
        { kind: "query" as const, queryId: query.id, arguments: [literal("wrong")] },
        { kind: "let" as const, name: "optionalResult", value: { kind: "query" as const, queryId: optionalQuery.id, arguments: [] } },
        { kind: "let" as const, name: "manyResult", value: { kind: "query" as const, queryId: manyQuery.id, arguments: [] } },
        { kind: "emit" as const, eventId: event.id, fields: [{ name: "value", value: literal(1) }, { name: "unknown", value: literal("x") }] },
        { kind: "emit" as const, eventId: entity.id, fields: [] },
        { kind: "return" as const, value: literal(1) },
      ],
    };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, query, optionalQuery, manyQuery, event, callable, cycle, mutation]),
      edges: [
        { kind: "reads", from: query.id, to: entity.id }, { kind: "reads", from: optionalQuery.id, to: entity.id }, { kind: "reads", from: manyQuery.id, to: entity.id },
        { kind: "queries", from: mutation.id, to: query.id }, { kind: "queries", from: mutation.id, to: optionalQuery.id }, { kind: "queries", from: mutation.id, to: manyQuery.id },
        { kind: "emits", from: mutation.id, to: event.id, payload: {} },
      ],
    }))).toMatchSnapshot();
  });

  it("maps remaining query, search, design-system, form, and component graph boundaries", () => {
    const source = { ...parsedNodeFixtures.entity, id: "entity.boundary-source" };
    const target = { ...parsedNodeFixtures.entity, id: "entity.boundary-target" };
    const relation = { ...parsedNodeFixtures.relation, id: "relation.boundary", property: "target", inverse: "sources" };
    const traversalQuery = { ...parsedNodeFixtures.query, id: "query.traversal", traversals: [{ path: { kind: "path" as const, root: "source", segments: ["target"] }, alias: "target", optional: false }], cardinality: "many" as const, selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }] };
    const emptyQuery = { ...parsedNodeFixtures.query, id: "query.empty", cardinality: "many" as const, selections: [] };
    const entityResultQuery = { ...parsedNodeFixtures.query, id: "query.entity-result", cardinality: "many" as const, resultType: { kind: "reference" as const, entityId: source.id }, selections: [{ name: "extra", expression: { kind: "literal" as const, value: 1 } }] };
    const search = { ...parsedNodeFixtures.searchAdapter, id: "search-adapter.incomplete", authentication: "basic" as const };
    const token = { ...parsedNodeFixtures.designToken, id: "token.incomplete", values: [{ mode: "light", value: "#fff" }, { mode: "light", value: "#eee" }] };
    const designSystem = { ...parsedNodeFixtures.designSystem, id: "design-system.invalid", modes: ["light", "dark"], defaultMode: "missing", tokenIds: [token.id], assetIds: [source.id, "design-asset.missing"] };
    const view = { ...parsedNodeFixtures.view, id: "view.unknowns", renderTree: [
      { kind: "form" as const, id: "form.unknown", actionId: "action.missing", fields: [{ name: "value", label: "Value", input: "text" as const, required: true, options: [] }], submitLabel: "Submit" },
      { kind: "componentInstance" as const, id: "instance.unknown", componentId: "component.missing", bindings: [], slots: [], children: [], variants: [] },
    ] };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([source, target, relation, traversalQuery, emptyQuery, entityResultQuery, search, token, designSystem, view]),
      edges: [
        { kind: "relatesFrom", from: relation.id, to: source.id }, { kind: "relatesTo", from: relation.id, to: target.id },
        { kind: "reads", from: traversalQuery.id, to: source.id }, { kind: "reads", from: emptyQuery.id, to: source.id }, { kind: "reads", from: entityResultQuery.id, to: source.id },
      ],
    }))).toMatchSnapshot();
  });

  it("maps dispatch, action-state, and navigation argument contracts", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const mutation = { ...parsedNodeFixtures.mutation, id: "mutation.action", operation: "statements" as const, transactional: true, inputs: [
      { name: "required", valueType: string, required: true }, { name: "typed", valueType: integer, required: false },
    ], statements: [{ kind: "assert" as const, condition: { kind: "literal" as const, value: true }, message: "ok" }] };
    const action = { ...parsedNodeFixtures.action, id: "action.typed", name: "TypedAction" };
    const actionState = (name: string, args: any[]) => ({ kind: "call" as const, callee: { kind: "builtinFunction" as const, name }, arguments: args });
    const badStateInput = { kind: "object" as const, fields: [
      { name: "unknown", value: { kind: "literal" as const, value: 1 } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } },
      { name: "typed", value: { kind: "literal" as const, value: "wrong" } },
    ] };
    const view = { ...parsedNodeFixtures.view, id: "view.actions", renderTree: [
      { kind: "button" as const, label: "Dispatch", handler: { kind: "dispatch" as const, actionId: action.id, arguments: [
        { name: "unknown", value: { kind: "literal" as const, value: 1 } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } },
        { name: "typed", value: { kind: "literal" as const, value: "wrong" } },
      ] } },
      { kind: "text" as const, value: actionState("actionState.TypedAction.pending", [badStateInput]) },
      { kind: "text" as const, value: actionState("actionState.Missing.pending.extra", []) },
      { kind: "text" as const, value: actionState("actionState.TypedAction.pending", [{ kind: "literal", value: 1 }]) },
      { kind: "button" as const, label: "Navigate", handler: { kind: "navigate" as const, route: "item", arguments: [
        { name: "unknown", value: { kind: "literal" as const, value: 1 } }, { name: "unknown", value: { kind: "literal" as const, value: 1 } },
      ] } },
    ] };
    const layout = { ...parsedNodeFixtures.layout, id: "layout.actions", regions: ["main"] };
    const navigation = { ...parsedNodeFixtures.navigation, id: "navigation.actions", startRoute: "item" };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([mutation, action, view, layout, navigation]),
      edges: [
        { kind: "invokes", from: action.id, to: mutation.id }, { kind: "usesLayout", from: navigation.id, to: layout.id },
        { kind: "places", from: layout.id, to: view.id, region: "main" },
        { kind: "routes", from: navigation.id, to: view.id, name: "item", path: "/item/:id", order: 0 },
      ],
    }))).toMatchSnapshot();
  });

  it("maps recursive interface expression, formatting, image, repeat, and condition diagnostics", () => {
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const text = (value: any, format?: any) => ({ kind: "text" as const, value, ...(format ? { format } : {}) });
    const callable = {
      ...parsedNodeFixtures.function, id: "function.interface-invalid", name: "InterfaceInvalid",
      parameters: [{ name: "value", valueType: { kind: "primitive" as const, name: "string" as const } }],
      resultType: { kind: "primitive" as const, name: "string" as const }, body: literal("ok"),
    };
    const optionalCondition = {
      ...parsedNodeFixtures.component, id: "component.optional-condition", name: "OptionalCondition",
      props: [{ name: "maybe", valueType: { kind: "optional" as const, value: { kind: "primitive" as const, name: "boolean" as const } } }],
      renderTree: [text({ kind: "conditional", condition: { kind: "path", root: "maybe", segments: [], target: { kind: "prop", name: "maybe", componentId: "component.optional-condition" } }, whenTrue: literal("yes"), whenFalse: literal("no") })],
    };
    const wrongAsset = { ...parsedNodeFixtures.entity, id: "entity.not-design-asset", name: "NotAsset" };
    const cycle = { ...parsedNodeFixtures.type, id: "type.interface-cycle", name: "InterfaceCycle", value: { kind: "named" as const, typeId: "type.interface-cycle" } };
    const cycleComponent = { ...parsedNodeFixtures.component, id: "component.interface-cycle", name: "InterfaceCycle", props: [
      { name: "cycle", valueType: { kind: "named" as const, typeId: cycle.id } },
      { name: "optionalCycle", valueType: { kind: "optional" as const, value: { kind: "named" as const, typeId: cycle.id } } },
    ], renderTree: [
      text({ kind: "path", root: "cycle", segments: ["value"], target: { kind: "prop", name: "cycle", componentId: "component.interface-cycle" } }),
      text({ kind: "path", root: "optionalCycle", segments: ["value"], target: { kind: "prop", name: "optionalCycle", componentId: "component.interface-cycle" } }),
      text({ kind: "path", root: "cycle", segments: [], target: { kind: "prop", name: "cycle", componentId: "component.interface-cycle" } }, { kind: "date" }),
    ] };
    const nullableComponent = { ...parsedNodeFixtures.component, id: "component.nullable", name: "Nullable", props: [
      { name: "required", valueType: { kind: "primitive" as const, name: "string" as const } },
      { name: "optional", valueType: { kind: "optional" as const, value: { kind: "primitive" as const, name: "string" as const } } },
    ], renderTree: [] };
    const noInvokeAction = { ...parsedNodeFixtures.action, id: "action.no-invoke", name: "NoInvoke" };
    const unknownPath = { kind: "path" as const, root: "missing", segments: [], target: { kind: "builtin" as const, name: "missing" } };
    const unknownValue = { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "unsupported" }, arguments: [] };
    const view = { ...parsedNodeFixtures.view, id: "view.expressions", renderTree: [
      { kind: "asset" as const, assetId: wrongAsset.id },
      { kind: "componentInstance" as const, id: "instance.unknown", componentId: "component.missing", bindings: [{ prop: "value", value: literal(1) }], variants: [], slots: [], children: [] },
      { kind: "componentInstance" as const, id: "instance.nullable", componentId: nullableComponent.id, bindings: [{ prop: "required", value: literal(null) }, { prop: "optional", value: literal(null) }], variants: [], slots: [], children: [] },
      text(literal(1.5)),
      text(literal(1.5), { kind: "money" as const, currency: "USD" }),
      text({ kind: "unary", operator: "not", operand: literal(1) }),
      text({ kind: "aggregate", function: "sum", operand: literal("text") }),
      text({ kind: "binary", operator: "and", left: literal(1), right: literal(true) }),
      text({ kind: "binary", operator: "+", left: literal("text"), right: literal(1) }),
      text({ kind: "binary", operator: "contains", left: literal(1), right: literal("text") }),
      text({ kind: "binary", operator: "==", left: literal(null), right: literal(1) }),
      text({ kind: "binary", operator: "==", left: literal(1), right: literal("text") }),
      text({ kind: "conditional", condition: literal(1), whenTrue: literal(1), whenFalse: literal("text") }),
      text({ kind: "conditional", condition: literal(true), whenTrue: unknownPath, whenFalse: literal("fallback") }),
      text({ kind: "list", items: [literal(1), literal("text")] }),
      text({ kind: "list", items: [] }),
      text({ kind: "aggregate", function: "sum", operand: unknownValue }),
      text({ kind: "binary", operator: "+", left: unknownValue, right: literal(1) }),
      text({ kind: "binary", operator: "+", left: literal(1), right: unknownValue }),
      text({ kind: "object", fields: [{ name: "value", value: literal(1) }] }),
      text({ kind: "call", callee: { kind: "builtinFunction", name: "unsupported" }, arguments: [literal(1)] }),
      text({ kind: "call", callee: { kind: "function", id: "function.missing", name: "Missing" }, arguments: [] }),
      text({ kind: "call", callee: { kind: "function", id: wrongAsset.id, name: wrongAsset.name }, arguments: [] }),
      text({ kind: "call", callee: { kind: "builtinFunction", name: "actionState.NoInvoke" }, arguments: [] }),
      text({ kind: "call", callee: { kind: "builtinFunction", name: "actionState.NoInvoke.pending" }, arguments: [{ kind: "object", fields: [] }] }),
      text({ kind: "call", callee: { kind: "function", id: callable.id, name: callable.name }, arguments: [] }),
      text({ kind: "call", callee: { kind: "function", id: callable.id, name: callable.name }, arguments: [literal(1)] }),
      text(literal(1), { kind: "date" as const }),
      { kind: "image" as const, source: literal(1), alt: literal(true), fit: "cover" as const, width: 1 },
      { kind: "repeat" as const, item: "item", collection: literal(1), children: [text(literal("item"))], loading: [], empty: [], error: [] },
      { kind: "repeat" as const, item: "item", collection: unknownValue, children: [text(literal("item"))], loading: [], empty: [], error: [] },
      { kind: "conditional" as const, condition: literal(1), children: [text(literal("yes"))], alternate: [] },
    ] };
    expect(collectDiagnostics(applicationIrSchema.parse(minimalIr([callable, optionalCondition, wrongAsset, cycle, cycleComponent, nullableComponent, noInvokeAction, view])))).toMatchSnapshot();
  });

  it("maps update assignment, event input, mutation capability, and unknown entity failures", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.update" };
    const field = { ...parsedNodeFixtures.field, id: "field.update", valueType: string };
    const outside = { ...parsedNodeFixtures.field, id: "field.outside-update", valueType: string };
    const capability = { ...parsedNodeFixtures.capability, id: "capability.update" };
    const event = { ...parsedNodeFixtures.event, id: "event.inputs", fields: [{ name: "typed", valueType: string, required: true }, { name: "missing", valueType: string, required: true }] };
    const update = { ...parsedNodeFixtures.mutation, id: "mutation.update", operation: "update" as const, keyInput: "unknown", inputs: [{ name: "number", valueType: integer, required: true }] };
    const query = { ...parsedNodeFixtures.query, id: "query.protected", cardinality: "many" as const, selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }] };
    const statement = { ...parsedNodeFixtures.mutation, id: "mutation.unknown-entity", operation: "statements" as const, transactional: true, statements: [{ kind: "create" as const, entityId: "entity.missing", fields: [] }] };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, outside, capability, event, update, query, statement]),
      edges: [
        { kind: "contains", from: entity.id, to: field.id }, { kind: "writes", from: update.id, to: entity.id },
        { kind: "assigns", from: update.id, to: outside.id, value: { kind: "input", name: "missing" } },
        { kind: "assigns", from: update.id, to: field.id, value: { kind: "input", name: "number" } },
        { kind: "emits", from: update.id, to: event.id, payload: { typed: { kind: "input", name: "number" }, missing: { kind: "input", name: "missing" }, unknown: { kind: "input", name: "number" } } },
        { kind: "emits", from: update.id, to: entity.id, payload: {} },
        { kind: "requires", from: update.id, to: capability.id },
        { kind: "reads", from: query.id, to: entity.id }, { kind: "requires", from: query.id, to: capability.id },
        { kind: "queries", from: statement.id, to: query.id },
      ],
    }))).toMatchSnapshot();
  });

  it("maps invariant ordering/purity, cache-call safety, and unknown authentication identity", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.safety" };
    const field = { ...parsedNodeFixtures.field, id: "field.safety", name: "name", valueType: string };
    const ordered = { ...parsedNodeFixtures.invariant, id: "invariant.ordered", entityId: entity.id, condition: { kind: "binary" as const, operator: ">" as const, left: { kind: "path" as const, root: "name", segments: [], target: { kind: "builtin" as const, name: "name" } }, right: { kind: "literal" as const, value: "a" } } };
    const unsafe = { ...parsedNodeFixtures.invariant, id: "invariant.unsafe", entityId: entity.id, condition: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "now" }, arguments: [] } };
    const extern = { ...parsedNodeFixtures.externFunction, id: "extern.cache-unsafe", purity: "readonly" as const, determinism: "nondeterministic" as const };
    const query = { ...parsedNodeFixtures.query, id: "query.cache-unsafe", cardinality: "many" as const, selections: [{ name: "value", expression: { kind: "call" as const, callee: { kind: "externFunction" as const, id: extern.id, name: extern.name }, arguments: [{ kind: "literal" as const, value: "x" }] } }] };
    const cache = { ...parsedNodeFixtures.queryCache, id: "cache.unsafe" };
    const authentication = {
      schemaVersion: 1 as const, id: "authentication.unknown", name: "Unknown", identityId: "identity.missing",
      providers: [{ kind: "password" as const, id: "provider.password", name: "Password", identifierClaim: "email", identifierInput: "email" as const, requireVerifiedIdentifier: false, passwordReset: false, minimumLength: 8, maximumLength: 64 }],
      operations: [{ id: "operation.signin", name: "Sign in", kind: "password-sign-in" as const, providerId: "provider.password", providerName: "Password", authorization: { kind: "public" as const }, parameters: [], result: "session" as const }],
      session: { id: "session.auth", name: "Session", transport: "cookie" as const, cookieName: "session", sameSite: "lax" as const, secure: true as const, httpOnly: true as const, idleTimeoutSeconds: 10, absoluteTimeoutSeconds: 20, rotateOn: ["login" as const] },
    };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([entity, field, ordered, unsafe, extern, query, cache]), authentication,
      edges: [
        { kind: "contains", from: entity.id, to: field.id }, { kind: "constrains", from: ordered.id, to: entity.id }, { kind: "constrains", from: unsafe.id, to: entity.id },
        { kind: "reads", from: query.id, to: entity.id }, { kind: "cachesQuery", from: cache.id, to: query.id },
      ],
    }))).toMatchSnapshot();
  });

  it("maps derived-state scope/type/field and interface symbol/binding failures", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const owner = { ...parsedNodeFixtures.component, id: "component.state-owner", props: [{ name: "prop", valueType: integer }], renderTree: [
      { kind: "text" as const, value: { kind: "path" as const, root: "missing", segments: [], target: { kind: "builtin" as const, name: "missing" } } },
      { kind: "text" as const, value: { kind: "path" as const, root: "prop", segments: ["missing"], target: { kind: "prop" as const, name: "prop", componentId: "component.state-owner" } } },
      { kind: "componentInstance" as const, id: "instance.binding", componentId: "component.child", bindings: [{ prop: "value", value: { kind: "literal" as const, value: 1 } }], slots: [], children: [], variants: [] },
    ] };
    const other = { ...parsedNodeFixtures.component, id: "component.other", componentType: "button" as const, label: "Other" };
    const child = { ...parsedNodeFixtures.component, id: "component.child", componentType: "button" as const, label: "Child", props: [{ name: "value", valueType: string }] };
    const local = { ...parsedNodeFixtures.localState, id: "state.local", fields: [{ name: "same", valueType: string }, { name: "same", valueType: string }] };
    const unknown = { ...parsedNodeFixtures.derivedState, id: "derived.unknown", name: "Unknown", valueType: string };
    const invalidType = { ...parsedNodeFixtures.derivedState, id: "derived.type", name: "Type", valueType: string };
    const invalidResult = { ...parsedNodeFixtures.derivedState, id: "derived.result", name: "Result", expression: { kind: "literal" as const, value: "wrong" }, valueType: integer };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([owner, other, child, local, unknown, invalidType, invalidResult]),
      edges: [
        { kind: "ownedBy", from: local.id, to: owner.id },
        { kind: "derivesFrom", from: unknown.id, to: local.id, field: "missing" },
        { kind: "derivesFrom", from: invalidType.id, to: local.id, field: "same" },
        { kind: "derivesFrom", from: invalidResult.id, to: local.id, field: "*" },
        { kind: "exposesTo", from: unknown.id, to: other.id }, { kind: "exposesTo", from: invalidType.id, to: owner.id }, { kind: "exposesTo", from: invalidResult.id, to: owner.id },
      ],
    }))).toMatchSnapshot();
  });

  it("maps the remaining resource authorization query, field, assignment, and transfer contracts", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const resource = { ...parsedNodeFixtures.entity, id: "entity.resource", name: "Resource" };
    const related = { ...parsedNodeFixtures.entity, id: "entity.related", name: "Related" };
    const owner = { ...parsedNodeFixtures.field, id: "field.owner", name: "owner", valueType: integer };
    const title = { ...parsedNodeFixtures.field, id: "field.title", name: "title", valueType: string };
    const relatedField = { ...parsedNodeFixtures.field, id: "field.related", name: "related", valueType: string };
    const principalMembers = { ...parsedNodeFixtures.field, id: "field.principal-members", name: "principalMembers", valueType: { kind: "list" as const, item: string } };
    const resourceMembers = { ...parsedNodeFixtures.field, id: "field.resource-members", name: "resourceMembers", valueType: { kind: "list" as const, item: { kind: "reference" as const, entityId: related.id } } };
    const resourceMemberIds = { ...parsedNodeFixtures.field, id: "field.resource-member-ids", name: "resourceMemberIds", valueType: { kind: "list" as const, item: string } };
    const identity = { ...parsedNodeFixtures.identity, id: "identity.principal", claims: [] };
    const query = { ...parsedNodeFixtures.query, id: "query.authorized", parameters: [{ name: "id", valueType: string }], cardinality: "many" as const, selections: [{ name: "title", expression: { kind: "literal" as const, value: "x" } }] };
    const mismatchQuery = { ...query, id: "query.mismatch", name: "Mismatch" };
    const update = { ...parsedNodeFixtures.mutation, id: "mutation.authorized", operation: "update" as const, keyInput: "id", inputs: [{ name: "id", valueType: string, required: true }, { name: "transfer", valueType: integer, required: true }, { name: "title", valueType: string, required: true }] };
    const protectedMutation = { ...update, id: "mutation.protected", name: "Protected" };
    const serverMutation = { ...update, id: "mutation.server", name: "Server" };
    const createMutation = { ...parsedNodeFixtures.mutation, id: "mutation.create-server", operation: "statements" as const, transactional: true, statements: [{ kind: "create" as const, entityId: resource.id, fields: [{ name: "owner", value: { kind: "literal" as const, value: 1 } }, { name: "title", value: { kind: "literal" as const, value: "x" } }] }] };
    const statementTransfer = {
      ...parsedNodeFixtures.mutation, id: "mutation.statement-transfer", name: "StatementTransfer", operation: "statements" as const, transactional: true,
      inputs: [{ name: "transfer", valueType: integer, required: true }],
      statements: [{
        kind: "update" as const, entityId: resource.id, key: { kind: "literal" as const, value: "id" },
        fields: [{ name: owner.name, value: { kind: "path" as const, root: "transfer", segments: [], target: { kind: "parameter" as const, name: "transfer", ownerId: "mutation.statement-transfer" } } }],
      }],
    };
    const letCreate = {
      ...parsedNodeFixtures.mutation, id: "mutation.let-create", name: "LetCreate", operation: "statements" as const, transactional: true,
      statements: [{ kind: "let" as const, name: "created", value: { kind: "create" as const, entityId: resource.id, fields: [{ name: title.name, value: { kind: "literal" as const, value: "title" } }] } }],
    };
    const clientCreate = {
      ...parsedNodeFixtures.mutation, id: "mutation.client-create", name: "ClientCreate", operation: "statements" as const, transactional: true,
      statements: [{ kind: "create" as const, entityId: resource.id, fields: [{ name: owner.name, value: { kind: "literal" as const, value: 1 } }, { name: title.name, value: { kind: "literal" as const, value: "title" } }] }],
    };
    const statementProtected = {
      ...statementTransfer, id: "mutation.statement-protected", name: "StatementProtected",
      statements: [{
        kind: "update" as const, entityId: resource.id, key: { kind: "literal" as const, value: "id" },
        fields: [{ name: owner.name, value: { kind: "path" as const, root: "transfer", segments: [], target: { kind: "parameter" as const, name: "transfer", ownerId: "mutation.statement-protected" } } }],
      }],
    };
    const relationship = {
      id: "relationship.owner", name: "owner", resourceEntityId: resource.id,
      subject: { kind: "principal" as const, identityId: identity.id }, fieldId: owner.id, fieldName: owner.name,
      cardinality: "one" as const, mutability: "transferable" as const, onCreate: "principal" as const,
    };
    const principalManyRelationship = {
      ...relationship, id: "relationship.principal-members", name: "principalMembers",
      fieldId: principalMembers.id, fieldName: principalMembers.name, cardinality: "many" as const, mutability: "mutable" as const, onCreate: "input" as const,
    };
    const derivedRelationship = {
      ...relationship, id: "relationship.derived-title", name: "derivedTitle",
      fieldId: title.id, fieldName: title.name, mutability: "immutable" as const, onCreate: "derived" as const,
    };
    const resourceManyRelationship = {
      ...relationship, id: "relationship.resource-members", name: "resourceMembers",
      subject: { kind: "resource" as const, entityId: related.id }, fieldId: resourceMembers.id, fieldName: resourceMembers.name,
      cardinality: "many" as const, mutability: "mutable" as const, onCreate: "input" as const,
    };
    const resourceManyStringRelationship = {
      ...resourceManyRelationship, id: "relationship.resource-member-ids", name: "resourceMemberIds",
      fieldId: resourceMemberIds.id, fieldName: resourceMemberIds.name,
    };
    const permission = (id: string, entityId: string, allows: any[] = [{ kind: "everyone" }]) => ({ id, name: id, resourceEntityId: entityId, allows, restrictions: [], denies: [], fields: { read: [] as string[], write: [] as string[] } });
    const resourcePermission = permission("permission.resource", resource.id);
    const relatedPermission = permission("permission.related", related.id);
    const includedPermission = permission("permission.included", resource.id, [{ kind: "permission", permissionId: relatedPermission.id }]);
    const existing = (entityId: string, keyInput = "id") => ({ kind: "existing" as const, entityId, keyInput });
    const operation = (id: string, operationId: string, operationKind: "query" | "mutation", permissionId: string, entityId: string, extras: Record<string, unknown> = {}) => ({
      id, name: id, operationId, operationKind, permissionId, resource: existing(entityId), serverAssignments: [], relationshipChanges: [], ...extras,
    });
    const authorizationManifest = {
      schemaVersion: 1 as const, defaultEffect: "deny" as const, relationships: [relationship, principalManyRelationship, derivedRelationship, resourceManyRelationship, resourceManyStringRelationship],
      permissions: [resourcePermission, relatedPermission, includedPermission],
      operations: [
        operation("authorization.query", query.id, "query", resourcePermission.id, resource.id, { resource: existing(resource.id, "missing") }),
        operation("authorization.mismatch", mismatchQuery.id, "query", relatedPermission.id, related.id),
        operation("authorization.update", update.id, "mutation", resourcePermission.id, resource.id, { relationshipChanges: [{ kind: "transfer", relationshipId: relationship.id, input: "transfer" }] }),
        operation("authorization.server", serverMutation.id, "mutation", resourcePermission.id, resource.id, { serverAssignments: [{ relationshipId: relationship.id, source: "principal" }] }),
        operation("authorization.create", createMutation.id, "mutation", resourcePermission.id, resource.id, { serverAssignments: [{ relationshipId: relationship.id, source: "principal" }] }),
        operation("authorization.statement-transfer", statementTransfer.id, "mutation", resourcePermission.id, resource.id, { relationshipChanges: [{ kind: "transfer", relationshipId: relationship.id, input: "transfer" }] }),
        operation("authorization.let-create", letCreate.id, "mutation", resourcePermission.id, resource.id),
        operation("authorization.client-create", clientCreate.id, "mutation", resourcePermission.id, resource.id),
        operation("authorization.statement-protected", statementProtected.id, "mutation", resourcePermission.id, resource.id),
      ], visibilityPredicates: [],
    };
    expect(collectDiagnostics(applicationIrSchema.parse({
      ...minimalIr([resource, related, owner, title, relatedField, principalMembers, resourceMembers, resourceMemberIds, identity, query, mismatchQuery, update, protectedMutation, serverMutation, createMutation, statementTransfer, letCreate, clientCreate, statementProtected]),
      authorization: authorizationManifest,
      edges: [
        { kind: "contains", from: resource.id, to: owner.id }, { kind: "contains", from: resource.id, to: title.id },
        { kind: "contains", from: resource.id, to: principalMembers.id }, { kind: "contains", from: resource.id, to: resourceMembers.id }, { kind: "contains", from: resource.id, to: resourceMemberIds.id },
        { kind: "contains", from: related.id, to: relatedField.id },
        { kind: "reads", from: query.id, to: resource.id }, { kind: "selects", from: query.id, to: title.id }, { kind: "selects", from: query.id, to: relatedField.id },
        { kind: "reads", from: mismatchQuery.id, to: resource.id },
        { kind: "writes", from: update.id, to: resource.id }, { kind: "assigns", from: update.id, to: title.id, value: { kind: "input", name: "title" } },
        { kind: "writes", from: protectedMutation.id, to: resource.id }, { kind: "assigns", from: protectedMutation.id, to: owner.id, value: { kind: "input", name: "transfer" } },
        { kind: "writes", from: serverMutation.id, to: resource.id },
      ],
    }))).toMatchSnapshot();
  });

  it("executes every declared valid endpoint pair through the full analyzer", () => {
    const byKind = parsedNodeFixtures as Record<NodeKind, ApplicationIr["nodes"][number]>;
    const specialized = (kind: Edge["kind"], from: string, to: string): unknown => {
      const base = { kind, from, to };
      switch (kind) {
        case "assigns": return { ...base, value: { kind: "input", name: "fixture" } };
        case "emits": return { ...base, payload: {} };
        case "schedules": return { ...base, order: 0 };
        case "places": return { ...base, region: "fixture" };
        case "routes": return { ...base, name: `route-${to.replaceAll(".", "-")}`, path: `/${to.replaceAll(".", "-")}`, order: 0 };
        case "derivesFrom": return { ...base, field: "fixture" };
        case "calls": return { ...base, operation: "fixture", arguments: [] };
        case "bindsIntegration": return { ...base, configurationKey: "FIXTURE_KEY" };
        default: return base;
      }
    };
    const edges: Edge[] = [];
    for (const [kind, pairs] of Object.entries(applicationIrEdgeRules) as Array<[Edge["kind"], readonly (readonly [NodeKind, NodeKind])[]]>) {
      for (const [fromKind, toKind] of pairs) edges.push(edgeSchema.parse(specialized(kind, byKind[fromKind].id, byKind[toKind].id)));
    }
    expect(() => collectDiagnostics(applicationIrSchema.parse({ ...catalogStressIr, edges }))).not.toThrow();
    expect(edges.length).toBeGreaterThan(100);
  });

  it("executes the valid query type algebra across aliases, relations, objects, lists, and named types", () => {
    const primitive = (name: "string" | "integer" | "decimal" | "boolean") => ({ kind: "primitive" as const, name });
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const parameterPath = (name: string, segments: string[] = []) => ({
      kind: "path" as const, root: name, segments,
      target: { kind: "parameter" as const, name, ownerId: "query.algebra" },
    });
    const aliasPath = (root: string, entityId: string, segments: string[]) => ({
      kind: "path" as const, root, segments,
      target: { kind: "queryAlias" as const, name: root, queryId: "query.algebra", entityId },
    });
    const binary = (operator: any, left: any, right: any) => ({ kind: "binary" as const, operator, left, right });
    const entity = { ...parsedNodeFixtures.entity, id: "entity.algebra", name: "Algebra" };
    const related = { ...parsedNodeFixtures.entity, id: "entity.related", name: "Related" };
    const fields = [
      { ...parsedNodeFixtures.field, id: "field.algebra.title", name: "title", valueType: primitive("string") },
      { ...parsedNodeFixtures.field, id: "field.algebra.amount", name: "amount", valueType: primitive("decimal") },
      { ...parsedNodeFixtures.field, id: "field.related.name", name: "name", valueType: primitive("string") },
    ];
    const relation = {
      ...parsedNodeFixtures.relation, id: "relation.algebra-related", name: "AlgebraRelated",
      relationType: "manyToOne" as const, property: "related", inverse: "algebras", required: false,
    };
    const requiredRelation = {
      ...relation, id: "relation.algebra-required", name: "AlgebraRequired",
      property: "requiredRelated", inverse: "requiredAlgebras", required: true,
    };
    const alias = { ...parsedNodeFixtures.type, id: "type.alias-string", name: "AliasString", value: primitive("string") };
    const callable = {
      ...parsedNodeFixtures.function, id: "function.identity", name: "Identity",
      parameters: [{ name: "value", valueType: { kind: "named" as const, typeId: alias.id } }],
      resultType: { kind: "named" as const, typeId: alias.id }, body: literal("ok"),
    };
    const objectType = {
      kind: "object" as const,
      fields: [
        { name: "label", valueType: primitive("string") },
        { name: "nested", valueType: { kind: "optional" as const, value: { kind: "object" as const, fields: [{ name: "count", valueType: primitive("integer") }] } } },
      ],
    };
    const query = {
      ...parsedNodeFixtures.query, id: "query.algebra", name: "AlgebraQuery", sourceAlias: "row",
      cardinality: "page" as const,
      traversals: [{ path: aliasPath("row", entity.id, ["related"]), alias: "related", optional: false }],
      parameters: [
        { name: "flag", valueType: primitive("boolean"), defaultValue: false },
        { name: "integer", valueType: primitive("integer"), defaultValue: 1 },
        { name: "decimal", valueType: primitive("decimal"), defaultValue: 1.5 },
        { name: "text", valueType: { kind: "named" as const, typeId: alias.id }, defaultValue: "text" },
        { name: "maybe", valueType: { kind: "optional" as const, value: primitive("string") }, defaultValue: null },
        { name: "maybeNonNull", valueType: { kind: "optional" as const, value: primitive("string") }, defaultValue: "value" },
        { name: "object", valueType: objectType },
        { name: "maybeObject", valueType: { kind: "optional" as const, value: objectType } },
        { name: "numbers", valueType: { kind: "list" as const, item: primitive("integer") } },
        { name: "objects", valueType: { kind: "list" as const, item: objectType } },
        { name: "references", valueType: { kind: "list" as const, item: { kind: "reference" as const, entityId: related.id } } },
        { name: "optionalObjects", valueType: { kind: "list" as const, item: { kind: "optional" as const, value: objectType } } },
        { name: "optionalEntities", valueType: { kind: "list" as const, item: { kind: "optional" as const, value: { kind: "reference" as const, entityId: entity.id } } } },
        { name: "optionalRelated", valueType: { kind: "list" as const, item: { kind: "optional" as const, value: { kind: "reference" as const, entityId: related.id } } } },
      ],
      predicate: binary("and", parameterPath("flag"), binary("==", parameterPath("maybe"), literal(null))),
      groupBy: [aliasPath("row", entity.id, ["title"])],
      orderBy: [{ expression: aliasPath("row", entity.id, ["amount"]), direction: "ascending" as const }],
      pagination: { limit: parameterPath("integer"), offset: literal(0) },
      selections: [
        { name: "id", expression: aliasPath("row", entity.id, ["id"]) },
        { name: "related", expression: aliasPath("row", entity.id, ["related", "name"]) },
        { name: "requiredRelation", expression: aliasPath("row", entity.id, ["requiredRelated"]) },
        { name: "inverseRelationProjection", expression: aliasPath("related", related.id, ["algebras", "title"]) },
        { name: "object", expression: parameterPath("object", ["nested", "count"]) },
        { name: "optionalObject", expression: parameterPath("maybeObject", ["label"]) },
        { name: "listCount", expression: parameterPath("numbers", ["count"]) },
        { name: "listProjection", expression: parameterPath("objects", ["label"]) },
        { name: "referenceProjection", expression: parameterPath("references", ["name"]) },
        { name: "optionalObjectProjection", expression: parameterPath("optionalObjects", ["label"]) },
        { name: "optionalReferenceField", expression: parameterPath("optionalEntities", ["title"]) },
        { name: "optionalReferenceRelation", expression: parameterPath("optionalEntities", ["related"]) },
        { name: "requiredReferenceRelation", expression: parameterPath("optionalEntities", ["requiredRelated"]) },
        { name: "optionalInverseRelation", expression: parameterPath("optionalRelated", ["algebras"]) },
        { name: "not", expression: { kind: "unary" as const, operator: "not" as const, operand: parameterPath("flag") } },
        { name: "negate", expression: { kind: "unary" as const, operator: "-" as const, operand: parameterPath("integer") } },
        { name: "sum", expression: { kind: "aggregate" as const, function: "sum" as const, operand: parameterPath("numbers") } },
        { name: "count", expression: { kind: "aggregate" as const, function: "count" as const, operand: parameterPath("references") } },
        { name: "call", expression: { kind: "call" as const, callee: { kind: "function" as const, id: callable.id, name: callable.name }, arguments: [parameterPath("text")] } },
        { name: "now", expression: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "now" as const }, arguments: [] } },
        { name: "conditional", expression: { kind: "conditional" as const, condition: parameterPath("flag"), whenTrue: parameterPath("text"), whenFalse: literal("fallback") } },
        { name: "objectExpression", expression: { kind: "object" as const, fields: [{ name: "value", value: parameterPath("integer") }] } },
        { name: "listExpression", expression: { kind: "list" as const, items: [literal(1), literal(2)] } },
        { name: "logical", expression: binary("or", parameterPath("flag"), literal(false)) },
        { name: "scalarArithmetic", expression: binary("+", parameterPath("integer"), parameterPath("decimal")) },
        { name: "vectorArithmetic", expression: binary("*", parameterPath("numbers"), parameterPath("integer")) },
        { name: "contains", expression: binary("contains", parameterPath("text"), literal("x")) },
        { name: "comparison", expression: binary(">=", parameterPath("integer"), literal(1)) },
      ],
    };
    const optionalListPath = (segments: string[]) => ({
      kind: "path" as const, root: "items", segments,
      target: { kind: "parameter" as const, name: "items", ownerId: "query.optional-list" },
    });
    const optionalList = { kind: "optional" as const, value: { kind: "list" as const, item: objectType } };
    const optionalListQuery = {
      ...parsedNodeFixtures.query, id: "query.optional-list", name: "OptionalList", cardinality: "one" as const,
      parameters: [{ name: "items", valueType: optionalList }],
      resultType: { kind: "object" as const, fields: [
        { name: "labels", valueType: { kind: "optional" as const, value: { kind: "list" as const, item: primitive("string") } } },
        { name: "count", valueType: { kind: "optional" as const, value: primitive("integer") } },
      ] },
      selections: [
        { name: "labels", expression: optionalListPath(["label"]) },
        { name: "count", expression: optionalListPath(["count"]) },
      ],
    };
    const fixture = applicationIrSchema.parse({
      ...minimalIr([entity, related, ...fields, relation, requiredRelation, alias, callable, query, optionalListQuery]),
      edges: [
        { kind: "contains", from: entity.id, to: fields[0]!.id },
        { kind: "contains", from: entity.id, to: fields[1]!.id },
        { kind: "contains", from: related.id, to: fields[2]!.id },
        { kind: "relatesFrom", from: relation.id, to: entity.id },
        { kind: "relatesTo", from: relation.id, to: related.id },
        { kind: "relatesFrom", from: requiredRelation.id, to: entity.id },
        { kind: "relatesTo", from: requiredRelation.id, to: related.id },
        { kind: "reads", from: query.id, to: entity.id },
        { kind: "traverses", from: query.id, to: relation.id },
        { kind: "reads", from: optionalListQuery.id, to: entity.id },
      ],
    });
    const diagnostics = collectDiagnostics(fixture);
    expect(diagnostics.filter(({ code }) => code.startsWith("INVALID_QUERY") || code.startsWith("UNKNOWN_QUERY") || code.includes("TYPE_MISMATCH"))).toEqual([]);
  });

  it("executes valid interface scopes, result cardinalities, session paths, and recursive render expressions", () => {
    const primitive = (name: "string" | "integer" | "decimal" | "boolean") => ({ kind: "primitive" as const, name });
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const path = (root: string, segments: string[] = []) => ({
      kind: "path" as const, root, segments,
      target: { kind: "builtin" as const, name: root },
    });
    const text = (value: any) => ({ kind: "text" as const, value });
    const entity = { ...parsedNodeFixtures.entity, id: "entity.interface", name: "InterfaceEntity" };
    const relatedEntity = { ...parsedNodeFixtures.entity, id: "entity.interface-related", name: "InterfaceRelated" };
    const nameField = { ...parsedNodeFixtures.field, id: "field.interface.name", name: "name", valueType: primitive("string") };
    const relatedNameField = { ...parsedNodeFixtures.field, id: "field.interface-related.name", name: "name", valueType: primitive("string") };
    const interfaceRelation = {
      ...parsedNodeFixtures.relation, id: "relation.interface-related", name: "InterfaceRelated",
      relationType: "manyToOne" as const, property: "related", inverse: "owners", required: false,
    };
    const identity = {
      ...parsedNodeFixtures.identity, id: "identity.interface", name: "Person",
      claims: [{ name: "email", valueType: primitive("string"), many: false }, { name: "teams", valueType: primitive("string"), many: true }],
    };
    const session = { ...parsedNodeFixtures.sessionState, id: "session.interface", name: "Session" };
    const callable = {
      ...parsedNodeFixtures.function, id: "function.interface", name: "InterfaceFunction",
      parameters: [{ name: "value", valueType: primitive("string") }], resultType: primitive("string"), body: literal("ok"),
    };
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.interface", name: "Save",
      inputs: [
        { name: "name", valueType: primitive("string"), required: true },
        { name: "optionalName", valueType: { kind: "optional" as const, value: primitive("string") }, required: false },
        { name: "optionalExact", valueType: { kind: "optional" as const, value: primitive("string") }, required: false },
        { name: "quantity", valueType: primitive("integer"), required: false },
        { name: "enabled", valueType: primitive("boolean"), required: false },
        { name: "day", valueType: { kind: "primitive" as const, name: "date" as const }, required: false },
        { name: "instant", valueType: { kind: "primitive" as const, name: "timestamp" as const }, required: false },
        { name: "price", valueType: primitive("decimal"), required: false },
      ],
    };
    const action = { ...parsedNodeFixtures.action, id: "action.interface", name: "Save" };
    const objectType = { kind: "object" as const, fields: [{ name: "label", valueType: primitive("string") }] };
    const component = {
      ...parsedNodeFixtures.component, id: "component.interface", name: "InterfaceComponent",
      props: [
        { name: "text", valueType: primitive("string") },
        { name: "integer", valueType: primitive("integer") },
        { name: "decimal", valueType: primitive("decimal") },
        { name: "flag", valueType: primitive("boolean") },
        { name: "maybeText", valueType: { kind: "optional" as const, value: primitive("string") } },
        { name: "renderableUnion", valueType: { kind: "union" as const, members: [primitive("string"), primitive("integer")] } },
        { name: "object", valueType: objectType },
        { name: "maybeObject", valueType: { kind: "optional" as const, value: objectType } },
        { name: "numbers", valueType: { kind: "list" as const, item: primitive("integer") } },
        { name: "strings", valueType: { kind: "list" as const, item: primitive("string") } },
        { name: "timestamp", valueType: { kind: "primitive" as const, name: "timestamp" as const } },
        { name: "records", valueType: { kind: "list" as const, item: objectType } },
        { name: "entity", valueType: { kind: "reference" as const, entityId: entity.id } },
      ],
      renderTree: [
        text(path("text")), text(path("object", ["label"])), text(path("maybeObject", ["label"])),
        text(path("renderableUnion")),
        text(path("numbers", ["count"])), text(path("entity", ["name"])), text(path("entity", ["related", "name"])),
        text(path("state", ["draft"])), text(path("state", ["computed"])),
        text(path("session", ["principal", "email"])), text(path("session", ["person", "teams", "count"])),
        text({ kind: "unary", operator: "-", operand: path("integer") }),
        text({ kind: "aggregate", function: "sum", operand: path("numbers") }),
        text({ kind: "aggregate", function: "count", operand: { kind: "call", callee: { kind: "builtinFunction", name: "unsupported" }, arguments: [] } }),
        text({ kind: "call", callee: { kind: "function", id: callable.id, name: callable.name }, arguments: [path("text")] }),
        text({ kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [] }),
        text({ kind: "conditional", condition: path("flag"), whenTrue: path("text"), whenFalse: literal("fallback") }),
        text({ kind: "object", fields: [{ name: "label", value: path("text") }] }),
        text({ kind: "list", items: [path("text"), literal("two")] }),
        text({ kind: "binary", operator: "+", left: path("integer"), right: path("decimal") }),
        text({ kind: "binary", operator: "contains", left: path("text"), right: literal("x") }),
        text({ kind: "binary", operator: "contains", left: path("strings"), right: path("text") }),
        { ...text(path("integer")), format: { kind: "money" as const, currency: "USD" } },
        { ...text(path("timestamp")), format: { kind: "datetime" as const } },
        text({
          kind: "call", callee: { kind: "builtinFunction", name: "actionState.Save.pending" },
          arguments: [{ kind: "object", fields: [{ name: "name", value: path("text") }, { name: "optionalName", value: path("text") }, { name: "optionalExact", value: path("maybeText") }] }],
        }),
        text({
          kind: "call", callee: { kind: "builtinFunction", name: "actionState.Save.pendingCount" },
          arguments: [{ kind: "object", fields: [{ name: "name", value: path("text") }, { name: "optionalName", value: path("text") }, { name: "optionalExact", value: path("maybeText") }] }],
        }),
        text({
          kind: "call", callee: { kind: "builtinFunction", name: "actionState.Save.error" },
          arguments: [{ kind: "object", fields: [{ name: "name", value: path("text") }, { name: "optionalName", value: path("text") }, { name: "optionalExact", value: path("maybeText") }] }],
        }),
        {
          kind: "form", id: "form.interface-valid", title: "Valid", actionId: action.id, submitLabel: "Save",
          fields: [
            { name: "name", label: "Name", input: "text", required: true, options: [] },
            { name: "quantity", label: "Quantity", input: "integer", required: false, options: [] },
            { name: "enabled", label: "Enabled", input: "boolean", required: false, options: [] },
            { name: "day", label: "Day", input: "date", required: false, options: [] },
            { name: "instant", label: "Instant", input: "datetime", required: false, options: [] },
            { name: "price", label: "Price", input: "text", required: false, options: [] },
          ],
        },
        { kind: "repeat", item: "record", collection: path("records"), children: [text(path("record", ["label"]))], loading: [], empty: [], error: [] },
      ],
    };
    const local = { ...parsedNodeFixtures.localState, id: "state.interface", name: "Local", fields: [{ name: "draft", valueType: primitive("string") }] };
    const derived = { ...parsedNodeFixtures.derivedState, id: "derived.interface", name: "Computed", valueType: primitive("integer"), expression: literal(1) };
    const resultItem = { kind: "object" as const, fields: [{ name: "name", valueType: primitive("string") }] };
    const cardinalities = ["one", "optionalOne", "many", "page"] as const;
    const queries: Array<Extract<ApplicationIr["nodes"][number], { kind: "query" }>> = cardinalities.map((cardinality) => ({
      ...parsedNodeFixtures.query, id: `query.interface-${cardinality.toLowerCase()}`, name: `Query${cardinality}`,
      cardinality, resultType: resultItem, selections: [{ name: "name", expression: literal("value") }],
      pagination: cardinality === "page" ? { limit: literal(10) } : {},
    }));
    const inferredQuery = {
      ...parsedNodeFixtures.query, id: "query.interface-inferred", name: "QueryInferred", cardinality: "many" as const,
      traversals: [{
        path: { kind: "path" as const, root: "source", segments: ["related"], target: { kind: "queryAlias" as const, name: "source", queryId: "query.interface-inferred", entityId: entity.id } },
        alias: "related", optional: true,
      }],
      selections: [{ name: "name", expression: { kind: "path" as const, root: "related", segments: ["name"], target: { kind: "queryAlias" as const, name: "related", queryId: "query.interface-inferred", entityId: relatedEntity.id } } }],
    };
    queries.push(inferredQuery);
    const viewCardinalities = [...cardinalities, "inferred"] as const;
    const views = queries.map((query, index) => ({
      ...parsedNodeFixtures.view, id: `view.interface-${index}`, name: `View${index}`,
      renderTree: [text(path("data", viewCardinalities[index] === "page" ? ["items", "count"] : viewCardinalities[index] === "many" || viewCardinalities[index] === "inferred" ? ["count"] : ["name"]))],
    }));
    const fixture = applicationIrSchema.parse({
      ...minimalIr([entity, relatedEntity, nameField, relatedNameField, interfaceRelation, identity, session, callable, mutation, action, component, local, derived, ...queries, ...views]),
      edges: [
        { kind: "contains", from: entity.id, to: nameField.id },
        { kind: "contains", from: relatedEntity.id, to: relatedNameField.id },
        { kind: "relatesFrom", from: interfaceRelation.id, to: entity.id },
        { kind: "relatesTo", from: interfaceRelation.id, to: relatedEntity.id },
        { kind: "represents", from: session.id, to: identity.id },
        { kind: "ownedBy", from: local.id, to: component.id },
        { kind: "exposesTo", from: derived.id, to: component.id },
        { kind: "dispatches", from: component.id, to: action.id },
        { kind: "invokes", from: action.id, to: mutation.id },
        ...queries.map((query) => ({ kind: "reads" as const, from: query.id, to: entity.id })),
        { kind: "traverses", from: inferredQuery.id, to: interfaceRelation.id },
        ...views.map((view, index) => ({ kind: "binds" as const, from: view.id, to: queries[index]!.id })),
      ],
    });
    const diagnostics = collectDiagnostics(fixture);
    expect(diagnostics.filter(({ code }) => code.includes("INTERFACE") || code.includes("ACTION_STATE") || code === "UNKNOWN_CALLABLE_TARGET")).toEqual([]);
  });

  it("executes the valid function and mutation expression algebra without unknown symbols or paths", () => {
    const primitive = (name: "string" | "integer" | "decimal" | "boolean") => ({ kind: "primitive" as const, name });
    const literal = (value: string | number | boolean | null) => ({ kind: "literal" as const, value });
    const ownerId = "function.algebra";
    const path = (name: string, segments: string[] = []) => ({
      kind: "path" as const, root: name, segments,
      target: { kind: "parameter" as const, name, ownerId },
    });
    const entity = { ...parsedNodeFixtures.entity, id: "entity.function-algebra", name: "FunctionEntity" };
    const related = { ...parsedNodeFixtures.entity, id: "entity.function-related", name: "FunctionRelated" };
    const title = { ...parsedNodeFixtures.field, id: "field.function.title", name: "title", valueType: primitive("string") };
    const relatedName = { ...parsedNodeFixtures.field, id: "field.function.related-name", name: "name", valueType: primitive("string") };
    const relation = {
      ...parsedNodeFixtures.relation, id: "relation.function-related", name: "FunctionRelation",
      relationType: "manyToOne" as const, property: "related", inverse: "owners", required: false,
    };
    const requiredRelation = { ...relation, id: "relation.function-required", name: "FunctionRequired", property: "requiredRelated", inverse: "requiredOwners", required: true };
    const helper = {
      ...parsedNodeFixtures.function, id: "function.helper", name: "Helper",
      parameters: [{ name: "value", valueType: primitive("string") }], resultType: primitive("string"), body: literal("ok"),
    };
    const objectType = { kind: "object" as const, fields: [{ name: "label", valueType: primitive("string") }] };
    const fields = [
      { name: "nested", value: path("object", ["label"]), valueType: primitive("string") },
      { name: "optionalNested", value: path("maybeObject", ["label"]), valueType: { kind: "optional" as const, value: primitive("string") } },
      { name: "count", value: path("numbers", ["count"]), valueType: primitive("integer") },
      { name: "projection", value: path("objects", ["label"]), valueType: { kind: "list" as const, item: primitive("string") } },
      { name: "optionalProjection", value: path("optionalObjects", ["label"]), valueType: { kind: "optional" as const, value: { kind: "list" as const, item: primitive("string") } } },
      { name: "optionalCount", value: path("optionalNumbers", ["count"]), valueType: { kind: "optional" as const, value: primitive("integer") } },
      { name: "entityField", value: path("entity", ["title"]), valueType: primitive("string") },
      { name: "relationField", value: path("entity", ["related", "name"]), valueType: { kind: "optional" as const, value: primitive("string") } },
      { name: "requiredRelationField", value: path("entity", ["requiredRelated", "name"]), valueType: primitive("string") },
      { name: "call", value: { kind: "call" as const, callee: { kind: "function" as const, id: helper.id, name: helper.name }, arguments: [path("text")] }, valueType: primitive("string") },
      { name: "conditional", value: { kind: "conditional" as const, condition: path("flag"), whenTrue: path("text"), whenFalse: literal("fallback") }, valueType: primitive("string") },
      { name: "list", value: { kind: "list" as const, items: [literal(1), literal(2)] }, valueType: { kind: "list" as const, item: primitive("integer") } },
      { name: "sum", value: { kind: "aggregate" as const, function: "sum" as const, operand: path("numbers") }, valueType: primitive("integer") },
      { name: "not", value: { kind: "unary" as const, operator: "not" as const, operand: path("flag") }, valueType: primitive("boolean") },
      { name: "stringAdd", value: { kind: "binary" as const, operator: "+" as const, left: path("text"), right: literal("!") }, valueType: primitive("string") },
      { name: "numericAdd", value: { kind: "binary" as const, operator: "+" as const, left: path("integer"), right: path("decimal") }, valueType: primitive("decimal") },
      { name: "vectorAdd", value: { kind: "binary" as const, operator: "+" as const, left: path("numbers"), right: path("integer") }, valueType: { kind: "list" as const, item: primitive("integer") } },
      { name: "logical", value: { kind: "binary" as const, operator: "and" as const, left: path("flag"), right: literal(true) }, valueType: primitive("boolean") },
      { name: "contains", value: { kind: "binary" as const, operator: "contains" as const, left: path("text"), right: literal("x") }, valueType: primitive("boolean") },
    ];
    const fn = {
      ...parsedNodeFixtures.function, id: ownerId, name: "FunctionAlgebra",
      parameters: [
        { name: "text", valueType: primitive("string") }, { name: "integer", valueType: primitive("integer") },
        { name: "decimal", valueType: primitive("decimal") }, { name: "flag", valueType: primitive("boolean") },
        { name: "object", valueType: objectType }, { name: "maybeObject", valueType: { kind: "optional" as const, value: objectType } },
        { name: "numbers", valueType: { kind: "list" as const, item: primitive("integer") } },
        { name: "objects", valueType: { kind: "list" as const, item: objectType } },
        { name: "optionalNumbers", valueType: { kind: "optional" as const, value: { kind: "list" as const, item: primitive("integer") } } },
        { name: "optionalObjects", valueType: { kind: "optional" as const, value: { kind: "list" as const, item: objectType } } },
        { name: "entity", valueType: { kind: "reference" as const, entityId: entity.id } },
      ],
      body: { kind: "object" as const, fields: fields.map(({ name, value }) => ({ name, value })) },
      resultType: { kind: "object" as const, fields: fields.map(({ name, valueType }) => ({ name, valueType })) },
    };
    const fixture = applicationIrSchema.parse({
      ...minimalIr([entity, related, title, relatedName, relation, requiredRelation, helper, fn]),
      edges: [
        { kind: "contains", from: entity.id, to: title.id }, { kind: "contains", from: related.id, to: relatedName.id },
        { kind: "relatesFrom", from: relation.id, to: entity.id }, { kind: "relatesTo", from: relation.id, to: related.id },
        { kind: "relatesFrom", from: requiredRelation.id, to: entity.id }, { kind: "relatesTo", from: requiredRelation.id, to: related.id },
      ],
    });
    const diagnostics = collectDiagnostics(fixture);
    expect(diagnostics.filter(({ code }) => code.startsWith("UNKNOWN_MUTATION") || code === "FUNCTION_RETURN_TYPE_MISMATCH" || code === "CALL_ARGUMENT_TYPE_MISMATCH")).toEqual([]);
  });

  it("renders every declared type form in exact function mismatch diagnostics", () => {
    const primitive = { kind: "primitive" as const, name: "integer" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.describe-type", name: "DescribeType" };
    const alias = { ...parsedNodeFixtures.type, id: "type.describe-type", name: "DescribeType", value: primitive };
    const resultTypes = [
      { kind: "literal" as const, value: 1 },
      { kind: "named" as const, typeId: alias.id },
      { kind: "optional" as const, value: primitive },
      { kind: "list" as const, item: primitive },
      { kind: "reference" as const, entityId: entity.id },
      { kind: "object" as const, fields: [{ name: "value", valueType: primitive }] },
      { kind: "union" as const, members: [primitive, { kind: "literal" as const, value: null }] },
    ];
    const functions = resultTypes.map((resultType, index) => ({
      ...parsedNodeFixtures.function, id: `function.describe-type-${index}`, name: `DescribeType${index}`,
      parameters: [], body: { kind: "literal" as const, value: "actual" }, resultType,
    }));
    const diagnostics = collectDiagnostics(applicationIrSchema.parse(minimalIr([entity, alias, ...functions])))
      .filter(({ code }) => code === "FUNCTION_RETURN_TYPE_MISMATCH");
    expect(diagnostics.map(({ message }) => message)).toEqual([
      "Function function.describe-type-0 returns string but declares 1",
      "Function function.describe-type-1 returns string but declares type.describe-type",
      "Function function.describe-type-2 returns string but declares optional<integer>",
      "Function function.describe-type-3 returns string but declares list<integer>",
      "Function function.describe-type-4 returns string but declares reference<entity.describe-type>",
      "Function function.describe-type-5 returns string but declares object",
      "Function function.describe-type-6 returns string but declares union<integer, null>",
    ]);
  });

  it("normalizes every recursive alias form when checking function return contracts", () => {
    const primitive = { kind: "primitive" as const, name: "string" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.alias-target", name: "AliasTarget" };
    const values = [
      { kind: "literal" as const, value: "fixed" },
      { kind: "optional" as const, value: primitive },
      { kind: "list" as const, item: primitive },
      { kind: "reference" as const, entityId: entity.id },
      { kind: "object" as const, fields: [{ name: "value", valueType: primitive }] },
      { kind: "union" as const, members: [primitive, { kind: "literal" as const, value: null }] },
    ];
    const aliases = values.map((value, index) => ({
      ...parsedNodeFixtures.type, id: `type.alias-form-${index}`, name: `AliasForm${index}`, value,
    }));
    const functions = aliases.map((alias, index) => ({
      ...parsedNodeFixtures.function, id: `function.alias-form-${index}`, name: `AliasForm${index}`,
      parameters: [{ name: "value", valueType: { kind: "named" as const, typeId: alias.id } }],
      body: { kind: "path" as const, root: "value", segments: [], target: { kind: "parameter" as const, name: "value", ownerId: `function.alias-form-${index}` } },
      resultType: values[index]!,
    }));
    const cycle = { ...parsedNodeFixtures.type, id: "type.alias-cycle", name: "AliasCycle", value: { kind: "named" as const, typeId: "type.alias-cycle" } };
    const secondCycle = { ...parsedNodeFixtures.type, id: "type.alias-cycle-second", name: "AliasCycleSecond", value: { kind: "named" as const, typeId: "type.alias-cycle-second" } };
    const invalidAliases = [
      { id: "function.alias-missing", typeId: "type.alias-missing" },
      { id: "function.alias-cycle", typeId: cycle.id },
      { id: "function.alias-wrong-kind", typeId: entity.id },
    ].map(({ id, typeId }) => ({
      ...parsedNodeFixtures.function, id, name: id,
      parameters: [{ name: "value", valueType: { kind: "named" as const, typeId } }],
      body: { kind: "path" as const, root: "value", segments: [], target: { kind: "parameter" as const, name: "value", ownerId: id } },
      resultType: primitive,
    }));
    const unequalCycles = {
      ...parsedNodeFixtures.function, id: "function.alias-cycles-unequal", name: "AliasCyclesUnequal",
      parameters: [{ name: "value", valueType: { kind: "named" as const, typeId: cycle.id } }],
      body: { kind: "path" as const, root: "value", segments: [], target: { kind: "parameter" as const, name: "value", ownerId: "function.alias-cycles-unequal" } },
      resultType: { kind: "named" as const, typeId: secondCycle.id },
    };
    const unrelatedAliases = {
      ...parsedNodeFixtures.function, id: "function.aliases-unrelated", name: "AliasesUnrelated",
      parameters: [{ name: "value", valueType: { kind: "named" as const, typeId: aliases[1]!.id } }],
      body: { kind: "path" as const, root: "value", segments: [], target: { kind: "parameter" as const, name: "value", ownerId: "function.aliases-unrelated" } },
      resultType: { kind: "named" as const, typeId: aliases[2]!.id },
    };
    const diagnostics = collectDiagnostics(applicationIrSchema.parse(minimalIr([entity, ...aliases, cycle, secondCycle, ...functions, ...invalidAliases, unequalCycles, unrelatedAliases])));
    expect(diagnostics.filter(({ code }) => code === "FUNCTION_RETURN_TYPE_MISMATCH")).toEqual(invalidAliases.map((fn) => ({
      code: "FUNCTION_RETURN_TYPE_MISMATCH",
      message: `Function ${fn.id} returns ${fn.parameters[0]!.valueType.typeId} but declares string`,
      targetId: fn.id,
    })).concat({
      code: "FUNCTION_RETURN_TYPE_MISMATCH",
      message: "Function function.alias-cycles-unequal returns type.alias-cycle but declares type.alias-cycle-second",
      targetId: unequalCycles.id,
    }, {
      code: "FUNCTION_RETURN_TYPE_MISMATCH",
      message: `Function ${unrelatedAliases.id} returns ${aliases[1]!.id} but declares ${aliases[2]!.id}`,
      targetId: unrelatedAliases.id,
    }));
  });

  it("distinguishes cyclic, optional, and nested-optional query predicate primitives", () => {
    const boolean = { kind: "primitive" as const, name: "boolean" as const };
    const entity = { ...parsedNodeFixtures.entity, id: "entity.predicate-types", name: "PredicateTypes" };
    const cycle = { ...parsedNodeFixtures.type, id: "type.predicate-cycle", name: "PredicateCycle", value: { kind: "named" as const, typeId: "type.predicate-cycle" } };
    const cases = [
      { suffix: "cycle", valueType: { kind: "named" as const, typeId: cycle.id }, invalid: true },
      { suffix: "optional", valueType: { kind: "optional" as const, value: boolean }, invalid: false },
      { suffix: "nested", valueType: { kind: "optional" as const, value: { kind: "optional" as const, value: boolean } }, invalid: true },
    ];
    const queries = cases.map(({ suffix, valueType }) => ({
      ...parsedNodeFixtures.query, id: `query.predicate-${suffix}`, name: `Predicate${suffix}`, cardinality: "many" as const,
      parameters: [{ name: "condition", valueType }],
      predicate: { kind: "path" as const, root: "condition", segments: [], target: { kind: "parameter" as const, name: "condition", ownerId: `query.predicate-${suffix}` } },
      selections: [{ name: "value", expression: { kind: "literal" as const, value: 1 } }],
    }));
    const fixture = applicationIrSchema.parse({
      ...minimalIr([entity, cycle, ...queries]),
      edges: queries.map((query) => ({ kind: "reads" as const, from: query.id, to: entity.id })),
    });
    expect(collectDiagnostics(fixture).filter(({ code }) => code === "QUERY_PREDICATE_NOT_BOOLEAN").map(({ targetId }) => targetId)).toEqual([
      "query.predicate-cycle", "query.predicate-nested",
    ]);
  });

  it("distinguishes unequal members inside every recursive type form", () => {
    const string = { kind: "primitive" as const, name: "string" as const };
    const integer = { kind: "primitive" as const, name: "integer" as const };
    const firstEntity = { ...parsedNodeFixtures.entity, id: "entity.type-first", name: "First" };
    const secondEntity = { ...parsedNodeFixtures.entity, id: "entity.type-second", name: "Second" };
    const pairs = [
      [{ kind: "literal" as const, value: 1 }, { kind: "literal" as const, value: 2 }],
      [{ kind: "optional" as const, value: string }, { kind: "optional" as const, value: integer }],
      [{ kind: "list" as const, item: string }, { kind: "list" as const, item: integer }],
      [{ kind: "reference" as const, entityId: firstEntity.id }, { kind: "reference" as const, entityId: secondEntity.id }],
      [{ kind: "object" as const, fields: [{ name: "first", valueType: string }] }, { kind: "object" as const, fields: [{ name: "second", valueType: string }] }],
      [{ kind: "object" as const, fields: [{ name: "value", valueType: string }] }, { kind: "object" as const, fields: [{ name: "value", valueType: integer }] }],
      [{ kind: "union" as const, members: [string, { kind: "literal" as const, value: null }] }, { kind: "union" as const, members: [integer, { kind: "literal" as const, value: null }] }],
    ] as const;
    const functions = pairs.map(([actual, expected], index) => ({
      ...parsedNodeFixtures.function, id: `function.unequal-type-${index}`, name: `UnequalType${index}`,
      parameters: [{ name: "value", valueType: actual }],
      body: { kind: "path" as const, root: "value", segments: [], target: { kind: "parameter" as const, name: "value", ownerId: `function.unequal-type-${index}` } },
      resultType: expected,
    }));
    const diagnostics = collectDiagnostics(applicationIrSchema.parse(minimalIr([firstEntity, secondEntity, ...functions])));
    expect(diagnostics.filter(({ code }) => code === "FUNCTION_RETURN_TYPE_MISMATCH")).toHaveLength(pairs.length);
  });

  it("remains total under deterministic type-compatible scalar substitutions", () => {
    const representativeIds = [
      "app.contract", "node.entity", "node.field", "node.query", "node.mutation", "node.action",
      "node.event", "node.component", "node.identity", "node.role", "node.capability", "node.policy",
      "node.persistence", "node.integration", "node.local-state", "node.derived-state",
    ];
    const substitutions = (key: string, value: unknown): unknown[] => {
      if (typeof value === "boolean") return [!value];
      if (typeof value === "number") return [0, 2, -1, 1.5];
      if (typeof value !== "string" || key === "kind" || key === "id") return [];
      if (key.endsWith("Id")) return representativeIds;
      return ["", "fixture", "missing", "id", "state", "source", "roles", "UTC", "*", "light", "dark"];
    };
    const visit = (value: unknown, path: Array<string | number>, leaves: Array<{ path: Array<string | number>; values: unknown[] }>): void => {
      if (Array.isArray(value)) value.forEach((item, index) => visit(item, [...path, index], leaves));
      else if (value !== null && typeof value === "object") {
        for (const [key, member] of Object.entries(value)) {
          const values = substitutions(key, member);
          if (values.length > 0) leaves.push({ path: [...path, key], values });
          else visit(member, [...path, key], leaves);
        }
      }
    };
    const leaves: Array<{ path: Array<string | number>; values: unknown[] }> = [];
    visit(catalogStressIr.nodes, ["nodes"], leaves);
    let executions = 0;
    outer: for (const leaf of leaves) for (const replacement of leaf.values) {
      const candidate = structuredClone(catalogStressIr) as any;
      let owner: any = candidate;
      for (const segment of leaf.path.slice(0, -1)) owner = owner[segment];
      owner[leaf.path.at(-1)!] = replacement;
      expect(() => collectDiagnostics(candidate)).not.toThrow();
      executions += 1;
      if (executions === 600) break outer;
    }
    expect(executions).toBe(600);
  });

  it("maps every design-style vocabulary, token, state, and breakpoint boundary", () => {
    const color = { ...parsedNodeFixtures.designToken, id: "token.style-color", role: "style.color", category: "color" as const };
    const weight = { ...parsedNodeFixtures.designToken, id: "token.style-weight", role: "style.weight", category: "number" as const, values: [{ mode: "light", value: 450 }, { mode: "dark", value: 400 }] };
    const literal = (property: string, value: string | number) => ({ property, value: { kind: "literal" as const, value } });
    const token = (property: string, tokenId: string) => ({ property, value: { kind: "token" as const, tokenId } });
    const style = {
      ...parsedNodeFixtures.designStyle,
      id: "design-style.invalid",
      variant: "shared",
      declarations: [
        literal("padding", 4), literal("padding", 8), literal("opacity", 101), literal("glow", 1),
        token("background", weight.id), token("elevation", color.id), token("fontWeight", weight.id), token("foreground", "token.missing"),
      ],
      states: [
        { state: "hover" as const, declarations: [literal("gap", 1)] },
        { state: "hover" as const, declarations: [literal("gap", 2)] },
      ],
      breakpoints: [
        { tokenId: color.id, declarations: [literal("gap", 1)] },
        { tokenId: color.id, declarations: [literal("gap", 2)] },
      ],
    };
    const twin = {
      ...parsedNodeFixtures.designStyle, id: "design-style.twin", variant: "shared", extendsId: "design-style.loop",
      declarations: [token("gradientTo", color.id)], states: [], breakpoints: [],
      parts: [
        { part: "input" as const, declarations: [literal("gap", 1)] },
        { part: "input" as const, declarations: [literal("gap", 2)] },
      ],
    };
    const loop = { ...parsedNodeFixtures.designStyle, id: "design-style.loop", variant: "loop", extendsId: twin.id, declarations: [], states: [], breakpoints: [], parts: [] };
    const orphan = { ...parsedNodeFixtures.designStyle, id: "design-style.orphan", variant: "orphan", extendsId: "design-style.missing", declarations: [], states: [], breakpoints: [], parts: [] };
    const diagnostics = collectDiagnostics(minimalIr([color, weight, style, twin, loop, orphan]));
    expect([...new Set(diagnostics.filter(({ code }) => code.includes("DESIGN_STYLE")).map(({ code }) => code))].sort()).toEqual([
      "DUPLICATE_DESIGN_STYLE_BREAKPOINT",
      "DUPLICATE_DESIGN_STYLE_PART",
      "DUPLICATE_DESIGN_STYLE_PROPERTY",
      "DUPLICATE_DESIGN_STYLE_STATE",
      "DUPLICATE_DESIGN_STYLE_VARIANT",
      "INVALID_DESIGN_STYLE_BASE",
      "INVALID_DESIGN_STYLE_BREAKPOINT",
      "INVALID_DESIGN_STYLE_GRADIENT",
      "INVALID_DESIGN_STYLE_TOKEN",
      "INVALID_DESIGN_STYLE_VALUE",
      "UNKNOWN_DESIGN_STYLE_PROPERTY",
    ]);
    expect(diagnostics.filter(({ code }) => code.includes("DESIGN_STYLE"))).toMatchSnapshot();
  });

  it("rejects an optimistic promise about a list that does not exist", () => {
    const action = { ...parsedNodeFixtures.action, id: "action.optimistic", optimistic: { kind: "hide" as const, serverStateId: "server-state.missing", itemField: "id", inputName: "id" } };
    expect(collectDiagnostics(minimalIr([action])).map(({ code }) => code)).toContain("INVALID_OPTIMISTIC_TARGET");
  });

  it("rejects an input bound to a field that cannot be typed into", () => {
    const component = { ...parsedNodeFixtures.component, id: "component.typed", props: [], renderTree: [
      { kind: "input" as const, stateId: "local-state.typed", field: "tags" },
    ] };
    const state = { ...parsedNodeFixtures.localState, id: "local-state.typed", fields: [{ name: "tags", valueType: { kind: "list" as const, item: { kind: "primitive" as const, name: "string" as const } } }] };
    const ir = minimalIr([component, state]);
    ir.edges = [{ kind: "ownedBy", from: state.id, to: component.id }];
    expect(collectDiagnostics(ir).map(({ code }) => code)).toContain("INPUT_FIELD_NOT_TYPEABLE");
  });

  it("guards the caller inside mutations and create authorizations", () => {
    const valid = () => compile(`app Owned
identity Person { claim email: string  claim roles: string many }
capability Write
role Writer { grants Write }
authentication SignIn {
  principal Person
  provider password Password { identifier email  input email  minimumLength 12  maximumLength 128 }
  session Session { transport bearer  sameSite lax  idleTimeoutSeconds 3600  absoluteTimeoutSeconds 86400  rotateOn login }
}
sessionState People { principal Person roles Writer }
entity Note { ownerId: string required  signedBy: string required }
persistence Store { stores Note consistency transactional }
relationship OwnedBy { resource Note  subject principal Person  field ownerId  cardinality one  mutability immutable  onCreate principal }
permission OwnNote on Note { allow relationship OwnedBy }
mutation Jot: string { requires Write  transaction { let note = create Note { signedBy: principal.email }  return note.id } }
mutation Noop: string { requires Write  transaction { return "ok" } }
authorization JotOwn { operation Jot  permission OwnNote  create Note  assign OwnedBy from principal }
policy Writers { principal Person  role Writer  authorizes Jot, Noop }
`);
    const nothingCreated = valid();
    nothingCreated.authorization.operations[0]!.operationId = "mutation.noop";
    expect(collectDiagnostics(nothingCreated).map(({ code }) => code)).toContain("CREATE_AUTHORIZATION_WITHOUT_CREATE");
    const anonymous = valid();
    anonymous.authorization.operations = [];
    anonymous.edges = anonymous.edges.filter((edge) => !(edge.from === "mutation.jot" && edge.kind === "requires") && !(edge.to === "mutation.jot" && edge.kind === "authorizes"));
    expect(collectDiagnostics(anonymous).map(({ code }) => code)).toContain("MUTATION_PRINCIPAL_UNAVAILABLE");
  });

  it("keeps public operations and routes open", () => {
    const valid = () => compile(`app Open
identity Person { claim email: string  claim roles: string many }
capability Read
role Reader { grants Read }
authentication SignIn {
  principal Person
  provider password Password { identifier email  input email  minimumLength 12  maximumLength 128 }
  session Session { transport bearer  sameSite lax  idleTimeoutSeconds 3600  absoluteTimeoutSeconds 86400  rotateOn login }
}
sessionState People { principal Person roles Reader }
entity Notice { body: string required }
persistence Store { stores Notice consistency transactional }
query Notices: many<object { id: string }> { public  from Notice as notice  select { id: notice.id } }
query Hidden: many<object { id: string }> { requires Read  from Notice as notice  select { id: notice.id } }
view Wall { title "Wall"  data Notices  stack vertical { text "Hi" } }
layout Shell { region main  place Wall in main }
navigation Main { layout Shell  start wall  route wall at "/" view Wall public }
policy Readers { principal Person  role Reader  authorizes Hidden }
`);
    const protectedQuery = valid();
    protectedQuery.edges.push({ kind: "requires", from: "query.notices", to: "capability.read" });
    expect(collectDiagnostics(protectedQuery).map(({ code }) => code)).toContain("PUBLIC_OPERATION_PROTECTED");
    const protectedRoute = valid();
    const route = protectedRoute.edges.find((edge) => edge.kind === "routes")!;
    if (route.kind === "routes") route.requiredCapabilityId = "capability.read";
    expect(collectDiagnostics(protectedRoute).map(({ code }) => code)).toContain("PUBLIC_ROUTE_PROTECTED");
    const privateData = valid();
    const notices = privateData.nodes.find((node) => node.id === "query.notices")!;
    if (notices.kind === "query") delete notices.public;
    expect(collectDiagnostics(privateData).map(({ code }) => code)).toContain("PUBLIC_ROUTE_DATA_PROTECTED");
  });

  it("rejects a form field that starts with a value of the wrong type", () => {
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.initial", name: "InitialMutation",
      inputs: [{ name: "body", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    };
    const action = { ...parsedNodeFixtures.action, id: "action.initial", name: "InitialAction" };
    const view = {
      ...parsedNodeFixtures.view, id: "view.initial", name: "Initial", title: "Initial",
      renderTree: [{
        kind: "form" as const, id: "form.initial", actionId: action.id, submitLabel: "Save",
        fields: [{ name: "body", label: "Body", input: "text" as const, required: true, options: [], initial: { kind: "literal" as const, value: 3 } }],
      }],
    };
    const ir = applicationIrSchema.parse({
      ...minimalIr([mutation, action, view]),
      edges: [{ kind: "invokes", from: action.id, to: mutation.id }],
    });
    expect(collectDiagnostics(ir).map(({ code }) => code)).toContain("FORM_INITIAL_TYPE_MISMATCH");
  });

  it("checks everything a triggered agent needs to run", () => {
    const valid = () => compile(`app Desk
identity Person { claim email: string  claim roles: string many }
capability Read
role Clerk { grants Read }
authentication SignIn {
  principal Person
  provider password Password { identifier email  input email  minimumLength 12  maximumLength 128 }
  session Session { transport bearer  sameSite lax  idleTimeoutSeconds 3600  absoluteTimeoutSeconds 86400  rotateOn login }
}
sessionState People { principal Person roles Clerk }
asset Scan { content image  types "image/png"  maximumSize 2 mb  access owner  ownership uploader  scan optional  retention permanent }
blobStore Scans { stores Scan  encryption none  versioning disabled  transfer proxy }
blobAdapter Disk { for Scans  protocol filesystem  directory "SCAN_DIR" }
deployment Dev { environment local  bindBlob Disk }
entity Doc { total: integer required }
persistence Store { stores Doc consistency transactional }
outbox Out { using Store retries 1 backoff fixed }
event Uploaded { docId: string required  fileId: string required }
mutation Upload(fileId: string): string { requires Read  transaction { let doc = create Doc { total: 0 }  emit Uploaded { docId: doc.id  fileId: fileId }  return doc.id } }
mutation Settle(docId: string, total: integer): string { requires Read  transaction { update Doc by docId { total: total }  return docId } }
action Send { invokes Upload }
action Finish { invokes Settle }
type Total = object { docId: string  total: integer }
agent Reader {
  model "openai:gpt-6.2-sol"
  instructions "Read it."
  on Uploaded
  attach fileId as Scan
  returns Total into Finish
  reads Doc
  tools Finish
  memory conversation scoped docId
  budget 1000 tokens per doc
  requires Read
  emits Uploaded
}
policy Clerks { principal Person  role Clerk  authorizes Upload, Settle }
`);
    const agentOf = (ir: ApplicationIr) => ir.nodes.find((node) => node.kind === "agent") as Extract<ApplicationIr["nodes"][number], { kind: "agent" }>;
    const codesOf = (mutate: (agent: ReturnType<typeof agentOf>, ir: ApplicationIr) => void) => {
      const ir = valid();
      mutate(agentOf(ir), ir);
      return collectDiagnostics(ir).map(({ code }) => code);
    };
    expect(codesOf(() => undefined).filter((code) => code.startsWith("AGENT_") || code.includes("_AGENT_"))).toEqual([]);
    expect(codesOf((agent) => { agent.model = "gpt-6.2-sol"; })).toContain("AGENT_MODEL_PROVIDER_REQUIRED");
    expect(codesOf((agent) => { agent.triggerEventIds = ["event.missing"]; })).toContain("INVALID_AGENT_TRIGGER");
    expect(codesOf((agent) => { agent.memory = { ...agent.memory, scope: "nope" }; })).toContain("AGENT_TRIGGER_FIELD_MISSING");
    expect(codesOf((agent) => { agent.attachments = [{ field: "fileId", assetId: "asset.missing" }]; })).toContain("INVALID_AGENT_ATTACHMENT");
    expect(codesOf((agent) => { agent.toolIds = ["mutation.settle"]; agent.tools = ["Settle"]; agent.toolIds = ["entity.doc"]; agent.tools = ["Doc"]; })).toContain("AGENT_TOOL_NOT_RUNNABLE");
    expect(codesOf((agent) => { agent.result = { ...agent.result!, valueType: { kind: "object", fields: [{ name: "docId", valueType: { kind: "primitive", name: "string" } }] } }; })).toContain("AGENT_RESULT_ACTION_MISMATCH");
  });

  it("rejects a blob adapter missing its protocol's settings", () => {
    const valid = () => compile(`app Files
asset Photo { content image  types "image/png"  maximumSize 2 mb  access owner  ownership uploader  scan required  retention permanent }
blobStore Photos { stores Photo  encryption none  versioning disabled  transfer proxy }
blobAdapter Disk { for Photos  protocol filesystem  directory "PHOTO_DIR" }
deployment Dev { environment local  bindBlob Disk }
`);
    const ir = valid();
    const adapter = ir.nodes.find((node) => node.kind === "blobAdapter")!;
    if (adapter.kind === "blobAdapter") delete adapter.directoryConfigurationKey;
    expect(collectDiagnostics(ir).map(({ code }) => code)).toContain("INVALID_BLOB_ADAPTER_CONFIGURATION");
  });

  it("rejects an S3 blob adapter that reuses one configuration key", () => {
    const adapter = {
      ...parsedNodeFixtures.blobAdapter, id: "blob-adapter.shared-keys", protocol: "s3" as const,
      regionConfigurationKey: "SHARED", bucketConfigurationKey: "SHARED", accessKeyConfigurationKey: "SHARED", secretKeyConfigurationKey: "SHARED", forcePathStyle: true,
    };
    expect(collectDiagnostics(minimalIr([adapter])).map(({ code }) => code)).toContain("DUPLICATE_BLOB_ADAPTER_CONFIGURATION_KEY");
  });

  it("rejects a form that sends the same input as an argument and a field", () => {
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.form-argument", name: "FormArgumentMutation",
      inputs: [{ name: "body", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    };
    const action = { ...parsedNodeFixtures.action, id: "action.form-argument", name: "FormArgumentAction" };
    const view = {
      ...parsedNodeFixtures.view, id: "view.form-argument", name: "FormArgument", title: "Form argument",
      renderTree: [{
        kind: "form" as const, id: "form.form-argument", actionId: action.id, submitLabel: "Save",
        arguments: [{ name: "body", value: { kind: "literal" as const, value: "fixed" } }],
        fields: [{ name: "body", label: "Body", input: "text" as const, required: true, options: [] }],
      }],
    };
    const ir = applicationIrSchema.parse({ ...minimalIr([mutation, action, view]), edges: [{ kind: "invokes", from: action.id, to: mutation.id }] });
    expect(collectDiagnostics(ir).map(({ code }) => code)).toContain("DUPLICATE_FORM_INPUT");
  });

  it("rejects a time built-in called with the wrong arguments", () => {
    const view = {
      ...parsedNodeFixtures.view, id: "view.clock", name: "Clock", title: "Clock",
      renderTree: [{ kind: "text" as const, value: { kind: "call" as const, callee: { kind: "builtinFunction" as const, name: "addDays" }, arguments: [{ kind: "literal" as const, value: 1 }] } }],
    };
    expect(collectDiagnostics(minimalIr([view])).map(({ code }) => code)).toContain("INVALID_BUILTIN_CALL");
  });

  it("rejects a view's further list with an unknown source or a reserved name", () => {
    const view = {
      ...parsedNodeFixtures.view, id: "view.lists", name: "Lists", title: "Lists",
      additionalData: [{ name: "data", sourceId: "query.missing" }],
    };
    const found = collectDiagnostics(minimalIr([view])).map(({ code }) => code);
    expect(found).toContain("INVALID_VIEW_DATA_SOURCE");
    expect(found).toContain("INVALID_VIEW_DATA_NAME");
  });

  it("rejects a form field that may be left empty for a required input", () => {
    const mutation = {
      ...parsedNodeFixtures.mutation, id: "mutation.optional-field", name: "OptionalFieldMutation",
      inputs: [{ name: "body", valueType: { kind: "primitive" as const, name: "string" as const }, required: true }],
    };
    const action = { ...parsedNodeFixtures.action, id: "action.optional-field", name: "OptionalFieldAction" };
    const view = {
      ...parsedNodeFixtures.view, id: "view.optional-field", name: "OptionalField", title: "Optional",
      renderTree: [{
        kind: "form" as const, id: "form.optional-field", actionId: action.id, submitLabel: "Save",
        fields: [{ name: "body", label: "Body", input: "text" as const, required: false, options: [] }],
      }],
    };
    const ir = applicationIrSchema.parse({
      ...minimalIr([mutation, action, view]),
      edges: [{ kind: "invokes", from: action.id, to: mutation.id }],
    });
    expect(collectDiagnostics(ir).map(({ code }) => code)).toContain("FORM_OPTIONAL_FIELD_REQUIRED_INPUT");
  });

  it("machine-checks the exact remaining diagnostic trigger inventory", () => {
    const remaining = diagnosticInventory.filter((code) => !emittedDiagnosticCodes.has(code));
    expect(emittedDiagnosticCodes.size).toBe(467);
    expect(remaining).toHaveLength(0);
    expect(remaining).toMatchSnapshot();
    expect(diagnosticTriggerFixtures.size).toBe(467);
    for (const code of diagnosticInventory) {
      const fixture = diagnosticTriggerFixtures.get(code);
      expect(fixture, `missing independent trigger fixture for ${code}`).toBeDefined();
      expect(analyze(structuredClone(fixture!.ir), fixture!.options).map((diagnostic) => diagnostic.code), `fixture no longer emits ${code}`).toContain(code);
    }
  });
});
