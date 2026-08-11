import { describe, expect, it } from "vitest";
import {
  applicationIrSchema,
  canonicalNodeCatalog,
  expressionSchema,
  edgeSchema,
  irIdSchema,
  nodeSchema,
  parseIr,
  parseSerializedIr,
  serializeIr,
  typeExpressionSchema,
  type Expression,
} from "@slopmissle/ir";
import { rawNodeFixtures } from "./fixtures/ir-node-fixtures.js";

const root = { id: "app.contract", kind: "application" as const, name: "Contract" };

describe("canonical IR schema contracts", () => {
  it("keeps every catalog node kind represented exactly once in the canonical union", () => {
    const schemaKinds = nodeSchema.options.map((option) => option.shape.kind.value);
    expect(schemaKinds).toHaveLength(73);
    expect(new Set(schemaKinds).size).toBe(73);
    expect([...schemaKinds].sort()).toEqual(Object.keys(canonicalNodeCatalog).sort());
    for (const option of nodeSchema.options) {
      const kind = option.shape.kind.value;
      const shell = option.safeParse({ id: `node.${kind}`, kind, name: kind });
      if (shell.success) expect(shell.data.kind).toBe(kind);
      expect(option.safeParse({ id: "", kind, name: kind }).success).toBe(false);
    }
  });

  it("parses a fully populated, semantically valid payload fixture for all 73 node kinds", () => {
    expect(Object.keys(rawNodeFixtures).sort()).toEqual(Object.keys(canonicalNodeCatalog).sort());
    for (const [kind, fixture] of Object.entries(rawNodeFixtures)) {
      const parsed = nodeSchema.safeParse(fixture);
      expect(parsed.success, parsed.success ? undefined : `${kind}: ${parsed.error.message}`).toBe(true);
      if (parsed.success) expect(parsed.data).toMatchObject({ kind, id: (fixture as { id: string }).id });
    }
    expect(nodeSchema.safeParse({ ...(rawNodeFixtures.function as Record<string, unknown>), description: "a production description" }).success).toBe(true);
  });

  it("applies manifest defaults and round-trips a deterministic canonical document", () => {
    const parsed = parseIr({ schemaVersion: 1, root: root.id, nodes: [root], edges: [] });
    expect(parsed).toMatchObject({
      authorization: { schemaVersion: 1, defaultEffect: "deny", relationships: [], permissions: [], operations: [], visibilityPredicates: [] },
      authentication: null,
    });
    expect(parseSerializedIr(serializeIr(parsed))).toEqual(parsed);
    expect(serializeIr({ ...parsed, nodes: [
      { id: "entity.z", kind: "entity", name: "Z" }, root, { id: "entity.a", kind: "entity", name: "A" },
    ] })).toContain('"id": "app.contract"');
  });

  it("rejects malformed versions, roots, IDs, JSON, and required document members", () => {
    for (const input of [
      { schemaVersion: 2, root: root.id, nodes: [root], edges: [] },
      { schemaVersion: 1, nodes: [root], edges: [] },
      { schemaVersion: 1, root: "", nodes: [root], edges: [] },
      { schemaVersion: 1, root: root.id, nodes: "nodes", edges: [] },
      { schemaVersion: 1, root: root.id, nodes: [root] },
      { schemaVersion: 1, root: root.id, nodes: [root], edges: [], invented: true },
    ]) expect(applicationIrSchema.safeParse(input).success).toBe(false);
    expect(() => parseSerializedIr("not json")).toThrow(SyntaxError);
    expect(nodeSchema.safeParse({ ...root, invented: true }).success).toBe(false);
    expect(edgeSchema.safeParse({ kind: "contains", from: root.id, to: "entity.item", invented: true }).success).toBe(false);
    expect(expressionSchema.safeParse({ kind: "literal", value: 1, invented: true }).success).toBe(false);
    expect(expressionSchema.safeParse({ kind: "path", root: "now", segments: [], target: { kind: "builtin", name: "now", invented: true } }).success).toBe(false);
    for (const value of ["", "Application", "app..x", "1app", "app_x", "app.X"]) {
      expect(irIdSchema.safeParse(value).success).toBe(false);
    }
    expect(irIdSchema.parse("app.valid-id.child2")).toBe("app.valid-id.child2");
  });

  it("rejects unknown fields at every advanced nested contract boundary", () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ["agent memory", { ...(rawNodeFixtures.agent as any), memory: { ...(rawNodeFixtures.agent as any).memory, invented: true } }],
      ["process transition", { ...(rawNodeFixtures.process as any), transitions: [{ ...(rawNodeFixtures.process as any).transitions[0], invented: true }] }],
      ["migration addition", { ...(rawNodeFixtures.migration as any), additions: [{ ...(rawNodeFixtures.migration as any).additions[0], invented: true }] }],
      ["semantic statement", { ...(rawNodeFixtures.semanticTest as any), statements: [{ ...(rawNodeFixtures.semanticTest as any).statements[0], invented: true }] }],
      ["observe metric", { ...(rawNodeFixtures.observe as any), metrics: [{ ...(rawNodeFixtures.observe as any).metrics[0], invented: true }] }],
      ["observe alert duration", { ...(rawNodeFixtures.observe as any), alert: { metric: "requests", operator: ">", value: 1, for: { value: 1, unit: "minutes", invented: true } } }],
      ["consent field", { ...(rawNodeFixtures.consent as any), fields: [{ ...(rawNodeFixtures.consent as any).fields[0], invented: true }] }],
    ];
    for (const [label, value] of cases) expect(nodeSchema.safeParse(value).success, label).toBe(false);
  });
});

