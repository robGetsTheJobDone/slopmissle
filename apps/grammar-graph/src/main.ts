import * as d3 from "d3";
import * as monaco from "./monaco-platform.js";
import type { UiIr } from "@slopmissle/ui";
import { parseSlopmissleApplication } from "./slopmissle-parser.js";
import type { GrammarEdge, GrammarGraph, GrammarNode } from "./grammar-parser.js";
import { applySemanticOperations, SemanticHistory, SemanticOperationError, type SemanticOperation } from "./semantic-operations.js";
import { matchesCompileResponse, type CompileResponse } from "./compiler-protocol.js";
import { connectedDeclarationIds, editableStableIdFor, flattenUiNodes, graphCoordinate, graphNodeRadius, graphSelectionState, inspectorPresentation, projectAiDiagnostics, projectRenderableGraph, propertyOperationSpecs, proposalPresentation, repairedPlanLabels, revealSelectionTarget, selectedSurfaceId } from "./main-decisions.js";

self.MonacoEnvironment = { getWorker: () => new Worker("./monaco-worker.js", { type: "module" }) };

interface SimNode extends GrammarNode, d3.SimulationNodeDatum {}
interface SimEdge extends Omit<GrammarEdge, "source" | "target">, d3.SimulationLinkDatum<SimNode> { source: string | SimNode; target: string | SimNode }
interface Proposal { title: string; origin: "visual" | "ai"; validationRequestId: number; operations: SemanticOperation[]; before: string; after: string; graphBefore: GrammarGraph; graphAfter: GrammarGraph; validation: "pending" | "passed" | "failed"; diagnostics: CompileResponse["diagnostics"]; previewUi?: UiIr }
interface AiPlan { model: string; summary: string; assumptions: string[]; operations: SemanticOperation[] }
interface AiFeedback { attempt: number; previousPlan?: AiPlan; candidateSource?: string; diagnostics: CompileResponse["diagnostics"] }

const el = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const previewOrigin = window.location.origin;
const sampleFixtures = {
  data: { items: [
    { id: "rest-1", name: "Northstar Bistro", active: true, capacity: 48, city: "São Paulo", status: "open", applicantName: "Alex Morgan", email: "alex@example.com", planName: "Resident", submittedAt: new Date().toISOString() },
    { id: "rest-2", name: "Garden Room", active: false, capacity: 28, city: "Rio de Janeiro", status: "pending", applicantName: "Sam Rivera", email: "sam@example.com", planName: "Founding Household", submittedAt: new Date().toISOString() },
  ], total: 2 },
  session: { principal: { id: "preview-user", roles: ["RestaurantAdmin", "ClubAdministrator"], ownership: "owner", tenantId: "preview-tenant" } },
  state: {},
};
const colors: Record<string, string> = { application: "#f59e0b", data: "#06b6d4", behavior: "#8b5cf6", interface: "#22c55e", security: "#f43f5e", runtime: "#64748b" };

let fileName = "restaurant/app.slop";
let history = new SemanticHistory("");
let graph: GrammarGraph = { name: "Slopmissle", nodes: [], edges: [] };
let ui: UiIr | undefined;
let selectedStableId: string | undefined;
let compileRequest = 0;
let latestCompiledRequest = 0;
let compileTimer: number | undefined;
let proposal: Proposal | undefined;
let simulation: d3.Simulation<SimNode, SimEdge> | undefined;
let graphRoot: d3.Selection<SVGGElement, unknown, null, undefined> | undefined;
let audit: Array<{ time: Date; title: string; origin: string; operations: SemanticOperation[] }> = [];

