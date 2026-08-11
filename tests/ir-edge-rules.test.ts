import { describe, expect, it } from "vitest";
import { analyze, applicationIrEdgeRules, canonicalNodeCatalog, edgeSchema, isApplicationIrEdgeAllowed, type ApplicationIr, type Edge, type NodeKind } from "@slopmissle/ir";

const edgeKinds = Object.keys(applicationIrEdgeRules) as Edge["kind"][];

describe("canonical IR edge rules", () => {
  it("defines nonempty endpoint rules for every one of the 66 edge kinds", () => {
    expect(edgeKinds).toHaveLength(66);
    expect(new Set(edgeKinds).size).toBe(66);
    const nodeKinds = Object.keys(canonicalNodeCatalog) as NodeKind[];
    const endpointMismatches: string[] = [];
    for (const kind of edgeKinds) {
      expect(applicationIrEdgeRules[kind].length, `${kind} has no valid endpoint pair`).toBeGreaterThan(0);
      expect(new Set(applicationIrEdgeRules[kind].map(([from, to]) => `${from}->${to}`)).size)
        .toBe(applicationIrEdgeRules[kind].length);
      for (const [from, to] of applicationIrEdgeRules[kind]) {
        expect(isApplicationIrEdgeAllowed(kind, from, to), `${kind} rejects ${from}->${to}`).toBe(true);
      }
      const declared = new Set(applicationIrEdgeRules[kind].map(([from, to]) => `${from}->${to}`));
      for (const from of nodeKinds) for (const to of nodeKinds) {
        if (isApplicationIrEdgeAllowed(kind, from, to) !== declared.has(`${from}->${to}`)) {
          endpointMismatches.push(`${kind}:${from}->${to}`);
        }
      }
    }
    expect(endpointMismatches).toEqual([]);
  });

  it("accepts every specialized edge payload and rejects malformed payloads", () => {
    const base = { from: "node.from", to: "node.to" };
    const specialized = [
      { ...base, kind: "assigns", value: { kind: "input", name: "value" } },
      { ...base, kind: "emits", payload: { value: { kind: "literal", value: 1 } } },
      { ...base, kind: "schedules", order: 0 },
      { ...base, kind: "places", region: "main" },
      { ...base, kind: "routes", name: "home", path: "/", order: 0 },
      { ...base, kind: "derivesFrom", field: "value" },
      { ...base, kind: "calls", operation: "run", arguments: [] },
      { ...base, kind: "bindsIntegration", configurationKey: "API_KEY" },
    ];
    specialized.forEach((edge) => expect(edgeSchema.parse(edge)).toMatchObject(edge));
    expect(edgeSchema.safeParse({ ...base, kind: "routes", name: "bad", path: "relative", order: -1 }).success).toBe(false);
    expect(edgeSchema.safeParse({ ...base, kind: "bindsIntegration", configurationKey: "bad-key" }).success).toBe(false);
  });

  it("reports valid, invalid, dangling, and duplicate edge diagnostics deterministically", () => {
    const ir = (fromKind: NodeKind, toKind: NodeKind, edge: Edge): ApplicationIr => ({
      schemaVersion: 1, root: "app.root",
      nodes: [
        { id: "app.root", kind: "application", name: "Root" },
        { id: edge.from, kind: fromKind, name: "From" },
        { id: edge.to, kind: toKind, name: "To" },
      ] as ApplicationIr["nodes"], edges: [edge],
      authorization: { schemaVersion: 1, defaultEffect: "deny", relationships: [], permissions: [], operations: [], visibilityPredicates: [] },
      authentication: null,
    });
    const contains = { kind: "contains", from: "node.from", to: "node.to" } as const;
    expect(analyze(ir("application", "entity", contains)).some((item) => item.code === "INVALID_EDGE")).toBe(false);
    expect(analyze(ir("entity", "application", contains))).toContainEqual({
      code: "INVALID_EDGE", message: "contains cannot connect entity to application", targetId: "node.from",
    });
    const dangling = { ...ir("application", "entity", contains), nodes: [{ id: "app.root", kind: "application", name: "Root" }] } as ApplicationIr;
    expect(analyze(dangling).filter((item) => item.code.startsWith("UNKNOWN_EDGE"))).toEqual([
      { code: "UNKNOWN_EDGE_SOURCE", message: "Unknown edge source: node.from", targetId: "node.from" },
      { code: "UNKNOWN_EDGE_TARGET", message: "Unknown edge target: node.to", targetId: "node.to" },
    ]);
    expect(analyze({ ...dangling, edges: [contains, contains] }).filter((item) => item.code === "DUPLICATE_EDGE"))
      .toEqual([{ code: "DUPLICATE_EDGE", message: "Duplicate contains edge from node.from to node.to", targetId: "node.from" }]);
  });
});
