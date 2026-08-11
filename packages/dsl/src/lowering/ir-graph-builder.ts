import type { Edge, Node } from "@slopmissle/ir";

export type DuplicateNodeHandler = (nodeId: string) => never;

/**
 * Preserves declaration order while centralizing canonical graph registration.
 * Semantic edge validation remains the responsibility of the IR analyzer.
 */
export class IrGraphBuilder {
  readonly nodes: Node[] = [];
  readonly edges: Edge[] = [];

  private readonly nodeIds = new Set<string>();

  constructor(private readonly onDuplicateNode: DuplicateNodeHandler) {}

  addNode(...nodes: Node[]): void {
    for (const node of nodes) {
      if (this.nodeIds.has(node.id)) this.onDuplicateNode(node.id);
      this.nodeIds.add(node.id);
      this.nodes.push(node);
    }
  }

  addEdge(...edges: Edge[]): void {
    this.edges.push(...edges);
  }
}