const editor = monaco.editor.create(el("source-editor"), {
  value: "", language: "slopmissle", theme: "vs-dark", automaticLayout: true, minimap: { enabled: false },
  fontSize: 12, lineHeight: 19, wordWrap: "on", scrollBeyondLastLine: false, padding: { top: 12 },
});
monaco.languages.register({ id: "slopmissle" });
monaco.languages.setMonarchTokensProvider("slopmissle", {
  tokenizer: { root: [
    [/\b(app|entity|type|query|mutation|action|component|view|designToken|identity|role|permission|operation|deployment|stack|grid|text|button|repeat|when|form|field|navigation|shellLayout)\b/, "keyword"],
    [/"(?:[^"\\]|\\.)*"/, "string"], [/\b\d+(?:\.\d+)?\b/, "number"], [/\/\/.*$/, "comment"], [/[A-Z][\w$]*/, "type.identifier"],
  ] },
});
const languageKeywords = ["app", "entity", "query", "mutation", "action", "component", "view", "stack", "grid", "text", "button", "repeat", "when", "designToken", "permission", "operation", "deployment"];
monaco.languages.registerCompletionItemProvider("slopmissle", {
  provideCompletionItems: (model, position) => {
    const word = model.getWordUntilPosition(position); const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
    return { suggestions: [
      ...languageKeywords.map((keyword) => ({ label: keyword, kind: monaco.languages.CompletionItemKind.Keyword, insertText: keyword, range })),
      ...graph.nodes.map((node) => ({ label: node.name, detail: `${node.kind} · ${node.stableId}`, kind: monaco.languages.CompletionItemKind.Reference, insertText: node.name, range })),
    ] };
  },
});
monaco.languages.registerHoverProvider("slopmissle", {
  provideHover: (model, position) => {
    const word = model.getWordAtPosition(position)?.word; const node = graph.nodes.find((candidate) => candidate.name === word);
    return node ? { contents: [{ value: `**${node.kind} ${node.name}**` }, { value: `Stable ID: \`${node.stableId}\`  \nLine ${node.line}` }] } : null;
  },
});
monaco.languages.registerDefinitionProvider("slopmissle", {
  provideDefinition: (model, position) => {
    const word = model.getWordAtPosition(position)?.word; const node = graph.nodes.find((candidate) => candidate.name === word); if (!node) return null;
    const start = model.getPositionAt(node.sourceSpan.start); const end = model.getPositionAt(node.sourceSpan.start + node.name.length);
    return { uri: model.uri, range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column) };
  },
});
monaco.languages.registerReferenceProvider("slopmissle", {
  provideReferences: (model, position) => {
    const word = model.getWordAtPosition(position)?.word; if (!word) return [];
    const matches: monaco.languages.Location[] = []; const pattern = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
    for (const match of model.getValue().matchAll(pattern)) { const start = model.getPositionAt(match.index!); const end = model.getPositionAt(match.index! + word.length); matches.push({ uri: model.uri, range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column) }); }
    return matches;
  },
});
monaco.languages.registerDocumentFormattingEditProvider("slopmissle", {
  provideDocumentFormattingEdits: (model) => [{ range: model.getFullModelRange(), text: `${model.getLinesContent().map((line) => line.replace(/\s+$/, "")).join("\n").trimEnd()}\n` }],
});
monaco.languages.registerCodeActionProvider("slopmissle", {
  provideCodeActions: (_model, range, context) => ({
    actions: context.markers.map((marker) => ({ title: `Go to ${marker.message.split(":")[0]}`, kind: "quickfix", command: { id: "editor.action.marker.next", title: "Next diagnostic" }, diagnostics: [marker] })),
    dispose: () => undefined,
  }),
});

const worker = new Worker("./compiler-worker.js", { type: "module" });
const aiValidationRequests = new Map<number, (result: CompileResponse) => void>();
worker.addEventListener("message", (event: MessageEvent<CompileResponse & { kind: string }>) => {
  const result = event.data;
  if (!result || typeof result !== "object") return;
  if (result.kind === "protocol-error") {
    renderDiagnostics(result.diagnostics);
    el("compile-status").textContent = "Protocol error";
    return;
  }
  if (result.kind === "compiled" && result.purpose === "ai-validation") {
    const resolve = aiValidationRequests.get(result.requestId);
    if (resolve) { aiValidationRequests.delete(result.requestId); resolve(result); }
    return;
  }
  if (result.kind === "compiled" && result.purpose === "proposal") {
    if (!proposal || !matchesCompileResponse(result, { requestId: proposal.validationRequestId, sourceVersion: history.version, purpose: "proposal" })) return;
    proposal.validation = result.diagnostics.length ? "failed" : "passed";
    proposal.diagnostics = result.diagnostics;
    if (result.ui) proposal.previewUi = result.ui; else delete proposal.previewUi;
    renderProposal();
    return;
  }
  if (result.kind !== "compiled" || result.requestId < latestCompiledRequest || result.sourceVersion !== history.version) return;
  latestCompiledRequest = result.requestId;
  graph = result.graph;
  ui = result.ui;
  renderDiagnostics(result.diagnostics);
  renderGraph();
  renderCanvas();
  renderSurfaceOptions();
  sendPreviewUpdate();
  const status = el("compile-status");
  status.textContent = result.diagnostics.length ? "Has errors" : "Compiled";
  status.className = `status ${result.diagnostics.length ? "status-error" : "status-ready"}`;
  el("file-summary").textContent = `${fileName} · ${graph.nodes.length} declarations · ${graph.edges.length} connections`;
});

function scheduleCompile(): void {
  window.clearTimeout(compileTimer);
  el("compile-status").textContent = "Compiling";
  el("compile-status").className = "status status-working";
  compileTimer = window.setTimeout(() => worker.postMessage({ kind: "compile", purpose: "editor", requestId: ++compileRequest, source: history.source, sourceVersion: history.version }), 180);
  el("source-version").textContent = `v${history.version}`;
  el<HTMLButtonElement>("undo-button").disabled = !history.canUndo;
  el<HTMLButtonElement>("redo-button").disabled = !history.canRedo;
}

