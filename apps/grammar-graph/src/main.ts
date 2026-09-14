/**
 * Studio entry point. Everything here is wiring: create the store and the
 * compiler-worker client, mount the panels, and keep the compile loop running.
 * All decisions live in the model modules (store, graph-model, canvas-model,
 * inspector-model, language-support, preview-host, edit-resolution, copilot).
 */
import { mountCanvas } from "./canvas.js";
import { createCompilerClient } from "./compiler-client.js";
import { fetchAiPlan, mountCopilot } from "./copilot.js";
import { mountEditor, revealSpan } from "./editor.js";
import { mountConsequenceHost } from "./consequence-host.js";
import { mountFlowSurface } from "./flow-surface.js";
import { mountGraph } from "./graph.js";
import { mountHeader } from "./header.js";
import { mountInspector } from "./inspector.js";
import { mountPreviewHost } from "./preview-host.js";
import { mountHistoryList, mountProposalDrawer } from "./proposal-drawer.js";
import { createProposer, errorMessage } from "./proposals.js";
import { createStore, initialState } from "./store.js";
import { installStudioTelemetry } from "./telemetry.js";

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = { getWorker: () => new Worker("./monaco-worker.js", { type: "module" }) };

const el = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

const store = createStore(initialState());
const worker = new Worker("./compiler-worker.js", { type: "module" });
const client = createCompilerClient(worker, (message) => store.dispatch({ type: "aiStatus", status: { tone: "error", text: `Protocol error: ${message}` } }));
const proposer = createProposer(store, client);
const telemetry = installStudioTelemetry({ store });

let compileTimer: number | undefined;
function scheduleCompile(): void {
  window.clearTimeout(compileTimer);
  store.dispatch({ type: "compiling" });
  compileTimer = window.setTimeout(() => {
    const { source, sourceVersion } = store.getState();
    client.compile(source, sourceVersion, "editor")
      .then((response) => store.dispatch({ type: "compiled", response }))
      .catch((error: unknown) => store.dispatch({ type: "aiStatus", status: { tone: "error", text: errorMessage(error) } }));
  }, 180);
}

const editor = mountEditor(store, el("source-editor"), {
  version: el("source-version"),
  fileName: el("source-filename"),
  diagnosticCount: el("diagnostic-count"),
  diagnosticList: el("diagnostic-list"),
});
const graph = mountGraph(store, el<SVGSVGElement>("graph"), { search: el<HTMLInputElement>("graph-search"), nodeCount: el("node-count"), edgeCount: el("edge-count"), fit: el("fit-button") });
const canvas = mountCanvas(store, el("visual-canvas"), proposer);
const inspector = mountInspector(store, {
  empty: el("empty-inspector"), body: el("node-inspector"), kind: el("selected-kind"), name: el("selected-name"),
  location: el("selected-location"), fields: el("inspector-fields"), target: el("inspector-target"), connections: el("connection-list"),
}, proposer);
const header = mountHeader(store, {
  target: el<HTMLSelectElement>("target-select"), role: el<HTMLSelectElement>("role-select"), theme: el<HTMLSelectElement>("theme-select"),
  viewport: el<HTMLSelectElement>("viewport-select"), surface: el<HTMLSelectElement>("preview-component"), previewState: el<HTMLSelectElement>("preview-state"),
  compileStatus: el("compile-status"), fileSummary: el("file-summary"), undo: el<HTMLButtonElement>("undo-button"), redo: el<HTMLButtonElement>("redo-button"),
});
const preview = mountPreviewHost(store, el<HTMLIFrameElement>("react-preview"), { badge: el("preview-badge"), runtimeError: el("runtime-error"), shell: el("preview-shell") });
const drawer = mountProposalDrawer(store, {
  drawer: el("proposal-drawer"), title: el("proposal-title"), operationCount: el("proposal-operation-count"), changed: el("proposal-changed"),
  validation: el("proposal-validation"), assumptions: el("proposal-assumptions"), operations: el("proposal-operations"),
  before: el("diff-before"), after: el("diff-after"), beforeFrame: el<HTMLIFrameElement>("proposal-before-preview"), afterFrame: el<HTMLIFrameElement>("proposal-after-preview"),
  accept: el<HTMLButtonElement>("proposal-accept"), reject: el("proposal-reject"), close: el("proposal-close"), status: el("ai-status"),
}, proposer);
const unwatchHistory = mountHistoryList(store, el("audit-list"));
const copilot = mountCopilot({ store, client, proposer, fetchPlan: fetchAiPlan }, {
  prompt: el<HTMLTextAreaElement>("ai-prompt"), propose: el<HTMLButtonElement>("ai-propose"), status: el("ai-status"),
  examples: document.querySelectorAll<HTMLButtonElement>("[data-prompt]"),
});
const flowSurface = mountFlowSurface(store, {
  rail: el("flow-rail"),
  strip: el("flow-strip"),
  appTier: el("app-tier"),
});
const consequence = mountConsequenceHost(store, el("consequence-drawer"));

