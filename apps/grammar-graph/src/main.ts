/**
 * Studio entry point. Wiring only: create the store and the compiler-worker
 * client, mount the surfaces, run the compile loop, dispose on pagehide.
 *
 * Every decision lives elsewhere — `shell.ts` coordinates the shell,
 * `flow-surface.ts` coordinates the flow tier, and the model modules (store,
 * flow-model, strip-model, language-support, preview-host, edit-resolution,
 * safety, copilot) decide everything else.
 */
import { createCompilerClient } from "./compiler-client.js";
import { mountConsequenceHost } from "./consequence-host.js";
import { fetchAiPlan, mountCopilot } from "./copilot.js";
import { mountEditor, revealSpan } from "./editor.js";
import { mountFlowSurface } from "./flow-surface.js";
import { mountHeader } from "./header.js";
import { mountPreviewHost } from "./preview-host.js";
import { createProposer, errorMessage } from "./proposals.js";
import { createCompileLoop, mountCentreTabs, mountChatToggle, mountFileTransfer } from "./shell.js";
import { createStore, initialState } from "./store.js";
import { installStudioTelemetry } from "./telemetry.js";

(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = { getWorker: () => new Worker("./monaco-worker.js", { type: "module" }) };

const el = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

const store = createStore(initialState());
const worker = new Worker("./compiler-worker.js", { type: "module" });
const client = createCompilerClient(worker, (message) => store.dispatch({ type: "aiStatus", status: { tone: "error", text: `Protocol error: ${message}` } }));
const proposer = createProposer(store, client);
const telemetry = installStudioTelemetry({ store });
const compileLoop = createCompileLoop(store, client);

const tabs = mountCentreTabs();
const editor = mountEditor(store, el("source-editor"), {
  version: el("source-version"),
  fileName: el("source-filename"),
  diagnosticCount: el("diagnostic-count"),
  diagnosticList: el("diagnostic-list"),
});
const header = mountHeader(store, {
  appName: el("app-name"),
  target: el<HTMLSelectElement>("target-select"),
  role: el<HTMLSelectElement>("role-select"),
  theme: el<HTMLSelectElement>("theme-select"),
  viewport: el<HTMLSelectElement>("viewport-select"),
  surface: el<HTMLSelectElement>("preview-component"),
  previewState: el<HTMLSelectElement>("preview-state"),
  compileStatus: el("compile-status"),
  fileSummary: el("file-summary"),
  undo: el<HTMLButtonElement>("undo-button"),
  redo: el<HTMLButtonElement>("redo-button"),
});
const preview = mountPreviewHost(store, el<HTMLIFrameElement>("react-preview"), {
  badge: el("preview-badge"),
  runtimeError: el("runtime-error"),
  shell: el("preview-shell"),
});
const flowSurface = mountFlowSurface(store, {
  rail: el("flow-rail"),
  strip: el("flow-strip"),
  appTier: el("app-tier"),
  cellDetail: el<HTMLElement>("cell-detail"),
  search: el<HTMLElement>("search-host"),
}, {
  proposer,
  raiseFlows: () => tabs.activate("flow"),
  onDeclareFlow: () => store.dispatch({ type: "aiStatus", status: { tone: "working", text: "Declare a flow by giving a screen, schedule, webhook or queue a name in the source." } }),
});
const consequence = mountConsequenceHost(store, el("consequence-drawer"));
const copilot = mountCopilot({ store, client, proposer, fetchPlan: fetchAiPlan }, {
  prompt: el<HTMLTextAreaElement>("ai-prompt"),
  propose: el<HTMLButtonElement>("ai-propose"),
  status: el("ai-status"),
  examples: document.querySelectorAll<HTMLButtonElement>("[data-prompt]"),
});
const chat = mountChatToggle({ studio: document.querySelector<HTMLElement>(".studio")!, toggle: el<HTMLButtonElement>("chat-toggle") });
const files = mountFileTransfer(store, {
  file: el<HTMLInputElement>("grammar-file"),
  download: el<HTMLButtonElement>("download-button"),
  dropTarget: el("drop-target"),
  dropMessage: el("drop-message"),
});

const unwatchSource = store.subscribe((state, previous, action) => {
  if (state.source !== previous.source || action.type === "load") compileLoop.schedule();
});

el("reveal-button").addEventListener("click", () => {
  tabs.activate("source");
  editor.reveal(revealSpan(store));
});

window.addEventListener("pagehide", () => {
  unwatchSource();
  compileLoop.dispose();
  for (const panel of [editor, header, preview, flowSurface, consequence, copilot, chat, files, tabs, telemetry]) panel.dispose();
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
