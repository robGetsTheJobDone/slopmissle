import { describe, expect, it } from "vitest";
import {
  analyzeProviderCompatibility,
  inlineProviderFunctions,
  type ProviderExpression,
  type ProviderIr,
  type ProviderRequirement,
} from "@slopmissle/ir";

const integer = { kind: "primitive", name: "integer" } as const;
const boolean = { kind: "primitive", name: "boolean" } as const;
const literal = (value: number): ProviderExpression => ({ kind: "literal", value, valueType: integer });
const parameter = (ownerId: string, name = "value"): ProviderExpression => ({
  kind: "reference", target: { kind: "parameter", ownerId, name }, path: [], valueType: integer, origin: "parameter",
});
const native = (id: string, arguments_: ProviderExpression[] = []): ProviderExpression => ({
  kind: "call", target: { kind: "function", id, name: id, purity: "pure", determinism: "deterministic" }, arguments: arguments_, valueType: integer,
});
const external = (id = "extern.z"): ProviderExpression => ({
  kind: "call", target: { kind: "externFunction", id, name: id, purity: "pure", determinism: "deterministic" }, arguments: [], valueType: integer,
});
const provider = (): ProviderIr => ({ schemaVersion: 1, applicationId: "app.provider-mutation", functions: [], externFunctions: [], expressions: [], requirements: [] });
const requirements: ProviderRequirement[] = [
  "scalarArithmetic", "collectionProjection", "relationCollection", "elementWiseArithmetic", "scalarBroadcast", "aggregation",
  "conditionals", "objects", "lists", "nativeCalls", "externCalls", "recursion", "nullableProjection",
];

const wrappers = (child: ProviderExpression): Array<[string, ProviderExpression]> => [
  ["member", { kind: "member", object: child, member: "field", valueType: integer }],
  ["relation", { kind: "relation", source: child, relationId: "relation.r", property: "items", cardinality: "many", valueType: { kind: "list", item: integer } }],
  ["project", { kind: "project", collection: child, member: "field", nulls: "preserve", valueType: { kind: "list", item: integer } }],
  ["binary", { kind: "binary", operator: "+", left: child, right: literal(1), valueType: integer }],
  ["elementWise", { kind: "elementWise", operator: "+", left: child, right: literal(1), broadcasting: "rightScalar", lengthPolicy: "equal", valueType: integer }],
  ["unary", { kind: "unary", operator: "-", operand: child, mode: "scalar", valueType: integer }],
  ["aggregate", { kind: "aggregate", function: "sum", operand: child, empty: "zero", valueType: integer }],
  ["call", { kind: "call", target: { kind: "builtinFunction", name: "wrap" }, arguments: [child], valueType: integer }],
  ["conditional", { kind: "conditional", condition: child, whenTrue: literal(1), whenFalse: literal(0), valueType: integer }],
  ["object", { kind: "object", fields: [{ name: "field", value: child }], valueType: { kind: "object", fields: [{ name: "field", valueType: integer }] } }],
  ["list", { kind: "list", items: [child], valueType: { kind: "list", item: integer } }],
];

