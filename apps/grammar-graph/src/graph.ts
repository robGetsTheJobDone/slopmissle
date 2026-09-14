/**
 * D3 force-directed application graph. The graph shape, target annotation, and
 * selection classes all come from `graph-model.ts`; this file only renders.
 */
import * as d3 from "d3";
import type { WorkspaceCategory } from "@slopmissle/dsl";
import { graphCoordinate, graphFromModel, graphNodeRadius, graphSelectionState, type GraphEdge, type GraphNode, type GrammarGraph } from "./graph-model.js";
import type { StudioStore } from "./store.js";

interface SimNode extends GraphNode, d3.SimulationNodeDatum {}
interface SimEdge extends Omit<GraphEdge, "source" | "target">, d3.SimulationLinkDatum<SimNode> { source: string | SimNode; target: string | SimNode }

export const categoryColors: Record<WorkspaceCategory, string> = {
  application: "#f59e0b",
  data: "#06b6d4",
  behavior: "#8b5cf6",
  interface: "#22c55e",
  security: "#f43f5e",
  runtime: "#64748b",
};

export interface GraphPanel { render(): void; dispose(): void }

export function mountGraph(store: StudioStore, svgElement: SVGSVGElement, elements: { search: HTMLInputElement; nodeCount: HTMLElement; edgeCount: HTMLElement; fit: HTMLElement }): GraphPanel {
  const svg = d3.select(svgElement);
  const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.08, 5]).on("zoom", (event) => root?.attr("transform", event.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  let simulation: d3.Simulation<SimNode, SimEdge> | undefined;
  let root: d3.Selection<SVGGElement, unknown, null, undefined> | undefined;
  let graph: GrammarGraph | undefined;

  function applySelection(): void {
    if (!graph) return;
    const current = graph;
    const selected = store.getState().selection.stableId;
    root?.selectAll<SVGGElement, SimNode>(".node")
      .classed("selected", (node) => graphSelectionState(node, selected, current).selected)
      .classed("muted", (node) => graphSelectionState(node, selected, current).muted);
  }

  function render(): void {
    const state = store.getState();
    simulation?.stop();
    svg.selectAll("g,defs").remove();
    graph = graphFromModel(state.model, { targetName: state.target, query: elements.search.value });
    const nodes: SimNode[] = graph.nodes.map((node) => ({ ...node }));
    const edges: SimEdge[] = graph.edges.map((edge) => ({ ...edge }));
    elements.nodeCount.textContent = String(nodes.length);
    elements.edgeCount.textContent = String(edges.length);
    const width = Math.max(600, svgElement.clientWidth);
    const height = Math.max(400, svgElement.clientHeight);
    svg.append("defs").append("marker").attr("id", "arrow").attr("viewBox", "0 -5 10 10").attr("refX", 18)
      .attr("markerWidth", 5).attr("markerHeight", 5).attr("orient", "auto").append("path").attr("d", "M0,-5L10,0L0,5");
    root = svg.append("g");
    const links = root.append("g").selectAll("line").data(edges).join("line").attr("class", "edge").attr("marker-end", "url(#arrow)");
    const groups = root.append("g").selectAll<SVGGElement, SimNode>("g").data(nodes).join("g")
      .attr("class", (node) => `node state-${node.state}`)
      .attr("data-stable-id", (node) => node.stableId)
      .attr("data-target-state", (node) => node.state)
      .on("click", (_event, node) => store.dispatch({ type: "select", stableId: node.stableId, origin: "graph" }));
    groups.append("circle").attr("r", (node) => graphNodeRadius(node.category)).attr("fill", (node) => categoryColors[node.category]);
    groups.append("text").attr("x", 12).attr("y", 4).text((node) => node.name);
    groups.call(d3.drag<SVGGElement, SimNode>()
      .on("start", (event, node) => { if (!event.active) simulation?.alphaTarget(0.2).restart(); node.fx = node.x; node.fy = node.y; })
      .on("drag", (event, node) => { node.fx = event.x; node.fy = event.y; })
      .on("end", (event, node) => { if (!event.active) simulation?.alphaTarget(0); node.fx = null; node.fy = null; }));
    simulation = d3.forceSimulation<SimNode, SimEdge>(nodes)
      .force("link", d3.forceLink<SimNode, SimEdge>(edges).id((node) => node.id).distance(70).strength(0.25))
      .force("charge", d3.forceManyBody().strength(-180))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide(25))
      .on("tick", () => {
        links.attr("x1", (edge) => graphCoordinate((edge.source as SimNode).x)).attr("y1", (edge) => graphCoordinate((edge.source as SimNode).y))
          .attr("x2", (edge) => graphCoordinate((edge.target as SimNode).x)).attr("y2", (edge) => graphCoordinate((edge.target as SimNode).y));
        groups.attr("transform", (node) => `translate(${graphCoordinate(node.x)},${graphCoordinate(node.y)})`);
      });
    applySelection();
  }

  const onSearch = () => render();
  const onFit = () => { void svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity); };
  elements.search.addEventListener("input", onSearch);
  elements.fit.addEventListener("click", onFit);
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.model !== previous.model || state.target !== previous.target) render();
    else if (state.selection !== previous.selection) applySelection();
  });

  render();
  return {
    render,
    dispose() {
      unsubscribe();
      elements.search.removeEventListener("input", onSearch);
      elements.fit.removeEventListener("click", onFit);
      simulation?.stop();
    },
  };
}
