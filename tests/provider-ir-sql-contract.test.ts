import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { compile } from "@slopmissle/dsl";
import {
  analyzeProviderCompatibility,
  createProviderIr,
  inlineProviderFunctions,
  parseProviderIr,
  serializeProviderIr,
  type ApplicationIr,
  type ProviderExpression,
  type ProviderIr,
} from "@slopmissle/ir";
import {
  emitProviderSqlExpression,
  emitProviderSqlQuery,
  lowerToRelational,
  ProviderSqlError,
  type ProviderSqlDialect,
  type RelationalIr,
} from "@slopmissle/relational";

const stringType = { kind: "primitive", name: "string" } as const;
const integerType = { kind: "primitive", name: "integer" } as const;
const booleanType = { kind: "primitive", name: "boolean" } as const;
const emptyApplication = { schemaVersion: 1, root: "app.test", nodes: [], edges: [], authorization: null, authentication: null } as unknown as ApplicationIr;
const emptyRelational = { schemaVersion: 1, databases: [] } as RelationalIr;
const postgres: ProviderSqlDialect = { name: "postgres", boolean: (value) => value ? "true" : "false", parameter: (index) => `$${index}` };
const sqlite: ProviderSqlDialect = { name: "sqlite", boolean: (value) => value ? "1" : "0", parameter: (index) => `?${index}` };
const literal = (value: string | number | boolean | null): ProviderExpression => ({
  kind: "literal", value,
  valueType: value === null ? null : typeof value === "string" ? stringType : typeof value === "boolean" ? booleanType : integerType,
});
const reference = (name: string, kind: "parameter" | "local" | "queryAlias" = "parameter", ownerId = "owner"): ProviderExpression => ({
  kind: "reference",
  target: kind === "queryAlias"
    ? { kind, name, queryId: ownerId, entityId: "entity.source" }
    : { kind, name, ownerId },
  path: [], valueType: stringType, origin: kind,
});
const baseProvider = (): ProviderIr => ({ schemaVersion: 1, applicationId: "app.test", functions: [], externFunctions: [], expressions: [], requirements: [] });
const sql = (expression: ProviderExpression, context: Record<string, unknown> = {}, dialect = postgres) =>
  emitProviderSqlExpression(expression, { application: emptyApplication, relational: emptyRelational, ...context }, dialect);

