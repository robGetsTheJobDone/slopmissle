/**
 * Adapter from the compiler's WorkspaceModel to the D3 graph shape, annotated
 * by the selected build target: declarations bound by that target's deployment
 * are highlighted, runtime adapters it does not bind are dimmed.
 */
import type { WorkspaceCategory, WorkspaceModel, WorkspaceTarget } from "@slopmissle/dsl";

export type GraphNodeState = "bound" | "dimmed" | "normal";

export interface GraphNode {
  /** Declaration id (`kind:Name`), or `app` for the application node. */
  id: string;
  stableId: string;
  name: string;
  kind: string;
  category: WorkspaceCategory;
  line: number;
  state: GraphNodeState;
}

export interface GraphEdge { id: string; source: string; target: string; kind: string; count: number }

export interface GrammarGraph {
  name: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  annotation: TargetAnnotation;
}

export interface TargetAnnotation {
  targetName: string | undefined;
  boundIds: Set<string>;
  dimmedIds: Set<string>;
}

const adapterKindPattern = /(Adapter|Provider)$/;

/** Declarations whose relevance depends on the selected target. */
export function isTargetScoped(kind: string): boolean {
  return kind === "target" || kind === "deployment" || kind === "integration" || adapterKindPattern.test(kind);
}

export function annotateForTarget(model: WorkspaceModel, targetName: string | undefined): TargetAnnotation {
  const target: WorkspaceTarget | undefined = model.targets.find((candidate) => candidate.name === targetName);
  const boundIds = new Set<string>();
  const dimmedIds = new Set<string>();
  if (!target) return { targetName: undefined, boundIds, dimmedIds };
  boundIds.add(target.id);
  for (const binding of target.bindings) boundIds.add(binding.adapterId);
  const outgoing = (from: string) => model.references.filter((reference) => reference.from === from).map((reference) => reference.to);
  for (const to of outgoing(target.id)) {
    boundIds.add(to);
    const declaration = model.declarations.find((candidate) => candidate.id === to);
    if (declaration?.kind === "deployment") for (const nested of outgoing(to)) boundIds.add(nested);
  }
  for (const declaration of model.declarations) {
    if (isTargetScoped(declaration.kind) && !boundIds.has(declaration.id)) dimmedIds.add(declaration.id);
  }
  return { targetName: target.name, boundIds, dimmedIds };
}

export function graphFromModel(model: WorkspaceModel, options: { targetName?: string | undefined; query?: string | undefined } = {}): GrammarGraph {
  const annotation = annotateForTarget(model, options.targetName);
  const query = (options.query ?? "").trim().toLowerCase();
  const appId = model.app ? `app:${model.app.name}` : undefined;
  const nodes: GraphNode[] = [];
  if (model.app && appId) nodes.push({ id: appId, stableId: model.app.stableId, name: model.app.name, kind: "app", category: "application", line: 1, state: "normal" });
  for (const declaration of model.declarations) {
    nodes.push({
      id: declaration.id,
      stableId: declaration.stableId,
      name: declaration.name,
      kind: declaration.extern ? `extern ${declaration.kind}` : declaration.kind,
      category: declaration.category,
      line: declaration.span.line,
      state: annotation.boundIds.has(declaration.id) ? "bound" : annotation.dimmedIds.has(declaration.id) ? "dimmed" : "normal",
    });
  }
  const visible = query ? nodes.filter((node) => node.name.toLowerCase().includes(query) || node.kind.toLowerCase().includes(query)) : nodes;
  const ids = new Set(visible.map((node) => node.id));
  const counts = new Map<string, GraphEdge>();
  for (const reference of model.references) {
    if (!ids.has(reference.from) || !ids.has(reference.to)) continue;
    const id = `${reference.from}|${reference.to}|${reference.kind}`;
    const existing = counts.get(id);
    if (existing) existing.count += 1;
    else counts.set(id, { id, source: reference.from, target: reference.to, kind: reference.kind, count: 1 });
  }
  const edges = [...counts.values()];
  if (appId && ids.has(appId) && !query) {
    for (const declaration of model.declarations) {
      if (declaration.category === "application" || model.references.some((reference) => reference.to === declaration.id)) continue;
      edges.push({ id: `${appId}|${declaration.id}|contains`, source: appId, target: declaration.id, kind: "contains", count: 1 });
    }
  }
  return { name: model.app?.name ?? "Slopmissle", nodes: visible, edges, annotation };
}

export function connectedIds(graph: Pick<GrammarGraph, "edges">, id: string | undefined): Set<string> {
  const connected = new Set<string>();
  if (!id) return connected;
  for (const edge of graph.edges) {
    if (edge.source === id) connected.add(edge.target);
    if (edge.target === id) connected.add(edge.source);
  }
  return connected;
}

export function graphSelectionState(node: GraphNode, selectedStableId: string | undefined, graph: GrammarGraph): { selected: boolean; muted: boolean } {
  const selectedNode = graph.nodes.find((candidate) => candidate.stableId === selectedStableId || candidate.id === selectedStableId);
  const selected = selectedNode?.id === node.id;
  const muted = Boolean(selectedNode && !selected && !connectedIds(graph, selectedNode.id).has(node.id));
  return { selected, muted };
}

export const graphNodeRadius = (category: WorkspaceCategory): number => category === "application" ? 12 : 8;
export const graphCoordinate = (value: number | undefined): number => value ?? 0;