store.subscribe((state, previous, action) => {
  if (state.source !== previous.source || action.type === "load") scheduleCompile();
});

for (const button of document.querySelectorAll<HTMLButtonElement>(".surface-tabs button")) {
  button.onclick = () => {
    for (const item of document.querySelectorAll(".surface-tabs button,.center-pane .surface")) item.classList.remove("active");
    button.classList.add("active");
    el(`${button.dataset.surface}-surface`).classList.add("active");
    if (button.dataset.surface === "graph") graph.render();
  };
}
for (const button of document.querySelectorAll<HTMLButtonElement>(".right-tabs button")) {
  button.onclick = () => {
    for (const item of document.querySelectorAll(".right-tabs button,.right-panel")) item.classList.remove("active");
    button.classList.add("active");
    el(`${button.dataset.panel}-panel`).classList.add("active");
  };
}
el("reveal-button").addEventListener("click", () => editor.reveal(revealSpan(store)));
el("focus-button").addEventListener("click", () => document.querySelector<HTMLButtonElement>('[data-surface="graph"]')?.click());
el("proposal-revise").addEventListener("click", () => { document.querySelector<HTMLButtonElement>('[data-panel="ai"]')?.click(); el<HTMLTextAreaElement>("ai-prompt").focus(); });
el("download-button").addEventListener("click", () => {
  const state = store.getState();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([state.source], { type: "text/plain" }));
  link.download = state.fileName.split("/").pop() ?? "app.slop";
  link.click();
  URL.revokeObjectURL(link.href);
});

async function loadFile(file: File): Promise<void> {
  store.dispatch({ type: "load", fileName: file.name, source: await file.text() });
}
el<HTMLInputElement>("grammar-file").onchange = () => { const file = el<HTMLInputElement>("grammar-file").files?.[0]; if (file) void loadFile(file); };
for (const name of ["dragenter", "dragover"]) el("drop-target").addEventListener(name, (event) => { event.preventDefault(); el("drop-message").hidden = false; });
for (const name of ["dragleave", "drop"]) el("drop-target").addEventListener(name, (event) => { event.preventDefault(); el("drop-message").hidden = true; });
el("drop-target").addEventListener("drop", (event) => { const file = (event as DragEvent).dataTransfer?.files[0]; if (file) void loadFile(file); });

for (const id of ["proposal-before-preview", "proposal-after-preview"]) el<HTMLIFrameElement>(id).src = "./preview.html";

window.addEventListener("pagehide", () => {
  if (compileTimer !== undefined) window.clearTimeout(compileTimer);
  unwatchHistory();
  for (const panel of [editor, graph, canvas, inspector, header, preview, drawer, copilot, flowSurface, consequence, telemetry]) panel.dispose();
  client.dispose();
}, { once: true });

fetch("./sample-app.slop").then((response) => response.text())
  .then((source) => store.dispatch({ type: "load", fileName: "restaurant/app.slop", source }))
  .catch((error: unknown) => store.dispatch({ type: "aiStatus", status: { tone: "error", text: `Sample load failed: ${errorMessage(error)}` } }));
fetch("/api/ai/status").then(async (response) => {
  const result = await response.json() as { configured: boolean; model: string };
  store.dispatch({ type: "aiStatus", status: result.configured
    ? { tone: "ready", text: `AI connected · ${result.model}` }
    : { tone: "error", text: "AI is not configured. Add OPENAI_API_KEY to the workspace .env file." } });
}).catch(() => undefined);