function validateAiCandidate(source: string, sourceVersion: number): Promise<CompileResponse> {
  const requestId = ++compileRequest;
  return new Promise((resolve) => {
    aiValidationRequests.set(requestId, resolve);
    worker.postMessage({ kind: "compile", purpose: "ai-validation", requestId, source, sourceVersion });
  });
}

function setSource(source: string, version: number, preservePosition = false): void {
  history.source = source;
  history.version = version;
  if (editor.getValue() !== source) {
    const position = editor.getPosition();
    editor.setValue(source);
    if (preservePosition && position) editor.setPosition(position);
  }
  graph = parseSlopmissleApplication(source);
  scheduleCompile();
}

let internalEditorUpdate = false;
editor.onDidChangeModelContent(() => {
  if (internalEditorUpdate) return;
  history = new SemanticHistory(editor.getValue(), history.version + 1);
  graph = parseSlopmissleApplication(history.source);
  scheduleCompile();
});
editor.onDidChangeCursorPosition((event) => {
  const offset = editor.getModel()?.getOffsetAt(event.position) ?? 0;
  const line = editor.getModel()?.getLineContent(event.position.lineNumber) ?? "";
  const renderIdentity = line.match(/\bidentity\s+"([^"]+)"/)?.[1];
  if (renderIdentity) { if (renderIdentity !== selectedStableId) selectStableId(renderIdentity, "source"); return; }
  const node = graph.nodes.find((candidate) => offset >= candidate.sourceSpan.start && offset <= candidate.sourceSpan.end);
  if (node && node.stableId !== selectedStableId) selectStableId(node.stableId, "source");
});

function renderDiagnostics(diagnostics: CompileResponse["diagnostics"]): void {
  el("diagnostic-count").textContent = String(diagnostics.length);
  const list = el("diagnostic-list"); list.replaceChildren();
  const markers: monaco.editor.IMarkerData[] = diagnostics.map((diagnostic) => ({
    severity: monaco.MarkerSeverity.Error,
    message: `${diagnostic.code}: ${diagnostic.message}`,
    startLineNumber: diagnostic.line ?? 1, startColumn: diagnostic.column ?? 1,
    endLineNumber: diagnostic.line ?? 1, endColumn: (diagnostic.column ?? 1) + 1,
  }));
  monaco.editor.setModelMarkers(editor.getModel()!, "slopmissle-compiler", markers);
  if (!diagnostics.length) { list.innerHTML = '<p class="muted">No compiler diagnostics.</p>'; return; }
  for (const diagnostic of diagnostics) {
    const button = document.createElement("button"); button.className = "diagnostic-item";
    button.textContent = `${diagnostic.code} · ${diagnostic.message}`;
    button.onclick = () => { if (diagnostic.line) editor.setPosition({ lineNumber: diagnostic.line, column: diagnostic.column ?? 1 }); editor.focus(); };
    list.append(button);
  }
}

function selectStableId(stableId: string | undefined, origin: string): void {
  selectedStableId = stableId;
  const node = graph.nodes.find((candidate) => candidate.stableId === stableId || candidate.id === stableId);
  updateInspector(node, stableId);
  applyGraphSelection();
  document.querySelectorAll("[data-stable-id]").forEach((item) => item.classList.toggle("selected", (item as HTMLElement).dataset.stableId === stableId));
  if (origin !== "preview") el<HTMLIFrameElement>("react-preview").contentWindow?.postMessage({ protocol: 1, source: "slopmissle-editor", kind: "select", stableId }, previewOrigin);
}

function editableStableId(stableId = selectedStableId): string | undefined {
  return editableStableIdFor(graph, ui, history.source, stableId);
}

function revealNode(node?: GrammarNode): void {
  if (!node) return;
  const model = editor.getModel()!;
  const start = model.getPositionAt(node.sourceSpan.start);
  const end = model.getPositionAt(node.sourceSpan.end);
  editor.setSelection({ startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column });
  editor.revealLineInCenter(start.lineNumber); editor.focus();
}

function revealSelection(): void {
  const authored = editableStableId();
  const target = revealSelectionTarget(graph, history.source, selectedStableId, authored);
  if (!target) return;
  if (target.node) { revealNode(target.node); return; }
  const model = editor.getModel()!; const position = model.getPositionAt(target.identityOffset!);
  editor.setPosition(position); editor.revealLineInCenter(position.lineNumber); editor.focus();
}