describe("provider IR parser, serializer, inlining, and compatibility", () => {
  it("round-trips canonical provider IR and rejects malformed documents", () => {
    const provider = baseProvider();
    expect(parseProviderIr(JSON.parse(serializeProviderIr(provider)))).toEqual(provider);
    expect(serializeProviderIr(provider)).toBe(`${JSON.stringify(provider, null, 2)}\n`);
    expect(() => parseProviderIr({ ...provider, schemaVersion: 2 })).toThrow();
    expect(() => parseProviderIr({ ...provider, requirements: ["invented"] })).toThrow();
    const validReference = reference("value", "parameter", "function.owner");
    expect(() => parseProviderIr({ ...provider, expressions: [{
      ownerId: "query.q", ownerKind: "query", location: "predicate",
      expression: { ...validReference, target: { kind: "invented", name: "value" } },
      dependencies: [], requirements: [],
    }] })).toThrow();
    expect(() => parseProviderIr({ ...provider, expressions: [{
      ownerId: "query.q", ownerKind: "query", location: "predicate",
      expression: { ...validReference, target: { kind: "parameter", name: "value" } },
      dependencies: [], requirements: [],
    }] })).toThrow();
    expect(() => parseProviderIr({ ...provider, expressions: [{
      ownerId: "query.q", ownerKind: "query", location: "predicate",
      expression: { ...validReference, origin: "local" }, dependencies: [], requirements: [],
    }] })).toThrow("Provider reference origin must match its target kind");
    const declaration = {
      id: "function.one", name: "One", parameters: [], resultType: integerType,
      body: literal(1), purity: "pure" as const, determinism: "deterministic" as const,
      dependencies: [], recursiveGroup: [], requirements: [] as const,
    };
    expect(() => parseProviderIr({ ...provider, functions: [declaration, { ...declaration }] }))
      .toThrow("Duplicate provider function id function.one");
    expect(() => parseProviderIr({ ...provider, functions: [{
      ...declaration,
      body: {
        kind: "call", target: { kind: "function", id: "function.missing", name: "Missing", purity: "pure", determinism: "deterministic" },
        arguments: [], valueType: integerType,
      },
    }] })).toThrow("Provider expression references unknown function function.missing");
  });

  it("substitutes only parameters owned by the called function through every composite shape", () => {
    const owned = { ...reference("value", "parameter", "function.wrap"), valueType: integerType } as ProviderExpression;
    const foreign = { ...reference("value", "parameter", "function.foreign"), valueType: integerType } as ProviderExpression;
    const provider = baseProvider();
    provider.functions.push({
      id: "function.wrap", name: "Wrap", parameters: [{ name: "value", valueType: integerType }], resultType: integerType,
      body: {
        kind: "conditional", condition: { kind: "binary", operator: ">", left: owned, right: literal(0), valueType: booleanType },
        whenTrue: { kind: "object", fields: [{ name: "nested", value: { kind: "list", items: [owned, foreign], valueType: { kind: "list", item: integerType } } }], valueType: { kind: "object", fields: [] } },
        whenFalse: { kind: "unary", operator: "-", operand: owned, mode: "scalar", valueType: integerType }, valueType: integerType,
      },
      purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: ["conditionals", "objects", "lists"],
    });
    const call: ProviderExpression = { kind: "call", target: { kind: "function", id: "function.wrap", name: "Wrap", purity: "pure", determinism: "deterministic" }, arguments: [literal(7)], valueType: integerType };
    const expanded = inlineProviderFunctions(provider, call);
    expect(JSON.stringify(expanded).match(/"value":7/g)).toHaveLength(3);
    expect(JSON.stringify(expanded)).toContain("function.foreign");
    expect(call.kind).toBe("call");
    if (expanded.kind !== "conditional" || expanded.whenTrue.kind !== "object") throw new Error("unexpected inline shape");
    const items = expanded.whenTrue.fields[0]!.value;
    if (items.kind !== "list") throw new Error("unexpected inline list");
    expect(items.items[0]).not.toBe(call.arguments[0]);
    expect(items.items[0]).not.toBe(expanded.whenFalse.kind === "unary" ? expanded.whenFalse.operand : undefined);
  });

  it("rejects unknown, recursive, and wrong-arity native calls with stable paths", () => {
    const provider = baseProvider();
    const native = (id: string, arguments_: ProviderExpression[] = []): ProviderExpression => ({ kind: "call", target: { kind: "function", id, name: id, purity: "pure", determinism: "deterministic" }, arguments: arguments_, valueType: integerType });
    expect(() => inlineProviderFunctions(provider, native("missing"))).toThrow("Unknown provider function missing");
    provider.functions.push({ id: "a", name: "A", parameters: [{ name: "x", valueType: integerType }], resultType: integerType, body: native("a", [reference("x", "parameter", "a")]), purity: "pure", determinism: "deterministic", dependencies: ["a"], recursiveGroup: ["a"], requirements: ["recursion"] });
    expect(() => inlineProviderFunctions(provider, native("a", [literal(1)]))).toThrow("a -> a");
    expect(() => inlineProviderFunctions(provider, native("a"))).toThrow("expects 1 arguments, received 0");
  });

  it("computes transitive requirements and extern bindings in provider, application, and rejected modes", () => {
    const provider = baseProvider();
    const extern: ProviderExpression = { kind: "call", target: { kind: "externFunction", id: "extern.clock", name: "Clock", purity: "readonly", determinism: "nondeterministic" }, arguments: [], valueType: stringType };
    provider.functions.push(
      { id: "leaf", name: "Leaf", parameters: [], resultType: stringType, body: { kind: "object", fields: [{ name: "items", value: { kind: "list", items: [extern], valueType: { kind: "list", item: stringType } } }], valueType: { kind: "object", fields: [] } }, purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: ["objects", "lists", "externCalls"] },
      { id: "root", name: "Root", parameters: [], resultType: stringType, body: { kind: "call", target: { kind: "function", id: "leaf", name: "Leaf", purity: "pure", determinism: "deterministic" }, arguments: [], valueType: stringType }, purity: "pure", determinism: "deterministic", dependencies: ["leaf", "unknown"], recursiveGroup: [], requirements: ["nativeCalls"] },
    );
    provider.expressions.push({ ownerId: "query.q", ownerKind: "query", location: "selection.x", expression: provider.functions[1]!.body, dependencies: ["root", "unknown"], requirements: ["conditionals"] });
    const complete = analyzeProviderCompatibility(provider, { name: "complete", requirements: new Set(["objects", "lists", "externCalls", "nativeCalls", "conditionals"]), externFunctions: new Set(["extern.clock"]), allowApplicationFallback: false });
    expect(complete.compatible).toBe(true);
    expect(complete.decisions.every((decision) => decision.mode === "provider")).toBe(true);
    const fallback = analyzeProviderCompatibility(provider, { name: "fallback", requirements: new Set(), externFunctions: new Set(), allowApplicationFallback: true });
    expect(fallback.decisions.find((decision) => decision.functionId === "root")).toMatchObject({ mode: "application", unboundExternFunctions: ["extern.clock"] });
    const rejected = analyzeProviderCompatibility(provider, { name: "strict", requirements: new Set(), allowApplicationFallback: false });
    expect(rejected.compatible).toBe(false);
    expect(rejected.expressions[0]).toMatchObject({ mode: "rejected", unsupportedRequirements: ["externCalls", "lists", "nativeCalls", "objects"], unboundExternFunctions: ["extern.clock"] });

    const forged = structuredClone(provider);
    forged.functions[0]!.requirements = [];
    forged.functions[1]!.dependencies = [];
    forged.expressions[0]!.requirements = [];
    forged.expressions[0]!.dependencies = [];
    const forgedReport = analyzeProviderCompatibility(forged, {
      name: "forged-strict", requirements: new Set(["nativeCalls"]),
      externFunctions: new Set(["extern.clock"]), allowApplicationFallback: false,
    });
    expect(forgedReport.decisions.find((decision) => decision.functionId === "leaf"))
      .toMatchObject({ mode: "rejected", unsupportedRequirements: ["externCalls", "lists", "objects"] });
    expect(forgedReport.decisions.find((decision) => decision.functionId === "root"))
      .toMatchObject({ mode: "rejected", unsupportedRequirements: ["externCalls", "lists", "objects"] });
  });

  it("lowers standalone mutation query/invoke arguments and preserves unknown builtin result types", () => {
    const argument = { kind: "literal", value: 1 } as const;
    const application = {
      ...emptyApplication,
      nodes: [
        { id: "function.unknown", kind: "function", name: "Unknown", parameters: [], resultType: integerType, body: { kind: "call", callee: { kind: "builtinFunction", name: "mystery" }, arguments: [argument] }, purity: "pure", determinism: "deterministic" },
        { id: "mutation.run", kind: "mutation", name: "Run", inputs: [], statements: [
          { kind: "query", queryId: "query.q", arguments: [argument] },
          { kind: "invoke", integrationId: "integration.x", operation: "run", arguments: [{ name: "value", value: argument }] },
        ] },
      ],
    } as unknown as ApplicationIr;
    const provider = createProviderIr(application);
    expect(provider.functions[0]?.body).toMatchObject({ kind: "call", target: { kind: "builtinFunction", name: "mystery" }, valueType: null });
    expect(provider.expressions.map((binding) => binding.location)).toEqual([
      "statement.0.queryArgument.0", "statement.1.invoke.value",
    ]);
  });

  it("lowers every scalar, collection, null-typed, inverse-relation, and builtin branch exactly", () => {
    const path = (ownerId: string, name: string) => ({ kind: "path" as const, target: { kind: "parameter" as const, name, ownerId }, segments: [] });
    const fn = (id: string, parameters: Array<{ name: string; valueType: any }>, body: any) => ({
      id, kind: "function" as const, name: id, parameters, resultType: integerType, body,
    });
    const listType = { kind: "list" as const, item: integerType };
    const application = {
      ...emptyApplication,
      nodes: [
        fn("function.unary", [{ name: "items", valueType: listType }], { kind: "unary", operator: "-", operand: path("function.unary", "items") }),
        fn("function.not", [], { kind: "unary", operator: "not", operand: { kind: "literal", value: true } }),
        fn("function.none", [{ name: "left", valueType: listType }, { name: "right", valueType: listType }], { kind: "binary", operator: "+", left: path("function.none", "left"), right: path("function.none", "right") }),
        fn("function.right", [{ name: "items", valueType: listType }], { kind: "binary", operator: "+", left: path("function.right", "items"), right: { kind: "literal", value: 1.5 } }),
        fn("function.left", [{ name: "items", valueType: listType }], { kind: "binary", operator: "+", left: { kind: "literal", value: 1 }, right: path("function.left", "items") }),
        fn("function.append", [], { kind: "binary", operator: "append", left: { kind: "literal", value: "a" }, right: { kind: "literal", value: "b" } }),
        fn("function.null-numeric", [], { kind: "binary", operator: "+", left: path("function.null-numeric", "missing"), right: { kind: "literal", value: 1 } }),
        fn("function.invalid-project", [{ name: "items", valueType: { kind: "list", item: integerType } }], { ...path("function.invalid-project", "items"), segments: ["missing"] }),
        fn("function.null-aggregate", [], { kind: "aggregate", function: "sum", operand: path("function.null-aggregate", "missing") }),
        fn("function.count", [], { kind: "aggregate", function: "count", operand: { kind: "list", items: [] } }),
        fn("function.now", [], { kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [] }),
        fn("function.now-argument", [], { kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [{ kind: "literal", value: 1 }] }),
        fn("function.structured", [], { kind: "object", fields: [{ name: "unknown", value: path("function.structured", "missing") }, { name: "known", value: { kind: "literal", value: 1 } }] }),
        fn("function.empty-list", [], { kind: "list", items: [] }),
        fn("function.unknown-named", [{ name: "value", valueType: { kind: "named", typeId: "type.missing" } }], { ...path("function.unknown-named", "value"), segments: ["member"] }),
      ],
    } as unknown as ApplicationIr;
    const provider = createProviderIr(application);
    const bodies = new Map(provider.functions.map((declaration) => [declaration.id, declaration.body]));
    expect(bodies.get("function.unary")).toMatchObject({ kind: "unary", mode: "elementWise", valueType: listType });
    expect(bodies.get("function.not")).toMatchObject({ kind: "unary", mode: "scalar", valueType: booleanType });
    expect(bodies.get("function.none")).toMatchObject({ kind: "elementWise", broadcasting: "none", valueType: listType });
    expect(bodies.get("function.right")).toMatchObject({ kind: "elementWise", broadcasting: "rightScalar", valueType: { kind: "list", item: { kind: "primitive", name: "decimal" } } });
    expect(bodies.get("function.left")).toMatchObject({ kind: "elementWise", broadcasting: "leftScalar" });
    expect(bodies.get("function.append")).toMatchObject({ kind: "binary", valueType: stringType });
    expect(bodies.get("function.null-numeric")).toMatchObject({ kind: "binary", valueType: integerType });
    expect(bodies.get("function.invalid-project")).toMatchObject({ kind: "project", valueType: null });
    expect(bodies.get("function.null-aggregate")).toMatchObject({ kind: "aggregate", valueType: null });
    expect(bodies.get("function.count")).toMatchObject({ kind: "aggregate", valueType: integerType });
    expect(bodies.get("function.now")).toMatchObject({ kind: "call", valueType: { kind: "primitive", name: "timestamp" } });
    expect(bodies.get("function.now-argument")).toMatchObject({ kind: "call", valueType: null });
    expect(bodies.get("function.structured")).toMatchObject({ kind: "object", valueType: { fields: [{ name: "known", valueType: integerType }] } });
    expect(bodies.get("function.empty-list")).toMatchObject({ kind: "list", valueType: null });
    expect(bodies.get("function.unknown-named")).toMatchObject({ kind: "member", valueType: null });

    const relations = compile(`app ProviderInverse
entity Parent { name: string required }
entity Child { name: string required }
relation ChildParent { from Child to Parent as parent inverse children cardinality manyToOne }
query Forward: optionalOne<object { name: optional<string> }> { from Child as child traverse child.parent as relatedParent select { name: relatedParent.name } }
query Reverse { from Parent as parentRow traverse parentRow.children as relatedChild select { names: relatedChild.name } }
`);
    const forward = relations.nodes.find((node) => node.id === "query.forward");
    const reverse = relations.nodes.find((node) => node.id === "query.reverse");
    if (forward?.kind !== "query" || reverse?.kind !== "query") throw new Error("missing relation fixtures");
    const reverseTraversal = structuredClone(reverse.traversals[0]!);
    forward.traversals = [];
    reverse.traversals = [];
    forward.selections[0]!.expression = { kind: "path", root: "child", target: { kind: "queryAlias", name: "child", queryId: forward.id, entityId: "entity.child" }, segments: ["parent", "name"] };
    reverse.selections[0]!.expression = { kind: "path", root: "parentRow", target: { kind: "queryAlias", name: "parentRow", queryId: reverse.id, entityId: "entity.parent" }, segments: ["children", "name"] };
    expect(createProviderIr(relations).expressions.map((binding) => binding.expression)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "member", object: expect.objectContaining({ kind: "relation", cardinality: "one" }) }),
      expect.objectContaining({ kind: "project", collection: expect.objectContaining({ kind: "relation", cardinality: "many" }) }),
    ]));

    for (const required of [true, false]) {
      const oneToOne = structuredClone(relations);
      const relation = oneToOne.nodes.find((node) => node.id === "relation.child-parent");
      const oneReverse = oneToOne.nodes.find((node) => node.id === "query.reverse");
      if (relation?.kind !== "relation" || oneReverse?.kind !== "query") throw new Error("missing one-to-one fixtures");
      relation.relationType = "oneToOne";
      relation.required = required;
      oneReverse.traversals = [reverseTraversal];
      const lowered = createProviderIr(oneToOne).expressions.find((binding) => binding.ownerId === oneReverse.id)?.expression;
      expect(lowered).toMatchObject({ kind: "member", object: expect.objectContaining({ kind: "relation", cardinality: "one" }) });
    }

    const invalidTraversal = structuredClone(relations);
    const invalidQuery = invalidTraversal.nodes.find((node) => node.id === "query.reverse");
    if (invalidQuery?.kind !== "query") throw new Error("missing invalid traversal fixture");
    invalidQuery.traversals = [{ ...reverseTraversal, path: { ...reverseTraversal.path, root: "missing" } }];
    expect(() => createProviderIr(invalidTraversal)).not.toThrow();

  });

  it("handles forged substitution and compatibility graphs without trusting authored metadata", () => {
    const provider = baseProvider();
    provider.functions.push({
      id: "function.forged", name: "Forged", parameters: [{ name: "declared", valueType: integerType }], resultType: integerType,
      body: { ...reference("missing", "parameter", "function.forged"), valueType: integerType },
      purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [],
    });
    const call: ProviderExpression = { kind: "call", target: { kind: "function", id: "function.forged", name: "Forged", purity: "pure", determinism: "deterministic" }, arguments: [literal(1)], valueType: integerType };
    expect(inlineProviderFunctions(provider, call)).toMatchObject({ kind: "reference", target: { name: "missing" } });

    const missingCall: ProviderExpression = { kind: "call", target: { kind: "function", id: "function.missing", name: "Missing", purity: "pure", determinism: "deterministic" }, arguments: [], valueType: integerType };
    provider.functions[0]!.body = missingCall;
    provider.expressions.push({ ownerId: "query.forged", ownerKind: "query", location: "selection.value", expression: missingCall, dependencies: [], requirements: [] });
    expect(analyzeProviderCompatibility(provider, { name: "forged", requirements: new Set(["nativeCalls"]), allowApplicationFallback: false }))
      .toMatchObject({ compatible: true, decisions: [{ mode: "provider" }], expressions: [{ mode: "provider" }] });
  });
});