describe("recursive type and expression algebra", () => {
  it("accepts every recursive TypeExpression variant and rejects malformed unions/IDs", () => {
    const primitive = { kind: "primitive" as const, name: "string" as const };
    const variants = [
      primitive,
      { kind: "literal", value: null },
      { kind: "named", typeId: "type.name" },
      { kind: "optional", value: primitive },
      { kind: "list", item: { kind: "optional", value: primitive } },
      { kind: "reference", entityId: "entity.item" },
      { kind: "object", fields: [{ name: "items", valueType: { kind: "list", item: primitive } }] },
      { kind: "union", members: [primitive, { kind: "literal", value: null }] },
    ];
    variants.forEach((variant) => expect(typeExpressionSchema.parse(variant)).toEqual(variant));
    expect(typeExpressionSchema.safeParse({ kind: "union", members: [primitive] }).success).toBe(false);
    expect(typeExpressionSchema.safeParse({ kind: "reference", entityId: "Bad" }).success).toBe(false);
  });

  it("accepts every Expression/reference/callable variant recursively", () => {
    const literal = (value: string | number | boolean | null): Expression => ({ kind: "literal", value });
    const targets = [
      { kind: "parameter", name: "p", ownerId: "query.q" },
      { kind: "local", name: "l", ownerId: "mutation.m" },
      { kind: "queryAlias", name: "row", queryId: "query.q", entityId: "entity.e" },
      { kind: "state", name: "state", stateId: "state.s" },
      { kind: "prop", name: "prop", componentId: "component.c" },
      { kind: "session", name: "session", sessionStateId: "session.s" },
      { kind: "builtin", name: "now" },
    ] as const;
    for (const target of targets) {
      expect(expressionSchema.parse({ kind: "path", root: target.name, segments: ["value"], target }))
        .toMatchObject({ target });
    }
    const callees = [
      { kind: "function", id: "function.f", name: "F" },
      { kind: "externFunction", id: "extern-function.f", name: "F" },
      { kind: "builtinFunction", name: "now" },
    ] as const;
    const recursive: Expression = {
      kind: "conditional",
      condition: { kind: "binary", operator: "and", left: literal(true), right: { kind: "unary", operator: "not", operand: literal(false) } },
      whenTrue: { kind: "object", fields: callees.map((callee, index) => ({ name: `call${index}`, value: { kind: "call", callee, arguments: [literal(index)] } })) },
      whenFalse: { kind: "list", items: [{ kind: "aggregate", function: "count", operand: literal(1) }] },
    };
    expect(expressionSchema.parse(recursive)).toEqual(recursive);
    const mismatchedRoot = expressionSchema.safeParse({ kind: "path", root: "wrong", segments: [], target: targets[0] });
    expect(mismatchedRoot.success).toBe(false);
    if (!mismatchedRoot.success) expect(mismatchedRoot.error.issues).toEqual([{
      code: "custom",
      path: ["target", "name"],
      message: "Reference target name must match the source root",
    }]);
    expect(expressionSchema.safeParse({ kind: "path", root: "p", segments: [], target: { kind: "parameter", name: "p", ownerId: "Bad" } }).success).toBe(false);
    expect(expressionSchema.safeParse({ kind: "call", callee: { kind: "function", id: "Bad", name: "Bad" }, arguments: [] }).success).toBe(false);
    expect(expressionSchema.safeParse({ kind: "binary", operator: "invented", left: literal(1), right: literal(2) }).success).toBe(false);
    for (const operator of ["or", "and", "==", "!=", "<", "<=", ">", ">=", "contains", "has", "append", "+", "-", "*", "/"] as const) {
      expect(expressionSchema.parse({ kind: "binary", operator, left: literal(1), right: literal(2) })).toMatchObject({ operator });
    }
    for (const aggregate of ["count", "sum", "average", "minimum", "maximum"] as const) {
      expect(expressionSchema.parse({ kind: "aggregate", function: aggregate, operand: literal(1) })).toMatchObject({ function: aggregate });
    }
  });
});