function updateInspector(node?: GrammarNode, rawStableId?: string): void {
  if (!node && rawStableId) {
    const authored = editableStableId(rawStableId);
    node = graph.nodes.find((candidate) => candidate.stableId === authored || candidate.id === authored);
  }
  const presentation = inspectorPresentation(node, rawStableId);
  el<HTMLElement>("empty-inspector").hidden = !presentation.empty;
  el<HTMLElement>("node-inspector").hidden = presentation.empty;
  if (presentation.empty) return;
  el("selected-kind").textContent = presentation.kind!;
  el("selected-name").textContent = presentation.name!;
  el("selected-location").textContent = presentation.location!;
  if (!node) return;
  el<HTMLInputElement>("property-name").value = node.name;
  el<HTMLInputElement>("property-gap").value = presentation.gap!;
  el<HTMLInputElement>("property-style").value = presentation.style!;
  el<HTMLInputElement>("property-variant").value = presentation.variant!;
  el<HTMLInputElement>("property-query").value = presentation.query!;
  el<HTMLInputElement>("property-action").value = "";
  el<HTMLInputElement>("property-visibility").value = presentation.visibility!;
  const connections = el("connection-list"); connections.replaceChildren();
  for (const edge of graph.edges.filter((item) => item.source === node.id || item.target === node.id)) {
    const target = graph.nodes.find((candidate) => candidate.id === (edge.source === node.id ? edge.target : edge.source));
    if (!target) continue;
    const button = document.createElement("button"); button.className = "connection-item"; button.textContent = `${edge.source === node.id ? "→" : "←"} ${target.name} · ${edge.kind}`; button.onclick = () => selectStableId(target.stableId, "inspector"); connections.append(button);
  }
}

const svg = d3.select(el<SVGSVGElement>("graph"));
const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([.08, 5]).on("zoom", (event) => graphRoot?.attr("transform", event.transform));
svg.call(zoom).on("dblclick.zoom", null);

function renderGraph(): void {
  simulation?.stop(); svg.selectAll("g,defs").remove();
  const query = el<HTMLInputElement>("graph-search").value.toLowerCase();
  const projected = projectRenderableGraph({ graph, ui, source: history.source, query });
  const nodes: SimNode[] = projected.nodes.map((node) => ({ ...node }));
  const edges: SimEdge[] = projected.edges.map((edge) => ({ ...edge }));
  el("node-count").textContent = String(nodes.length); el("edge-count").textContent = String(edges.length);
  const width = Math.max(600, el<SVGSVGElement>("graph").clientWidth), height = Math.max(400, el<SVGSVGElement>("graph").clientHeight);
  const defs = svg.append("defs"); defs.append("marker").attr("id", "arrow").attr("viewBox", "0 -5 10 10").attr("refX", 18).attr("markerWidth", 5).attr("markerHeight", 5).attr("orient", "auto").append("path").attr("d", "M0,-5L10,0L0,5");
  graphRoot = svg.append("g");
  const links = graphRoot.append("g").selectAll("line").data(edges).join("line").attr("class", "edge").attr("marker-end", "url(#arrow)");
  const groups = graphRoot.append("g").selectAll<SVGGElement, SimNode>("g").data(nodes).join("g").attr("class", "node").attr("data-stable-id", (node) => node.stableId).on("click", (_event, node) => selectStableId(node.stableId, "graph"));
  groups.append("circle").attr("r", (node) => graphNodeRadius(node.category)).attr("fill", (node) => colors[node.category] ?? colors.runtime!);
  groups.append("text").attr("x", 12).attr("y", 4).text((node) => node.name);
  groups.call(d3.drag<SVGGElement, SimNode>().on("start", (event, node) => { if (!event.active) simulation?.alphaTarget(.2).restart(); node.fx = node.x; node.fy = node.y; }).on("drag", (event, node) => { node.fx = event.x; node.fy = event.y; }).on("end", (event, node) => { if (!event.active) simulation?.alphaTarget(0); node.fx = null; node.fy = null; }));
  simulation = d3.forceSimulation<SimNode, SimEdge>(nodes).force("link", d3.forceLink<SimNode, SimEdge>(edges).id((node) => node.id).distance(70).strength(.25)).force("charge", d3.forceManyBody().strength(-180)).force("center", d3.forceCenter(width / 2, height / 2)).force("collision", d3.forceCollide(25)).on("tick", () => {
    links.attr("x1", (edge) => graphCoordinate((edge.source as SimNode).x)).attr("y1", (edge) => graphCoordinate((edge.source as SimNode).y)).attr("x2", (edge) => graphCoordinate((edge.target as SimNode).x)).attr("y2", (edge) => graphCoordinate((edge.target as SimNode).y));
    groups.attr("transform", (node) => `translate(${graphCoordinate(node.x)},${graphCoordinate(node.y)})`);
  });
  applyGraphSelection();
}

function applyGraphSelection(): void {
  graphRoot?.selectAll<SVGGElement, SimNode>(".node")
    .classed("selected", (node) => graphSelectionState(node, selectedStableId, graph).selected)
    .classed("muted", (node) => graphSelectionState(node, selectedStableId, graph).muted);
}