describe("provider SQL scalar contracts", () => {
  it("emits literals, parameters, aliases, null comparisons, operators, unary values, and conditionals exactly", () => {
    expect(sql(literal("O'Reilly"))).toBe("'O''Reilly'");
    expect(sql(literal(true))).toBe("true");
    expect(sql(literal(false), {}, sqlite)).toBe("0");
    expect(sql(literal(null))).toBe("null");
    expect(sql(reference("take"), { parameters: ["take"] })).toBe("$1");
    expect(() => sql(reference("missing"), { parameters: [] })).toThrow("has no binding");
    expect(() => sql(reference("missing"))).toThrow("has no binding");
    expect(sql(reference("row", "queryAlias"), { aliases: new Map([["row", "r"]]) })).toBe('"r"');
    expect(() => sql(reference("row", "queryAlias"), { strictReferences: true })).toThrow("no binding");
    const binary = (operator: any, left: ProviderExpression, right: ProviderExpression): ProviderExpression => ({ kind: "binary", operator, left, right, valueType: booleanType });
    expect(sql(binary("==", reference("row", "queryAlias"), literal(null)))).toBe('(\"row\" is null)');
    expect(sql(binary("!=", literal(null), reference("row", "queryAlias")))).toBe('(\"row\" is not null)');
    expect(sql(binary("contains", literal("abc"), literal("b")))).toContain("like");
    expect(sql(binary("and", literal(true), literal(false)))).toBe("(true and false)");
    expect(() => sql(binary("has", literal(1), literal(1)))).toThrow("does not support has");
    expect(() => sql(binary("append", literal(1), literal(1)))).toThrow("does not support append");
    expect(sql({ kind: "unary", operator: "not", operand: literal(false), mode: "scalar", valueType: booleanType })).toBe("(not false)");
    expect(sql({ kind: "unary", operator: "-", operand: literal(2), mode: "scalar", valueType: integerType })).toBe("(-2)");
    expect(sql({ kind: "conditional", condition: literal(true), whenTrue: literal(1), whenFalse: literal(2), valueType: integerType })).toBe("(case when true then 1 else 2 end)");
  });

  it("binds whole and nested runtime values without leaking through ordinary SQL aliases", () => {
    const calls: Array<{ name: string; path: readonly string[] }> = [];
    const bindRuntimeValue = (root: any, path: readonly string[]) => { calls.push({ name: root.target.name, path }); return `$runtime_${path.join("_") || "root"}`; };
    expect(sql(reference("input"), { bindRuntimeValue })).toBe("$runtime_root");
    const nested: ProviderExpression = { kind: "member", object: { kind: "member", object: reference("input"), member: "profile", valueType: stringType }, member: "name", valueType: stringType };
    expect(sql(nested, { bindRuntimeValue })).toBe("$runtime_profile_name");
    const localNested: ProviderExpression = { kind: "member", object: reference("local", "local"), member: "value", valueType: stringType };
    expect(sql(localNested, { bindRuntimeValue })).toBe("$runtime_value");
    expect(calls).toEqual([
      { name: "input", path: [] }, { name: "input", path: ["profile", "name"] }, { name: "local", path: ["value"] },
    ]);
  });

  it("supports now and bound extern functions and rejects unresolved or effect-mismatched calls", () => {
    const now: ProviderExpression = { kind: "call", target: { kind: "builtinFunction", name: "now" }, arguments: [], valueType: { kind: "primitive", name: "timestamp" } };
    expect(sql(now)).toBe("current_timestamp");
    expect(sql(now, {}, sqlite)).toContain("strftime");
    const external: ProviderExpression = { kind: "call", target: { kind: "externFunction", id: "extern.normalize", name: "Normalize", purity: "pure", determinism: "deterministic" }, arguments: [literal("x")], valueType: stringType };
    expect(() => sql(external)).toThrow("unresolved externFunction");
    expect(() => sql(external, { externFunctions: new Map([["extern.normalize", { sqlName: "normalize", purity: "readonly", determinism: "deterministic" }]]) })).toThrow("effects");
    expect(sql(external, { externFunctions: new Map([["extern.normalize", { sqlName: "util.normalize", purity: "pure", determinism: "deterministic" }]]) })).toBe('"util"."normalize"(\'x\')');
    expect(() => sql(external, { externFunctions: new Map([["extern.normalize", { sqlName: "bad-name", purity: "pure", determinism: "deterministic" }]]) })).toThrow("Invalid SQL function name");
    expect(() => sql({ ...now, target: { kind: "builtinFunction", name: "unsupported" } })).toThrow("unresolved builtinFunction");
  });

  it("rejects collection and structured values in scalar positions", () => {
    expect(() => sql({ kind: "object", fields: [], valueType: { kind: "object", fields: [] } })).toThrow("do not support object");
    expect(() => sql({ kind: "list", items: [], valueType: { kind: "list", item: stringType } })).toThrow("do not support list");
    expect(() => sql({ kind: "project", collection: reference("x"), member: "id", nulls: "preserve", valueType: { kind: "list", item: stringType } })).toThrow("must be consumed");
    expect(() => sql({ kind: "elementWise", operator: "+", left: literal(1), right: literal(2), broadcasting: "none", lengthPolicy: "equal", valueType: integerType })).toThrow("must be consumed");
  });
});

