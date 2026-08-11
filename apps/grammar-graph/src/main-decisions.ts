import type { CompileDiagnostic } from "./compiler-protocol.js";
import type { SemanticOperation } from "./semantic-operations.js";
import type { UiIr, UiNode } from "@slopmissle/ui";
import type { GrammarEdge, GrammarGraph, GrammarNode } from "./grammar-parser.js";

export interface PropertyEditorValues {
  name: string;
  direction: string;
  gap: string;
  style: string;
  variant: string;
  query: string;
  action: string;
  visibility: string;
  fieldName: string;
  fieldType: string;
}

export function propertyOperationSpecs(
  node: { name: string; source: string },
  values: PropertyEditorValues,
): Array<{ kind: SemanticOperation["kind"]; payload: Record<string, unknown> }> {
  const operations: Array<{ kind: SemanticOperation["kind"]; payload: Record<string, unknown> }> = [];
  if (values.name && values.name !== node.name) operations.push({ kind: "renameDeclaration", payload: { name: values.name } });
  if (values.direction) operations.push({ kind: "updateProperty", payload: { path: "renderTree.0.direction", value: values.direction } });
  if (values.gap) operations.push({ kind: "updateProperty", payload: { path: "renderTree.0.gap", value: values.gap } });
  if (values.style && !node.source.includes(`style "${values.style}"`)) operations.push({ kind: "applyDesignToken", payload: { token: values.style } });
  if (values.variant && !node.source.includes(`variant ${values.variant}`)) operations.push({ kind: "changeVariant", payload: { value: values.variant } });
  if (values.query && !node.source.includes(`data ${values.query}`)) operations.push({ kind: "bindQuery", payload: { property: "data", value: values.query } });
  if (values.action) operations.push({ kind: "bindAction", payload: { property: "action", value: values.action } });
  if (values.visibility && !node.source.includes(`requires ${values.visibility}`)) operations.push({ kind: "setVisibilityPermission", payload: { property: "requires", value: values.visibility } });
  if (values.fieldName && values.fieldType) operations.push({ kind: "addField", payload: { name: values.fieldName, type: values.fieldType } });
  return operations;
}

export function proposalPresentation(input: {
  operationCount: number;
  nodeDelta: number;
  edgeDelta: number;
  validation: "pending" | "passed" | "failed";
  diagnostics: readonly CompileDiagnostic[];
}): {
  operationCount: string;
  graphDiff: string;
  validation: string;
  statusClass: string;
  statusText: string;
  acceptDisabled: boolean;
} {
  const diagnosticText = input.diagnostics.map((item) => item.message).join(" · ");
  return {
    operationCount: `${input.operationCount} typed operation${input.operationCount === 1 ? "" : "s"}`,
    graphDiff: `Graph ${input.nodeDelta >= 0 ? "+" : ""}${input.nodeDelta} nodes · ${input.edgeDelta >= 0 ? "+" : ""}${input.edgeDelta} edges`,
    validation: input.validation === "pending"
      ? "Patch schema valid · compiling proposal…"
      : input.validation === "passed"
        ? "Compiler, UI IR, and renderer capabilities valid"
        : `Rejected · ${diagnosticText}`,
    statusClass: `ai-status ${input.validation === "passed" ? "status-ready" : input.validation === "failed" ? "status-error" : "status-working"}`,
    statusText: input.validation === "passed"
      ? "Proposal validated. Review and accept it below."
      : input.validation === "failed"
        ? diagnosticText
        : "Compiling proposal…",
    acceptDisabled: input.validation !== "passed",
  };
}

export function projectAiDiagnostics(diagnostics: readonly CompileDiagnostic[]): CompileDiagnostic[] {
  return diagnostics.map(({ code, message, line, column, targetId }) => ({
    code,
    message,
    ...(line === undefined ? {} : { line }),
    ...(column === undefined ? {} : { column }),
    ...(targetId === undefined ? {} : { targetId }),
  }));
}

export function repairedPlanLabels(model: string, summary: string, attempt: number): { status: string; title: string } {
  const repaired = attempt > 1 ? ` · repaired after ${attempt - 1} compiler pass${attempt === 2 ? "" : "es"}` : "";
  return {
    status: `${model} produced a compiler-valid plan${repaired}`,
    title: `${summary || "AI semantic proposal"}${attempt > 1 ? ` · compiler-repaired in ${attempt} attempts` : ""}`,
  };
}

export function flattenUiNodes(nodes: UiNode[], depth = 0): Array<{ node: UiNode; depth: number; id: string | undefined }> {
  const output: Array<{ node: UiNode; depth: number; id: string | undefined }> = [];
  for (const node of nodes) {
    const id = "identity" in node && typeof node.identity === "string"
      ? node.identity
      : "id" in node && typeof node.id === "string" ? node.id : undefined;
    output.push({ node, depth, id });
    for (const key of ["children", "alternate", "loading", "empty", "error", "fallback"] as const) {
      const value = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(value)) output.push(...flattenUiNodes(value as UiNode[], depth + 1));
    }
  }
  return output;
}