function renderCanvas(): void {
  const canvas = el("visual-canvas"); canvas.replaceChildren();
  if (!ui?.surfaces.length) { canvas.innerHTML = '<div class="canvas-empty"><span>◇</span><h2>No interface IR</h2><p>Add a component or view to begin visually editing.</p></div>'; return; }
  for (const surface of ui.surfaces) {
    const card = document.createElement("article"); card.className = "surface-card"; card.dataset.stableId = surface.id;
    const heading = document.createElement("header"); heading.innerHTML = `<span>${surface.kind}</span><strong>${surface.name}</strong><small>${surface.id}</small>`; card.append(heading);
    const tree = document.createElement("div"); tree.className = "component-tree";
    for (const item of flattenUiNodes(surface.nodes)) {
      const row = document.createElement("button"); row.style.paddingLeft = `${12 + item.depth * 16}px`; row.dataset.stableId = item.id ?? surface.id; row.draggable = Boolean(item.id); row.innerHTML = `<span>${item.node.kind}</span><small>${item.id ?? "derived node"}</small>`; row.onclick = () => selectStableId(row.dataset.stableId, "canvas");
      row.ondragstart = (event) => event.dataTransfer?.setData("text/slopmissle-stable-id", row.dataset.stableId ?? "");
      row.ondragover = (event) => event.preventDefault();
      row.ondrop = (event) => { event.preventDefault(); const moved = event.dataTransfer?.getData("text/slopmissle-stable-id"); if (moved && moved !== row.dataset.stableId) propose("Reorder render node", "visual", [operation("moveToSlot", { beforeStableId: row.dataset.stableId }, moved)]); };
      tree.append(row);
    }
    card.append(tree); card.onclick = (event) => { if (event.target === card || event.target === heading) selectStableId(surface.id, "canvas"); }; canvas.append(card);
  }
}

function renderSurfaceOptions(): void {
  const select = el<HTMLSelectElement>("preview-component"); const selected = select.value; select.replaceChildren();
  for (const surface of ui?.surfaces ?? []) { const option = document.createElement("option"); option.value = surface.id; option.textContent = `${surface.kind} · ${surface.name}`; select.append(option); }
  const next = selectedSurfaceId(ui, selected);
  if (next) select.value = next;
}

function currentFixtures(): Record<string, unknown> {
  const role = el<HTMLSelectElement>("preview-role").value;
  if (role === "anonymous") return { ...sampleFixtures, session: {} };
  return { ...sampleFixtures, session: { principal: { ...(sampleFixtures.session.principal), ownership: role, roles: role === "owner" ? ["RestaurantAdmin", "ClubAdministrator"] : ["ClubMember"] } } };
}

function sendPreviewUpdate(): void {
  if (!ui) return;
  el<HTMLIFrameElement>("react-preview").contentWindow?.postMessage({ protocol: 1, source: "slopmissle-editor", kind: "update", ui, surfaceId: el<HTMLSelectElement>("preview-component").value, fixtures: currentFixtures(), state: el<HTMLSelectElement>("preview-state").value, mode: el<HTMLSelectElement>("preview-mode").value, selectedId: selectedStableId, revision: history.version }, previewOrigin);
}

function sendComparisonPreviews(): void {
  const message = (value: UiIr | undefined) => value ? { protocol: 1, source: "slopmissle-editor", kind: "update", ui: value, surfaceId: el<HTMLSelectElement>("preview-component").value, fixtures: currentFixtures(), state: el<HTMLSelectElement>("preview-state").value, mode: el<HTMLSelectElement>("preview-mode").value, selectedId: selectedStableId, revision: history.version } : undefined;
  const before = message(ui); const after = message(proposal?.previewUi);
  if (before) el<HTMLIFrameElement>("proposal-before-preview").contentWindow?.postMessage(before, previewOrigin);
  if (after) el<HTMLIFrameElement>("proposal-after-preview").contentWindow?.postMessage(after, previewOrigin);
}

function operation(kind: SemanticOperation["kind"], payload: Record<string, unknown>, target = editableStableId() ?? "app:Slopmissle"): SemanticOperation {
  return { operationId: crypto.randomUUID(), kind, targetStableId: target, expectedSourceVersion: history.version, payload };
}

function propose(title: string, origin: Proposal["origin"], operations: SemanticOperation[]): void {
  const aiStatus = el<HTMLElement>("ai-status");
  aiStatus.hidden = false; aiStatus.className = "ai-status status-working"; aiStatus.textContent = "Building and validating semantic proposal…";
  try {
    const result = applySemanticOperations(history.source, history.version, operations);
    const validationRequestId = ++compileRequest;
    proposal = { title, origin, validationRequestId, operations, before: history.source, after: result.source, graphBefore: result.graphBefore, graphAfter: result.graphAfter, validation: "pending", diagnostics: [] };
    renderProposal();
    worker.postMessage({ kind: "compile", purpose: "proposal", requestId: validationRequestId, source: result.source, sourceVersion: history.version });
  } catch (error) {
    const message = error instanceof SemanticOperationError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : String(error);
    renderDiagnostics([{ code: "PROPOSAL_INVALID", message }]);
    aiStatus.className = "ai-status status-error"; aiStatus.textContent = message;
  }
}

