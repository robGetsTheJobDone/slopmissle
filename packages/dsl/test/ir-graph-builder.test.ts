import { describe, expect, it } from "vitest";
import { IrGraphBuilder } from "../src/lowering/ir-graph-builder.js";

describe("IrGraphBuilder", () => {
  it("preserves registration order for nodes and edges", () => {
    const graph = new IrGraphBuilder((nodeId) => {
      throw new Error(`duplicate:${nodeId}`);
    });

    graph.addNode(
      { id: "app.test", kind: "application", name: "Test" },
      { id: "entity.record", kind: "entity", name: "Record" },
    );
    graph.addEdge({ kind: "contains", from: "app.test", to: "entity.record" });

    expect(graph.nodes.map((node) => node.id)).toEqual(["app.test", "entity.record"]);
    expect(graph.edges).toEqual([
      { kind: "contains", from: "app.test", to: "entity.record" },
    ]);
  });

  it("rejects duplicate node identities at registration", () => {
    const graph = new IrGraphBuilder((nodeId) => {
      throw new Error(`duplicate:${nodeId}`);
    });
    graph.addNode({ id: "entity.record", kind: "entity", name: "Record" });

    expect(() => graph.addNode({ id: "entity.record", kind: "entity", name: "Other" }))
      .toThrow("duplicate:entity.record");
  });
});