describe("provider SQL relational collection and query contracts", () => {
  const table = (id: string, entity: string, name: string, foreignKeys: any[] = [], extraColumns: any[] = []) => ({
    id, sourceNodeId: entity, name,
    columns: [{ id: `${id}.id`, sourceNodeId: `${entity}.id`, name: "id", type: "uuid", nullable: false }, ...extraColumns],
    primaryKey: [`${id}.id`], indexes: [], foreignKeys, checks: [],
  });
  const contextFor = (tables: any[]) => ({ application: emptyApplication, relational: { schemaVersion: 1, databases: [{ id: "db", sourceNodeId: "p", name: "db", tables }] } as RelationalIr, aliases: new Map([["source", "source"]]) });
  const relation = (id: string, cardinality: "one" | "many" = "many"): ProviderExpression => ({
    kind: "relation", relationId: id, property: "targets", cardinality,
    source: { ...reference("source", "queryAlias"), valueType: { kind: "reference", entityId: "entity.source" } },
    valueType: cardinality === "many" ? { kind: "list", item: { kind: "reference", entityId: "entity.target" } } : { kind: "reference", entityId: "entity.target" },
  });

  it("emits target-owned, source-owned, and join-table relation plans", () => {
    const targetOwned = { id: "fk.target", sourceNodeId: "relation.r", name: "fk", columns: ["target.source"], targetTableId: "source", targetTableName: "source", targetColumns: ["source.id"], targetColumnNames: ["id"] };
    const sourceOwned = { id: "fk.source", sourceNodeId: "relation.r", name: "fk", columns: ["source.target"], targetTableId: "target", targetTableName: "target", targetColumns: ["target.id"], targetColumnNames: ["id"] };
    const targetColumn = { id: "target.source", sourceNodeId: "field.source", name: "source_id", type: "uuid", nullable: false };
    const sourceColumn = { id: "source.target", sourceNodeId: "field.target", name: "target_id", type: "uuid", nullable: false };
    expect(emitProviderSqlExpression(relation("relation.r"), contextFor([table("source", "entity.source", "sources"), table("target", "entity.target", "targets", [targetOwned], [targetColumn])]), postgres)).toContain('"r_relation_r"."source_id" = "source"."id"');
    expect(emitProviderSqlExpression(relation("relation.r", "one"), contextFor([table("source", "entity.source", "sources", [sourceOwned], [sourceColumn]), table("target", "entity.target", "targets")]), postgres)).toContain('"r_relation_r"."id" = "source"."target_id"');
    const join = table("join", "relation.r", "source_targets", [
      { ...targetOwned, id: "fk.join.source", columns: ["join.source"] },
      { ...sourceOwned, id: "fk.join.target", columns: ["join.target"] },
    ], [
      { id: "join.source", name: "source_id", type: "uuid", nullable: false },
      { id: "join.target", name: "target_id", type: "uuid", nullable: false },
    ]);
    const joined = emitProviderSqlExpression(relation("relation.r"), contextFor([table("source", "entity.source", "sources"), table("target", "entity.target", "targets"), join]), postgres);
    expect(joined).toContain('"source_targets" as "j_relation_r" join "targets"');
  });

  it("aggregates projections, arithmetic, broadcasts, and element-wise unary expressions", () => {
    const targetOwned = { id: "fk.target", sourceNodeId: "relation.r", name: "fk", columns: ["target.source"], targetTableId: "source", targetTableName: "source", targetColumns: ["source.id"], targetColumnNames: ["id"] };
    const tables = [table("source", "entity.source", "sources"), table("target", "entity.target", "targets", [targetOwned], [
      { id: "target.source", name: "source_id", type: "uuid", nullable: false }, { id: "target.amount", name: "amount", type: "integer", nullable: false },
    ])];
    const projected: ProviderExpression = { kind: "project", collection: relation("relation.r"), member: "amount", nulls: "preserve", valueType: { kind: "list", item: integerType } };
    const element: ProviderExpression = { kind: "elementWise", operator: "+", left: projected, right: literal(2), broadcasting: "rightScalar", lengthPolicy: "equal", valueType: { kind: "list", item: integerType } };
    for (const [fn, sqlFunction] of [["count", "count"], ["sum", "sum"], ["average", "avg"], ["minimum", "min"], ["maximum", "max"]] as const) {
      const emitted = emitProviderSqlExpression({ kind: "aggregate", function: fn, operand: fn === "count" ? relation("relation.r") : element, empty: "zero", valueType: integerType }, contextFor(tables), postgres);
      expect(emitted).toContain(`coalesce(${sqlFunction}(${fn === "count" ? "*" : '("r_relation_r"."amount" + 2)'}), 0)`);
      expect(emitted).toContain('where "r_relation_r"."source_id" = "source"."id"');
    }
    const negated: ProviderExpression = { kind: "unary", operator: "-", operand: projected, mode: "elementWise", valueType: projected.valueType };
    expect(emitProviderSqlExpression({ kind: "aggregate", function: "sum", operand: negated, empty: "zero", valueType: integerType }, contextFor(tables), postgres)).toContain("(-\"r_relation_r\".\"amount\")");
    const denied: ProviderExpression = { kind: "unary", operator: "not", operand: projected, mode: "elementWise", valueType: projected.valueType };
    expect(emitProviderSqlExpression({ kind: "aggregate", function: "sum", operand: denied, empty: "zero", valueType: integerType }, contextFor(tables), postgres)).toContain("(not \"r_relation_r\".\"amount\")");
    const leftBroadcast: ProviderExpression = { kind: "elementWise", operator: "+", left: literal(2), right: projected, broadcasting: "leftScalar", lengthPolicy: "equal", valueType: projected.valueType };
    expect(emitProviderSqlExpression({ kind: "aggregate", function: "sum", operand: leftBroadcast, empty: "zero", valueType: integerType }, contextFor(tables), postgres)).toContain('(2 + "r_relation_r"."amount")');
  });

  it("rejects malformed relation collection plans and incompatible element-wise sources exactly", () => {
    expect(() => emitProviderSqlExpression({ ...relation("relation.r"), valueType: null }, contextFor([]), postgres)).toThrow("has no typed endpoints");
    expect(() => emitProviderSqlExpression(relation("relation.r"), contextFor([]), postgres)).toThrow("outside the selected persistence boundary");
    const brokenSourceFk = { id: "fk", sourceNodeId: "relation.r", name: "fk", columns: ["missing"], targetTableId: "target", targetTableName: "target", targetColumns: ["target.id"], targetColumnNames: ["id"] };
    expect(() => emitProviderSqlExpression(relation("relation.r"), contextFor([table("source", "entity.source", "sources", [brokenSourceFk]), table("target", "entity.target", "targets")]), postgres)).toThrow("no source foreign-key column");
    const brokenTargetFk = { ...brokenSourceFk, targetTableId: "source", columns: ["missing"] };
    expect(() => emitProviderSqlExpression(relation("relation.r"), contextFor([table("source", "entity.source", "sources"), table("target", "entity.target", "targets", [brokenTargetFk])]), postgres)).toThrow("no target foreign-key column");
    expect(() => emitProviderSqlExpression(relation("relation.r"), contextFor([table("source", "entity.source", "sources"), table("target", "entity.target", "targets")]), postgres)).toThrow("no relational foreign-key plan");
    const projected = (id: string): ProviderExpression => ({ kind: "project", collection: relation(id), member: "amount", nulls: "preserve", valueType: { kind: "list", item: integerType } });
    const incompatible: ProviderExpression = { kind: "elementWise", operator: "+", left: projected("relation.left"), right: projected("relation.right"), broadcasting: "none", lengthPolicy: "equal", valueType: { kind: "list", item: integerType } };
    expect(() => emitProviderSqlExpression({ kind: "aggregate", function: "sum", operand: incompatible, empty: "zero", valueType: integerType }, contextFor([]), postgres)).toThrow();
    const forged: ProviderExpression = { kind: "elementWise", operator: "+", left: { ...literal(1), valueType: { kind: "list", item: integerType } }, right: literal(2), broadcasting: "rightScalar", lengthPolicy: "equal", valueType: { kind: "list", item: integerType } };
    expect(() => emitProviderSqlExpression({ kind: "aggregate", function: "sum", operand: forged, empty: "zero", valueType: integerType }, contextFor([]), postgres)).toThrow("not a relational collection");
  });

  it("emits scalar members of one-valued relations as correlated subqueries", () => {
    const sourceOwned = { id: "fk.source", sourceNodeId: "relation.r", name: "fk", columns: ["source.target"], targetTableId: "target", targetTableName: "target", targetColumns: ["target.id"], targetColumnNames: ["id"] };
    const sourceColumn = { id: "source.target", name: "target_id", type: "uuid", nullable: false };
    const member: ProviderExpression = { kind: "member", object: relation("relation.r", "one"), member: "name", valueType: stringType };
    const emitted = emitProviderSqlExpression(member, contextFor([table("source", "entity.source", "sources", [sourceOwned], [sourceColumn]), table("target", "entity.target", "targets")]), postgres);
    expect(emitted).toContain('select "r_relation_r"."name"');
    expect(emitted).toContain("limit 1");
    const untypedRelation: ProviderExpression = {
      kind: "relation", relationId: "relation.r", property: "targets", cardinality: "many",
      source: { ...reference("source", "queryAlias"), valueType: stringType },
      valueType: { kind: "list", item: { kind: "reference", entityId: "entity.target" } },
    };
    expect(() => emitProviderSqlExpression(untypedRelation, contextFor([]), postgres)).toThrow("has no typed endpoints");
  });

  it("emits grouping, ordering, pagination/lookahead and exact query-boundary failures", () => {
    const application = compile(`app ProviderQuery
entity Item { category: string required amount: integer required }
persistence Main { stores Item consistency transactional }
query Totals(limit: integer, offset: integer): page<object { category: string total: integer }> {
  from Item as item
  group by item.category
  order by item.category descending
  limit limit
  offset offset
  select { category: item.category total: sum(item.amount) }
}`);
    const relational = lowerToRelational(application);
    const emitted = emitProviderSqlQuery("query.totals", { application, relational, pageLookahead: true }, postgres);
    expect(emitted).toContain("group by");
    expect(emitted).toContain("order by");
    expect(emitted).toContain("limit ($1 + 1)");
    expect(emitted).toContain("offset $2");
    expect(() => emitProviderSqlQuery("missing", { application, relational }, postgres)).toThrow("Unknown query missing");
    expect(() => emitProviderSqlQuery("query.totals", { application: { ...application, provider: undefined }, relational }, postgres)).toThrow("no provider expression IR");
    const withoutTable = { schemaVersion: 1, databases: [] } as RelationalIr;
    expect(() => emitProviderSqlQuery("query.totals", { application, relational: withoutTable }, postgres)).toThrow("outside the selected persistence boundary");

    const withoutLookahead = emitProviderSqlQuery("query.totals", { application, relational, pageLookahead: false }, postgres);
    expect(withoutLookahead).toContain("limit $1");
    const ascending = structuredClone(application);
    const ascendingQuery = ascending.nodes.find((node) => node.id === "query.totals");
    if (ascendingQuery?.kind !== "query") throw new Error("missing totals query");
    ascendingQuery.orderBy[0]!.direction = "ascending";
    expect(emitProviderSqlQuery("query.totals", { application: ascending, relational }, postgres)).toContain("order by \"item\".\"category\" asc");

    const missingBinding = structuredClone(application);
    missingBinding.provider!.expressions = missingBinding.provider!.expressions.filter((binding) => binding.location !== "groupBy.0");
    expect(() => emitProviderSqlQuery("query.totals", { application: missingBinding, relational }, postgres)).toThrow("no provider expression for groupBy.0");
  });

  it("enforces one-row limits and emits valid SQLite offset-only syntax", () => {
    const application = compile(`app PaginationSql
entity Item { name: string required }
persistence Main { stores Item consistency transactional }
query First: one<object { name: string }> { from Item as item limit 5 select { name: item.name } }
query ParamFirst(take: integer): one<object { name: string }> { from Item as item limit take select { name: item.name } }
query Skipped(offset: integer): many<object { name: string }> { from Item as item offset offset select { name: item.name } }
`);
    const relational = lowerToRelational(application);
    const first = emitProviderSqlQuery("query.first", { application, relational }, postgres);
    expect(first).toContain("limit greatest(least(5, 1), 0)");
    expect(first).not.toContain("limit 5");
    expect(emitProviderSqlQuery("query.param-first", { application, relational }, postgres))
      .toContain("limit greatest(least($1, 1), 0)");
    const sqliteParameterized = emitProviderSqlQuery("query.param-first", { application, relational }, sqlite);
    expect(sqliteParameterized).toContain("limit max(min(?1, 1), 0)");
    const database = new DatabaseSync(":memory:");
    try {
      database.exec("create table item (id text primary key, name text not null); insert into item values ('1', 'one'), ('2', 'two');");
      expect(database.prepare(sqliteParameterized).all(-1)).toHaveLength(0);
      expect(database.prepare(sqliteParameterized).all(5)).toHaveLength(1);
    } finally {
      database.close();
    }
    const skipped = emitProviderSqlQuery("query.skipped", { application, relational }, sqlite);
    expect(skipped).toContain("limit -1\noffset ?1");
  });

  it("emits chained many-to-one paths as nested correlated subqueries", () => {
    const application = compile(`app P
entity Org { name:string required }
entity Customer { name:string required }
entity Order { code:string required }
relation CustomerOrg { from Customer to Org as organization inverse customers cardinality manyToOne }
relation OrderCustomer { from Order to Customer as customer inverse orders cardinality manyToOne }
persistence Main {stores Org, Customer, Order consistency transactional}
query Q: many<object {org:optional<string>}> { from Order as order select {org:order.customer.organization.name} }
`);
    const relational = lowerToRelational(application);
    const emitted = emitProviderSqlQuery("query.q", { application, relational }, sqlite);
    expect(emitted).toContain('select "r_relation_customer_org"."name"');
    expect(emitted).toContain('select "r_relation_order_customer"."organization_id"');
    expect(emitted).not.toMatch(/\)\."organization_id"/);
    const database = new DatabaseSync(":memory:");
    try {
      database.exec(`
        create table org (id text primary key, name text not null);
        create table customer (id text primary key, name text not null, organization_id text);
        create table "order" (id text primary key, code text not null, customer_id text);
      `);
      expect(database.prepare(emitted).all()).toEqual([]);
    } finally {
      database.close();
    }
  });

  it("emits source-owned, target-owned, optional, and many-to-many traversal joins", () => {
    const application = compile(`app TraversalSql
entity Parent { name: string required }
entity Child { name: string required }
entity Tag { name: string required }
relation ChildParent { from Child to Parent as parent inverse children cardinality manyToOne }
relation ChildTags { from Child to Tag as tags inverse children cardinality manyToMany }
persistence Main { stores Parent, Child, Tag consistency transactional }
query ChildParentQuery { from Child as child traverse child.parent as relatedParent select { name: relatedParent.name } }
query ParentChildrenQuery { from Parent as parentRow traverse parentRow.children as relatedChild select { name: relatedChild.name } }
query ChildTagsQuery { from Child as child traverse child.tags as relatedTag optional select { name: relatedTag.name } }
query AllChildren: one<object { name: string }> { from Child as child select { name: child.name } }
`);
    const relational = lowerToRelational(application);
    expect(emitProviderSqlQuery("query.child-parent-query", { application, relational }, postgres)).toContain('join "parent" as "related_parent"');
    expect(emitProviderSqlQuery("query.parent-children-query", { application, relational }, postgres)).toContain('join "child" as "related_child"');
    const many = emitProviderSqlQuery("query.child-tags-query", { application, relational }, postgres);
    expect(many).toContain("left join");
    expect(many).toContain("child_tags");
    const noSelectionApplication = structuredClone(application);
    const allChildren = noSelectionApplication.nodes.find((node) => node.id === "query.all-children");
    if (allChildren?.kind === "query") allChildren.selections = [];
    const noSelections = emitProviderSqlQuery("query.all-children", { application: noSelectionApplication, relational }, postgres);
    expect(noSelections).toContain('select "child".*');
    expect(noSelections).toContain("limit 1");
  });
});