function renderProposal(): void {
  if (!proposal) { el<HTMLElement>("proposal-drawer").hidden = true; return; }
  const presentation = proposalPresentation({
    operationCount: proposal.operations.length,
    nodeDelta: proposal.graphAfter.nodes.length - proposal.graphBefore.nodes.length,
    edgeDelta: proposal.graphAfter.edges.length - proposal.graphBefore.edges.length,
    validation: proposal.validation,
    diagnostics: proposal.diagnostics,
  });
  el<HTMLElement>("proposal-drawer").hidden = false; el("proposal-title").textContent = proposal.title;
  el("proposal-operation-count").textContent = presentation.operationCount;
  el("proposal-graph-diff").textContent = presentation.graphDiff;
  el("proposal-validation").textContent = presentation.validation;
  const aiStatus = el<HTMLElement>("ai-status"); aiStatus.hidden = false;
  aiStatus.className = presentation.statusClass;
  aiStatus.textContent = presentation.statusText;
  el<HTMLButtonElement>("proposal-accept").disabled = presentation.acceptDisabled;
  el("diff-before").textContent = proposal.before; el("diff-after").textContent = proposal.after;
  const list = el("proposal-operations"); list.replaceChildren();
  proposal.operations.forEach((item, index) => { const label = document.createElement("label"); label.innerHTML = `<input type="checkbox" data-operation-index="${index}" checked><span><strong>${item.kind}</strong><small>${item.targetStableId} · ${JSON.stringify(item.payload)}</small></span>`; list.append(label); });
  requestAnimationFrame(sendComparisonPreviews);
}

function acceptProposal(): void {
  if (!proposal) return;
  if (proposal.validation !== "passed") return;
  const selected = [...document.querySelectorAll<HTMLInputElement>("[data-operation-index]:checked")].map((input) => proposal!.operations[Number(input.dataset.operationIndex)]!);
  if (!selected.length) return;
  if (selected.length !== proposal.operations.length) {
    propose(`${proposal.title} · partial`, proposal.origin, selected);
    return;
  }
  try {
    const result = history.apply(selected);
    audit.unshift({ time: new Date(), title: proposal.title, origin: proposal.origin, operations: selected });
    internalEditorUpdate = true; editor.setValue(result.source); internalEditorUpdate = false;
    proposal = undefined; renderProposal(); renderAudit(); scheduleCompile();
    const aiStatus = el<HTMLElement>("ai-status"); aiStatus.hidden = false; aiStatus.className = "ai-status status-ready"; aiStatus.textContent = "Changes accepted and applied to .slop source.";
  } catch (error) { renderDiagnostics([{ code: "APPLY_FAILED", message: error instanceof Error ? error.message : String(error) }]); }
}

function renderAudit(): void {
  const list = el("audit-list"); list.replaceChildren();
  if (!audit.length) { list.innerHTML = '<p class="muted">No semantic edits accepted yet.</p>'; return; }
  for (const entry of audit) { const article = document.createElement("article"); article.className = "audit-item"; article.innerHTML = `<span>${entry.origin}</span><strong>${entry.title}</strong><small>${entry.time.toLocaleTimeString()} · ${entry.operations.map((item) => item.kind).join(", ")}</small>`; list.append(article); }
}

function aiContext(): Record<string, unknown> {
  const selected = editableStableId();
  const selectedNode = graph.nodes.find((node) => node.stableId === selected || node.id === selected);
  const connectedIds = connectedDeclarationIds(graph, selectedNode);
  return {
    fileName,
    source: history.source,
    appStableId: graph.nodes.find((node) => node.kind === "app")?.stableId ?? "app:Slopmissle",
    selected: selectedNode ? { stableId: selectedNode.stableId, kind: selectedNode.kind, name: selectedNode.name, source: selectedNode.source } : null,
    connectedDeclarations: graph.nodes.filter((node) => connectedIds.has(node.id) && node.id !== selectedNode?.id).map((node) => ({ stableId: node.stableId, kind: node.kind, name: node.name, source: node.source })),
    declarations: graph.nodes.map((node) => ({ stableId: node.stableId, kind: node.kind, name: node.name })),
  };
}

async function fetchAiPlan(prompt: string, feedback?: AiFeedback): Promise<AiPlan> {
  const response = await fetch("/api/ai/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, sourceVersion: history.version, selectedStableId: editableStableId() ?? null, context: aiContext(), feedback }),
  });
  const result = await response.json() as AiPlan & { error?: string };
  if (!response.ok) throw new Error(result.error || `AI request failed (${response.status}).`);
  if (!Array.isArray(result.operations) || result.operations.length === 0) throw new Error("The AI planner returned no semantic operations.");
  return result;
}