export function projectRenderableGraph(input: {
  graph: GrammarGraph;
  ui: UiIr | undefined;
  source: string;
  query: string;
}): { nodes: GrammarNode[]; edges: GrammarEdge[] } {
  const virtualNodes: GrammarNode[] = [];
  const virtualEdges: GrammarEdge[] = [];
  for (const surface of input.ui?.surfaces ?? []) for (const item of flattenUiNodes(surface.nodes)) {
    if (!item.id || input.graph.nodes.some((node) => node.stableId === item.id) || virtualNodes.some((node) => node.stableId === item.id)) continue;
    const sourceIndex = input.source.indexOf(`identity "${item.id}"`);
    const line = sourceIndex < 0 ? 1 : input.source.slice(0, sourceIndex).split("\n").length;
    virtualNodes.push({
      id: `ui:${item.id}`,
      stableId: item.id,
      name: item.id.split(".").at(-1)!,
      kind: item.node.kind,
      category: "interface",
      line,
      source: sourceIndex < 0 ? item.id : input.source.split("\n")[line - 1]!.trim(),
      body: "",
      sourceSpan: { start: Math.max(0, sourceIndex), end: Math.max(0, sourceIndex + item.id.length), line, column: 1 },
      propertyPaths: [],
    });
    virtualEdges.push({
      id: `${surface.id}|ui:${item.id}|renders`,
      source: input.graph.nodes.find((node) => node.stableId === surface.id)?.id ?? `ui:${surface.id}`,
      target: `ui:${item.id}`,
      kind: "renders",
      count: 1,
    });
  }
  const query = input.query.toLowerCase();
  const visible = [...input.graph.nodes, ...virtualNodes].filter((node) =>
    !query || node.name.toLowerCase().includes(query) || node.kind.toLowerCase().includes(query)
  );
  const ids = new Set(visible.map((node) => node.id));
  return {
    nodes: visible,
    edges: [...input.graph.edges, ...virtualEdges].filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
  };
}

export const graphNodeRadius = (category: GrammarNode["category"]): number => category === "application" ? 12 : 8;
export const graphCoordinate = (value: number | undefined): number => value ?? 0;

export function editableStableIdFor(
  graph: GrammarGraph,
  ui: UiIr | undefined,
  source: string,
  stableId: string | undefined,
): string | undefined {
  if (!stableId) return undefined;
  const direct = graph.nodes.find((candidate) => candidate.stableId === stableId || candidate.id === stableId);
  if (direct) return direct.stableId;
  if (source.includes(`identity "${stableId}"`)) return stableId;
  return ui?.surfaces
    .filter((surface) => stableId === surface.id || stableId.startsWith(`${surface.id}.`))
    .sort((left, right) => right.id.length - left.id.length)[0]?.id;
}

export function inspectorPresentation(node: GrammarNode | undefined, rawStableId: string | undefined): {
  empty: boolean;
  kind?: string;
  name?: string;
  location?: string;
  gap?: string;
  style?: string;
  variant?: string;
  query?: string;
  visibility?: string;
} {
  if (!node && rawStableId) return { empty: false, kind: "Render node", name: rawStableId, location: "Nested UI identity" };
  if (!node) return { empty: true };
  const ownedRenderNode = Boolean(rawStableId && rawStableId !== node.stableId);
  return {
    empty: false,
    kind: ownedRenderNode ? `Render node · ${node.kind} owner` : `${node.kind} · ${node.category}`,
    name: node.name,
    location: ownedRenderNode ? `${rawStableId} → ${node.stableId} · line ${node.line}` : `${node.stableId} · line ${node.line}`,
    gap: node.source.match(/\bgap\s+(\d+)/)?.[1] ?? "",
    style: node.source.match(/\bstyle\s+"([^"]+)"/)?.[1] ?? "",
    variant: node.source.match(/\bvariant\s+([\w-]+)/)?.[1] ?? "",
    query: node.source.match(/^\s*data\s+(\w+)/m)?.[1] ?? "",
    visibility: node.source.match(/^\s*requires\s+(\w+)/m)?.[1] ?? "",
  };
}

export function selectedSurfaceId(ui: UiIr | undefined, selected: string): string | undefined {
  if (ui?.surfaces.some((surface) => surface.id === selected)) return selected;
  return (ui?.surfaces.find((surface) => surface.kind === "view") ?? ui?.surfaces[0])?.id;
}

export function graphSelectionState(node: GrammarNode, selectedStableId: string | undefined, graph: GrammarGraph): { selected: boolean; muted: boolean } {
  const selected = node.stableId === selectedStableId;
  const connected = graph.edges.some((edge) =>
    (edge.source === node.id && graph.nodes.find((candidate) => candidate.id === edge.target)?.stableId === selectedStableId) ||
    (edge.target === node.id && graph.nodes.find((candidate) => candidate.id === edge.source)?.stableId === selectedStableId)
  );
  return { selected, muted: Boolean(selectedStableId && !selected && !connected) };
}

export function revealSelectionTarget(
  graph: GrammarGraph,
  source: string,
  selectedStableId: string | undefined,
  authoredStableId: string | undefined,
): { node?: GrammarNode; identityOffset?: number } | undefined {
  const node = graph.nodes.find((candidate) => candidate.stableId === authoredStableId || candidate.id === authoredStableId);
  if (node) return { node };
  if (!selectedStableId) return undefined;
  const identityOffset = source.indexOf(`identity "${selectedStableId}"`);
  return identityOffset < 0 ? undefined : { identityOffset };
}

export function connectedDeclarationIds(graph: GrammarGraph, selectedNode: GrammarNode | undefined): Set<string> {
  return new Set(graph.edges.flatMap((edge) =>
    !selectedNode || (edge.source !== selectedNode.id && edge.target !== selectedNode.id)
      ? []
      : [edge.source, edge.target]
  ));
}
