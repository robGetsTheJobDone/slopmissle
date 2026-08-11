import { createRuntimeActionStateStore, createRuntimeReactiveViewModel, type RuntimeReactiveViewModel } from "@slopmissle/runtime";
import { mountReactDomRenderer } from "@slopmissle/react-dom";
import { uiIrSchema, type UiIr, type UiTheme } from "@slopmissle/ui";
import type { ReactiveRendererInstance, RendererCommand } from "@slopmissle/renderer";
import { createPreviewRendererPackage } from "./preview-package.js";
import { disposeResources } from "./dispose-resources.js";

const protocol = 1;
const editorOrigin = window.location.origin;
const root = document.getElementById("root")!;
function applyDocumentTheme(theme: UiTheme, selectedMode: string): void {
  document.documentElement.dataset.slopmissleTheme = theme.id;
  document.documentElement.dataset.slopmissleMode = selectedMode;
  for (const token of theme.tokens) {
    const selected = token.values.find((value) => value.mode === selectedMode)!;
    document.documentElement.style.setProperty(`--slopmissle-${token.role.replaceAll(".", "-")}`, String(selected.value));
  }
}

let mounted: ReactiveRendererInstance | undefined;
let model: RuntimeReactiveViewModel | undefined;
let selectedId: string | undefined;
const actionState = createRuntimeActionStateStore();

function report(kind: string, detail: Record<string, unknown> = {}): void {
  parent.postMessage({ protocol, source: "slopmissle-preview", kind, ...detail }, editorOrigin);
}

function showActionFeedback(action: string): void {
  document.querySelector(".preview-action-feedback")?.remove();
  const feedback = document.createElement("div");
  feedback.className = "preview-action-feedback";
  feedback.textContent = `Preview dispatched ${action}`;
  document.body.append(feedback);
  window.setTimeout(() => feedback.remove(), 2400);
}

function dispose(): void {
  const renderer = mounted;
  const viewModel = model;
  mounted = undefined;
  model = undefined;
  disposeResources([
    renderer ? () => renderer.dispose() : undefined,
    viewModel ? () => viewModel.dispose() : undefined,
  ], () => root.replaceChildren());
}

function boundary(state: string, message?: string): void {
  dispose();
  const panel = document.createElement("section");
  panel.className = `boundary boundary-${state}`;
  panel.innerHTML = `<span>${state === "loading" ? "◌" : state === "error" ? "!" : state === "unauthorized" ? "⌁" : "◇"}</span><h2>${state[0]!.toUpperCase()}${state.slice(1)}</h2><p>${message ?? `Previewing the declared ${state} state.`}</p>`;
  root.append(panel);
}

function highlight(): void {
  document.querySelectorAll("[data-editor-selected]").forEach((element) => element.removeAttribute("data-editor-selected"));
  if (!selectedId) return;
  const target = [...document.querySelectorAll<HTMLElement>("[data-slopmissle-id]")].find((element) => element.dataset.slopmissleId === selectedId);
  target?.setAttribute("data-editor-selected", "true");
  target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function mount(ui: UiIr, surfaceId: string | undefined, fixtures: Record<string, unknown>, state: string, mode: string): void {
  if (["loading", "empty", "error", "unauthorized"].includes(state)) {
    if (state === "empty") fixtures = { ...fixtures, data: { items: [] } };
    else { boundary(state); return; }
  }
  const surface = ui.surfaces.find((candidate) => candidate.id === surfaceId || candidate.name === surfaceId) ?? ui.surfaces.find((candidate) => candidate.kind === "view") ?? ui.surfaces[0];
  if (!surface) { boundary("empty", "This application has no React-renderable components or views yet."); return; }
  const theme = ui.themes[0];
  if (!theme) { boundary("error", "Add design tokens so the renderer can construct a theme."); return; }
  dispose();
  try {
    const selectedMode = theme.modes.includes(mode) ? mode : theme.modes[0]!;
    applyDocumentTheme(theme, selectedMode);
    const fixtureData = fixtures.data as { items?: unknown[] } | undefined;
    const representative = fixtureData?.items?.[0] ?? {};
    const roots: Record<string, unknown> = { ...fixtures };
    for (const rootBinding of surface.roots) {
      if (roots[rootBinding.name] !== undefined) continue;
      if (rootBinding.source === "prop") roots[rootBinding.name] = representative;
      else if (rootBinding.source === "state") roots[rootBinding.name] = {};
      else if (rootBinding.source === "session") roots[rootBinding.name] = fixtures.session ?? {};
      else if (rootBinding.source === "data") roots[rootBinding.name] = fixtures.data ?? { items: [] };
    }
    const components = Object.fromEntries(ui.surfaces.filter((candidate) => candidate.kind === "component").map((candidate) => [candidate.id, candidate.nodes]));
    model = createRuntimeReactiveViewModel(surface.nodes, { roots, components, actionState });
    mounted = mountReactDomRenderer(
      model,
      { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities },
      root,
      {
        dispatch: (command: Extract<RendererCommand, { kind: "action" }>) => {
          const invocation = actionState.begin(command.action, command.input);
          report("action", { command });
          showActionFeedback(command.action);
          queueMicrotask(() => invocation.succeed({ preview: true }));
        },
        navigate: (command: Extract<RendererCommand, { kind: "navigation" }>) => report("navigate", { command }),
      },
      { package_: createPreviewRendererPackage(theme), theme, mode: selectedMode },
    );
    requestAnimationFrame(() => { highlight(); report("ready", { surfaceId: surface.id }); });
  } catch (error) {
    boundary("error", error instanceof Error ? error.message : String(error));
    report("runtime-error", { message: error instanceof Error ? error.message : String(error) });
  }
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== parent || event.origin !== editorOrigin) return;
  const message = event.data as Record<string, unknown>;
  if (!message || typeof message !== "object") return;
  if (message.protocol !== protocol || message.source !== "slopmissle-editor") return;
  if (message.kind === "select") { selectedId = String(message.stableId ?? ""); highlight(); return; }
  if (message.kind === "update") {
    const parsedUi = uiIrSchema.safeParse(message.ui);
    const fixtures = message.fixtures;
    if (!parsedUi.success || !fixtures || typeof fixtures !== "object" || Array.isArray(fixtures)) {
      report("runtime-error", { message: parsedUi.success ? "Preview fixtures must be an object" : parsedUi.error.message });
      return;
    }
    selectedId = typeof message.selectedId === "string" ? message.selectedId : undefined;
    mount(parsedUi.data, typeof message.surfaceId === "string" ? message.surfaceId : undefined, fixtures as Record<string, unknown>, String(message.state ?? "ready"), String(message.mode ?? "light"));
  }
});

root.addEventListener("click", (event) => {
  const target = (event.target as Element).closest<HTMLElement>("[data-slopmissle-id]");
  if (!target?.dataset.slopmissleId) return;
  selectedId = target.dataset.slopmissleId;
  highlight();
  report("select", { stableId: selectedId });
}, true);

window.addEventListener("error", (event) => report("runtime-error", { message: event.message }));
window.addEventListener("unhandledrejection", (event) => report("runtime-error", { message: String(event.reason) }));
window.addEventListener("pagehide", dispose, { once: true });
report("connected");