async function requestAiPlan(prompt: string): Promise<void> {
  const button = el<HTMLButtonElement>("ai-propose");
  const status = el<HTMLElement>("ai-status");
  const startingVersion = history.version;
  const maximumAttempts = 3;
  button.disabled = true;
  status.hidden = false; status.className = "ai-status status-working";
  try {
    let feedback: AiFeedback | undefined;
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      if (history.version !== startingVersion) throw new Error("The source changed while AI was planning. Run the request again against the current version.");
      status.textContent = feedback
        ? `Compiler rejected attempt ${attempt - 1}. Asking the AI to repair it (${attempt}/${maximumAttempts})…`
        : `Asking the AI planner (${attempt}/${maximumAttempts})…`;
      const plan = await fetchAiPlan(prompt, feedback);
      let candidateSource: string | undefined;
      let diagnostics: CompileResponse["diagnostics"] = [];
      try {
        candidateSource = applySemanticOperations(history.source, history.version, plan.operations).source;
        const validation = await validateAiCandidate(candidateSource, history.version);
        diagnostics = validation.diagnostics;
      } catch (error) {
        diagnostics = [{
          code: error instanceof SemanticOperationError ? error.code : "SEMANTIC_PATCH_FAILED",
          message: error instanceof Error ? error.message : String(error),
        }];
      }
      if (!diagnostics.length) {
        const labels = repairedPlanLabels(plan.model, plan.summary, attempt);
        status.textContent = labels.status;
        propose(labels.title, "ai", plan.operations);
        return;
      }
      feedback = {
        attempt,
        previousPlan: plan,
        ...(candidateSource === undefined ? {} : { candidateSource }),
        diagnostics: projectAiDiagnostics(diagnostics),
      };
    }
    const finalDiagnostics = feedback?.diagnostics ?? [{ code: "AI_REPAIR_FAILED", message: "The AI could not produce a compiler-valid proposal." }];
    renderDiagnostics(finalDiagnostics);
    throw new Error(`The AI could not repair its proposal after ${maximumAttempts} attempts: ${finalDiagnostics.map((item) => item.message).join(" · ")}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    status.className = "ai-status status-error"; status.textContent = message;
    renderDiagnostics([{ code: "AI_PLAN_FAILED", message }]);
  } finally {
    button.disabled = false;
  }
}

el<HTMLFormElement>("property-form").onsubmit = (event) => {
  event.preventDefault(); const target = editableStableId(); const node = graph.nodes.find((candidate) => candidate.stableId === target); if (!node) return;
  const ops = propertyOperationSpecs(node, {
    name: el<HTMLInputElement>("property-name").value,
    direction: el<HTMLSelectElement>("property-direction").value,
    gap: el<HTMLInputElement>("property-gap").value,
    style: el<HTMLInputElement>("property-style").value,
    variant: el<HTMLInputElement>("property-variant").value,
    query: el<HTMLInputElement>("property-query").value,
    action: el<HTMLInputElement>("property-action").value,
    visibility: el<HTMLInputElement>("property-visibility").value,
    fieldName: el<HTMLInputElement>("property-field-name").value,
    fieldType: el<HTMLInputElement>("property-field-type").value,
  }).map((spec) => operation(spec.kind, spec.payload));
  if (ops.length) propose(`Edit ${node.name}`, "visual", ops);
};

for (const button of document.querySelectorAll<HTMLButtonElement>(".surface-tabs button")) button.onclick = () => { document.querySelectorAll(".surface-tabs button,.center-pane .surface").forEach((item) => item.classList.remove("active")); button.classList.add("active"); el(`${button.dataset.surface}-surface`).classList.add("active"); if (button.dataset.surface === "graph") renderGraph(); };
for (const button of document.querySelectorAll<HTMLButtonElement>(".right-tabs button")) button.onclick = () => { document.querySelectorAll(".right-tabs button,.right-panel").forEach((item) => item.classList.remove("active")); button.classList.add("active"); el(`${button.dataset.panel}-panel`).classList.add("active"); };
for (const selectId of ["preview-component", "preview-state", "preview-role", "preview-mode"]) el<HTMLSelectElement>(selectId).onchange = sendPreviewUpdate;
el<HTMLSelectElement>("preview-viewport").onchange = (event) => { el("preview-shell").className = `preview-shell ${(event.target as HTMLSelectElement).value}`; };
el("graph-search").addEventListener("input", renderGraph);
el("fit-button").addEventListener("click", () => svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity));
el("reveal-button").addEventListener("click", revealSelection);
el("focus-button").addEventListener("click", () => { document.querySelector<HTMLButtonElement>('[data-surface="graph"]')?.click(); });
el("ai-propose").addEventListener("click", () => { const prompt = el<HTMLTextAreaElement>("ai-prompt").value.trim(); if (prompt) void requestAiPlan(prompt); });
document.querySelectorAll<HTMLButtonElement>("[data-prompt]").forEach((button) => button.onclick = () => { el<HTMLTextAreaElement>("ai-prompt").value = button.dataset.prompt!; });
el("proposal-accept").addEventListener("click", acceptProposal); el("proposal-reject").addEventListener("click", () => { proposal = undefined; renderProposal(); }); el("proposal-close").addEventListener("click", () => { proposal = undefined; renderProposal(); }); el("proposal-revise").addEventListener("click", () => { document.querySelector<HTMLButtonElement>('[data-panel="ai"]')?.click(); el<HTMLTextAreaElement>("ai-prompt").focus(); });
el("undo-button").addEventListener("click", () => { if (history.undo()) { internalEditorUpdate = true; editor.setValue(history.source); internalEditorUpdate = false; scheduleCompile(); } });
el("redo-button").addEventListener("click", () => { if (history.redo()) { internalEditorUpdate = true; editor.setValue(history.source); internalEditorUpdate = false; scheduleCompile(); } });
el("wrap-button").addEventListener("click", () => { if (selectedStableId) propose("Wrap in vertical stack", "visual", [operation("wrapLayout", { layout: "stack vertical identity \"ui.generated.wrapper\" gap 12" })]); });
el("slot-button").addEventListener("click", () => { if (selectedStableId) propose("Move render node to content slot", "visual", [operation("moveToSlot", { slot: "content" })]); });
el("extract-button").addEventListener("click", () => { if (!selectedStableId) return; const suffix = selectedStableId.split(/[.-]/).filter(Boolean).slice(-2).map((part) => part[0]!.toUpperCase() + part.slice(1)).join(""); propose("Extract component", "visual", [operation("extractComponent", { name: `${suffix || "Extracted"}Component` })]); });
el("boundary-button").addEventListener("click", () => { if (selectedStableId) propose("Add empty state", "visual", [operation("addStateBoundary", { state: "empty", label: "No results yet" })]); });
el("download-button").addEventListener("click", () => { const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([history.source], { type: "text/plain" })); link.download = fileName.split("/").pop() ?? "app.slop"; link.click(); URL.revokeObjectURL(link.href); });

async function loadFile(file: File): Promise<void> { fileName = file.name; el("source-filename").textContent = file.name; history = new SemanticHistory(await file.text()); setSource(history.source, 0); }
el<HTMLInputElement>("grammar-file").onchange = () => { const file = el<HTMLInputElement>("grammar-file").files?.[0]; if (file) void loadFile(file); };
for (const name of ["dragenter", "dragover"]) el("drop-target").addEventListener(name, (event) => { event.preventDefault(); el<HTMLElement>("drop-message").hidden = false; });
for (const name of ["dragleave", "drop"]) el("drop-target").addEventListener(name, (event) => { event.preventDefault(); el<HTMLElement>("drop-message").hidden = true; });
el("drop-target").addEventListener("drop", (event) => { const file = (event as DragEvent).dataTransfer?.files[0]; if (file) void loadFile(file); });
window.addEventListener("message", (event) => {
  const previewSources = ["react-preview", "proposal-before-preview", "proposal-after-preview"]
    .map((id) => document.getElementById(id))
    .filter((frame): frame is HTMLIFrameElement => frame instanceof HTMLIFrameElement)
    .map((frame) => frame.contentWindow);
  if (event.origin !== previewOrigin || !previewSources.includes(event.source as Window)) return;
  const message = event.data as Record<string, unknown>;
  if (!message || typeof message !== "object" || message.protocol !== 1 || message.source !== "slopmissle-preview") return;
  if (message.kind === "connected") sendPreviewUpdate();
  if (message.kind === "select" && typeof message.stableId === "string") selectStableId(message.stableId, "preview");
  if (message.kind === "runtime-error") { el<HTMLElement>("runtime-error").hidden = false; el("runtime-error").textContent = String(message.message); }
});

for (const id of ["proposal-before-preview", "proposal-after-preview"]) {
  const frame = el<HTMLIFrameElement>(id); frame.src = "./preview.html"; frame.addEventListener("load", sendComparisonPreviews);
}

window.addEventListener("pagehide", () => {
  if (compileTimer !== undefined) window.clearTimeout(compileTimer);
  simulation?.stop();
  worker.terminate();
  editor.dispose();
}, { once: true });

fetch("./sample-app.slop").then((response) => response.text()).then((source) => { history = new SemanticHistory(source); setSource(source, 0); }).catch((error) => renderDiagnostics([{ code: "SAMPLE_LOAD", message: String(error) }]));
fetch("/api/ai/status").then(async (response) => {
  const result = await response.json() as { configured: boolean; model: string };
  const status = el<HTMLElement>("ai-status"); status.hidden = false;
  status.className = `ai-status ${result.configured ? "status-ready" : "status-error"}`;
  status.textContent = result.configured ? `AI connected · ${result.model}` : "AI is not configured. Add OPENAI_API_KEY to the workspace .env file.";
}).catch(() => undefined);