describe("provider compatibility mutation contracts", () => {
  it.each(wrappers(external()))("finds an extern call through an isolated %s wrapper", (_kind, expression) => {
    const ir = provider();
    ir.functions.push({
      id: "function.root", name: "Root", parameters: [], resultType: integer, body: expression,
      purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [],
    });
    const report = analyzeProviderCompatibility(ir, {
      name: "strict", requirements: new Set(requirements), externFunctions: new Set(), allowApplicationFallback: false,
    });
    expect(report).toEqual({
      provider: "strict", compatible: false, expressions: [],
      decisions: [{ functionId: "function.root", mode: "rejected", unsupportedRequirements: [], unboundExternFunctions: ["extern.z"] }],
    });
  });

  it("derives recursion from the body graph and terminates cyclic requirement/extern walks", () => {
    const ir = provider();
    ir.functions.push(
      { id: "function.a", name: "A", parameters: [], resultType: integer, body: native("function.b"), purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [] },
      { id: "function.b", name: "B", parameters: [], resultType: integer, body: { kind: "binary", operator: "+", left: native("function.a"), right: external("extern.cycle"), valueType: integer }, purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [] },
    );
    const report = analyzeProviderCompatibility(ir, {
      name: "cycle", requirements: new Set(["nativeCalls", "externCalls", "scalarArithmetic"]), externFunctions: new Set(), allowApplicationFallback: false,
    });
    expect(report).toEqual({
      provider: "cycle", compatible: false, expressions: [], decisions: [
        { functionId: "function.a", mode: "rejected", unsupportedRequirements: ["recursion"], unboundExternFunctions: ["extern.cycle"] },
        { functionId: "function.b", mode: "rejected", unsupportedRequirements: ["recursion"], unboundExternFunctions: ["extern.cycle"] },
      ],
    });
  });

  it("sorts externs, rejects unbound-only expressions, and requires every decision to be compatible", () => {
    const ir = provider();
    ir.functions.push({ id: "function.ok", name: "Ok", parameters: [], resultType: integer, body: literal(1), purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [] });
    ir.expressions.push(
      { ownerId: "query.ok", ownerKind: "query", location: "selection.ok", expression: literal(1), dependencies: [], requirements: [] },
      { ownerId: "query.bad", ownerKind: "query", location: "selection.bad", expression: { kind: "list", items: [external("extern.z"), external("extern.a")], valueType: { kind: "list", item: integer } }, dependencies: [], requirements: [] },
    );
    const report = analyzeProviderCompatibility(ir, {
      name: "mixed", requirements: new Set(["lists", "externCalls"]), externFunctions: new Set(), allowApplicationFallback: false,
    });
    expect(report).toEqual({
      provider: "mixed", compatible: false,
      decisions: [{ functionId: "function.ok", mode: "provider", unsupportedRequirements: [], unboundExternFunctions: [] }],
      expressions: [
        { ownerId: "query.ok", location: "selection.ok", mode: "provider", unsupportedRequirements: [], unboundExternFunctions: [] },
        { ownerId: "query.bad", location: "selection.bad", mode: "rejected", unsupportedRequirements: [], unboundExternFunctions: ["extern.a", "extern.z"] },
      ],
    });
  });

  it("sorts unbound extern functions for function decisions", () => {
    const ir = provider();
    ir.functions.push({
      id: "function.sorted", name: "Sorted", parameters: [], resultType: integer,
      body: { kind: "list", items: [external("extern.z"), external("extern.a")], valueType: { kind: "list", item: integer } },
      purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [],
    });
    expect(analyzeProviderCompatibility(ir, {
      name: "strict", requirements: new Set(["lists", "externCalls"]), externFunctions: new Set(), allowApplicationFallback: false,
    }).decisions).toEqual([
      { functionId: "function.sorted", mode: "rejected", unsupportedRequirements: [], unboundExternFunctions: ["extern.a", "extern.z"] },
    ]);
  });
});

describe("provider inlining mutation contracts", () => {
  it.each(wrappers(parameter("function.wrap")))("substitutes through an isolated %s wrapper", (_kind, body) => {
    const ir = provider();
    ir.functions.push({
      id: "function.wrap", name: "Wrap", parameters: [{ name: "value", valueType: integer }], resultType: integer, body,
      purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [],
    });
    const result = inlineProviderFunctions(ir, native("function.wrap", [literal(7)]));
    expect(JSON.stringify(result)).not.toContain('"kind":"parameter"');
    expect(JSON.stringify(result)).toContain('"value":7');
  });

  it("preserves non-function calls and references while recursively expanding their arguments", () => {
    const ir = provider();
    ir.functions.push({ id: "function.value", name: "Value", parameters: [], resultType: integer, body: literal(7), purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [] });
    const reference = parameter("foreign", "untouched");
    expect(inlineProviderFunctions(ir, reference)).toEqual(reference);
    expect(inlineProviderFunctions(ir, {
      kind: "call", target: { kind: "builtinFunction", name: "wrap" }, arguments: [native("function.value")], valueType: integer,
    })).toEqual({ kind: "call", target: { kind: "builtinFunction", name: "wrap" }, arguments: [literal(7)], valueType: integer });
  });

  it("does not substitute a non-parameter reference which shares the function owner and name", () => {
    const ir = provider();
    const local: ProviderExpression = {
      kind: "reference",
      target: { kind: "local", ownerId: "function.identity", name: "value" },
      path: [], valueType: integer, origin: "local",
    };
    ir.functions.push({
      id: "function.identity", name: "Identity", parameters: [{ name: "value", valueType: integer }], resultType: integer,
      body: local, purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [],
    });
    expect(inlineProviderFunctions(ir, native("function.identity", [literal(7)]))).toEqual(local);
  });

  it("does not confuse a legal function ID with internal initial stack state", () => {
    const ir = provider();
    ir.functions.push({ id: "Stryker was here", name: "Odd", parameters: [], resultType: integer, body: literal(7), purity: "pure", determinism: "deterministic", dependencies: [], recursiveGroup: [], requirements: [] });
    expect(inlineProviderFunctions(ir, native("Stryker was here"))).toEqual(literal(7));
  });
});
