/**
 * Sandboxed live preview iframe for the Slopmissle studio.
 *
 * Message protocol (protocol 1, backward compatible; new fields are optional).
 *
 * Editor → preview (`event.data.source === "slopmissle-editor"`):
 *   { protocol: 1, source: "slopmissle-editor", kind: "select", stableId?: string }
 *   { protocol: 1, source: "slopmissle-editor", kind: "update",
 *     ui: UiIr,                          // required: output of lowerToUi
 *     surfaceId?: string,                // surface id or name; defaults to the first view
 *     fixtures?: PreviewFixtures | object, // { data, session, state, surfaces?, queries? }; when omitted and
 *                                        //   `application` is present they are derived in the iframe
 *     state?: "ready" | "loading" | "empty" | "error" | "unauthorized",
 *     mode?: string,                     // theme mode ("light" | "dark" | any declared mode)
 *     theme?: string,                    // alias of `mode` (new)
 *     viewport?: "phone" | "tablet" | "desktop", // new: stamped on <html data-slopmissle-viewport>
 *     selectedId?: string, revision?: number,
 *     application?: ApplicationIr,       // new: compiled IR; resolves the design-system template and
 *                                        //   enables fixture derivation (see preview-template.ts / preview-fixtures.ts)
 *     designSystemId?: string,           // new: pick one of the app's designSystem declarations
 *     template?: string,                 // new: prefer a design system by template id ("shadcn" | "expo-native")
 *     role?: string | "anonymous",       // new: role for derived fixtures (see availableRoles)
 *     seed?: number }                    // new: deterministic seed for derived fixtures
 *
 * Preview → editor (`event.data.source === "slopmissle-preview"`):
 *   { kind: "connected" }
 *   { kind: "ready", surfaceId, template: { id, requestedTemplate, source: "design-system" | "fallback",
 *                                          approximated, designSystemId, note }, role?, fixturesDerived: boolean }
 *   { kind: "select", stableId } · { kind: "action", command } · { kind: "navigate", command }
 *   { kind: "runtime-error", message }
 *   { kind: "log", level: "debug"|"info"|"warn"|"error", message, stack? }  // new, optional:
 *       the iframe's own window errors, unhandled rejections, and render
 *       failures, forwarded so the studio can relay them to dev-server
 *       telemetry with source "preview". Hosts that ignore it are unaffected.
 */
import { createRuntimeActionStateStore, createRuntimeReactiveViewModel, type RuntimeReactiveViewModel } from "@slopmissle/runtime";
import { mountReactDomRenderer } from "@slopmissle/react-dom";
import { uiIrSchema, type UiIr, type UiTheme } from "@slopmissle/ui";
import type { ReactiveRendererInstance, RendererCommand } from "@slopmissle/renderer";
import type { ApplicationIr } from "@slopmissle/ir";
import { disposeResources } from "./dispose-resources.js";
import { deriveFixtures } from "./preview-fixtures.js";
import { previewTemplateCss, resolvePreviewTemplate, type ResolvedPreviewTemplate } from "./preview-template.js";

const protocol = 1;
const editorOrigin = window.location.origin;
const root = document.getElementById("root")!;
const previewStates = ["ready", "loading", "empty", "error", "unauthorized"] as const;

function applyDocumentTheme(template: ResolvedPreviewTemplate, ui: UiIr, theme: UiTheme, selectedMode: string): void {
  const html = document.documentElement;
  html.dataset.slopmissleTheme = theme.id;
  html.dataset.slopmissleMode = selectedMode;
  html.dataset.slopmissleTemplate = template.templateId;
  html.dataset.slopmissleTemplateSource = template.source;
  if (template.designSystem) {
    html.dataset.slopmissleDesignSystem = template.designSystem.id;
    html.dataset.slopmissleDesignMode = selectedMode;
  } else {
    delete html.dataset.slopmissleDesignSystem;
    delete html.dataset.slopmissleDesignMode;
  }
  let style = document.getElementById("slopmissle-preview-template") as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = "slopmissle-preview-template";
    (document.head ?? document.documentElement).append(style);
  }
  style.textContent = previewTemplateCss(template, ui, theme, selectedMode);
}

function applyViewport(viewport: unknown): void {
  if (viewport === "phone" || viewport === "tablet" || viewport === "desktop") document.documentElement.dataset.slopmissleViewport = viewport;
  else delete document.documentElement.dataset.slopmissleViewport;
}

let mounted: ReactiveRendererInstance | undefined;
let model: RuntimeReactiveViewModel | undefined;
let selectedId: string | undefined;
const actionState = createRuntimeActionStateStore();

function report(kind: string, detail: Record<string, unknown> = {}): void {
  parent.postMessage({ protocol, source: "slopmissle-preview", kind, ...detail }, editorOrigin);
  // Every render failure is also an optional `log` so the studio can forward it
  // to dev-server telemetry without changing the runtime-error contract.
  if (kind === "runtime-error") reportLog("error", String(detail.message ?? ""), typeof detail.stack === "string" ? detail.stack : undefined);
}

/** Optional outbound diagnostic channel; see the protocol note at the top. */
function reportLog(level: "debug" | "info" | "warn" | "error", message: string, stack?: string): void {
  report("log", { level, message, ...(stack === undefined ? {} : { stack }) });
}

function showActionFeedback(action: string): void {
  document.querySelector(".preview-action-feedback")?.remove();
  const feedback = document.createElement("div");
  feedback.className = "preview-action-feedback";
  feedback.textContent = `Preview dispatched ${action}`;
  document.body.append(feedback);
  window.setTimeout(() => feedback.remove(), 2400);
}

function showTemplateBadge(template: ResolvedPreviewTemplate | undefined): void {
  document.querySelector(".preview-template-badge")?.remove();
  if (!template?.approximated) return;
  const badge = document.createElement("div");
  badge.className = "preview-template-badge";
  badge.textContent = template.requestedTemplate === "expo-native" ? "Expo preview approximated" : "Template preview approximated";
  if (template.note) badge.title = template.note;
  document.body.append(badge);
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
  showTemplateBadge(undefined);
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

interface MountRequest {
  ui: UiIr;
  surfaceId: string | undefined;
  fixtures: Record<string, unknown>;
  state: string;
  mode: string;
  template: ResolvedPreviewTemplate;
  detail: Record<string, unknown>;
}

const emptyPage = () => ({ items: [], pageInfo: { limit: 50, offset: 0, hasMore: false }, total: 0 });

function surfaceData(fixtures: Record<string, unknown>, surface: UiIr["surfaces"][number]): unknown {
  const surfaces = fixtures.surfaces;
  if (surfaces && typeof surfaces === "object" && !Array.isArray(surfaces)) {
    const bySurface = surfaces as Record<string, unknown>;
    const value = bySurface[surface.id] ?? bySurface[surface.name];
    if (value !== undefined) return value;
  }
  return fixtures.data;
}

function mount(request: MountRequest): void {
  const { ui, surfaceId, state, mode, template } = request;
  let fixtures = request.fixtures;
  if (previewStates.includes(state as (typeof previewStates)[number]) && state !== "ready") {
    if (state === "empty") fixtures = { ...fixtures, data: emptyPage(), surfaces: {} };
    else { boundary(state); return; }
  }
  const surface = ui.surfaces.find((candidate) => candidate.id === surfaceId || candidate.name === surfaceId) ?? ui.surfaces.find((candidate) => candidate.kind === "view") ?? ui.surfaces[0];
  if (!surface) { boundary("empty", "This application has no React-renderable components or views yet."); return; }
  const theme = ui.themes[0];
  if (!theme) { boundary("error", "Add design tokens so the renderer can construct a theme."); return; }
  dispose();
  try {
    const selectedMode = theme.modes.includes(mode) ? mode : theme.modes.includes(template.defaultMode) ? template.defaultMode : theme.modes[0]!;
    applyDocumentTheme(template, ui, theme, selectedMode);
    const data = surfaceData(fixtures, surface);
    const fixtureData = data as { items?: unknown[] } | undefined;
    const representative = fixtureData?.items?.[0] ?? {};
    const roots: Record<string, unknown> = { ...fixtures };
    delete roots.surfaces;
    delete roots.queries;
    delete roots.role;
    delete roots.roles;
    delete roots.seed;
    for (const rootBinding of surface.roots) {
      if (rootBinding.source === "data") { roots[rootBinding.name] = data ?? roots[rootBinding.name] ?? emptyPage(); continue; }
      if (roots[rootBinding.name] !== undefined) continue;
      if (rootBinding.source === "prop") roots[rootBinding.name] = representative;
      else if (rootBinding.source === "state") roots[rootBinding.name] = {};
      else if (rootBinding.source === "session") roots[rootBinding.name] = fixtures.session ?? {};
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
      { package_: template.package_, theme, mode: selectedMode, catalog: template.catalog },
    );
    showTemplateBadge(template);
    requestAnimationFrame(() => {
      highlight();
      report("ready", {
        surfaceId: surface.id,
        mode: selectedMode,
        template: {
          id: template.templateId,
          requestedTemplate: template.requestedTemplate,
          source: template.source,
          approximated: template.approximated,
          designSystemId: template.designSystem?.id,
          note: template.note,
        },
        ...request.detail,
      });
    });
  } catch (error) {
    boundary("error", error instanceof Error ? error.message : String(error));
    report("runtime-error", { message: error instanceof Error ? error.message : String(error) });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== parent || event.origin !== editorOrigin) return;
  const message = event.data as Record<string, unknown>;
  if (!message || typeof message !== "object") return;
  if (message.protocol !== protocol || message.source !== "slopmissle-editor") return;
  if (message.kind === "select") { selectedId = String(message.stableId ?? ""); highlight(); return; }
  if (message.kind === "update") {
    const parsedUi = uiIrSchema.safeParse(message.ui);
    if (!parsedUi.success) { report("runtime-error", { message: parsedUi.error.message }); return; }
    const application = isRecord(message.application) && Array.isArray(message.application.nodes) && Array.isArray(message.application.edges)
      ? message.application as unknown as ApplicationIr
      : undefined;
    let fixtures: Record<string, unknown> | undefined = isRecord(message.fixtures) ? message.fixtures : undefined;
    let fixturesDerived = false;
    const role = typeof message.role === "string" && message.role ? message.role : undefined;
    if (!fixtures && application) {
      try {
        fixtures = deriveFixtures(application, { role: role ?? "anonymous", seed: typeof message.seed === "number" ? message.seed : undefined }) as unknown as Record<string, unknown>;
        fixturesDerived = true;
      } catch (error) {
        report("runtime-error", { message: error instanceof Error ? error.message : String(error) });
        return;
      }
    }
    if (!fixtures) { report("runtime-error", { message: "Preview fixtures must be an object" }); return; }
    let template: ResolvedPreviewTemplate;
    try {
      template = resolvePreviewTemplate({
        application,
        ui: parsedUi.data,
        designSystemId: typeof message.designSystemId === "string" ? message.designSystemId : undefined,
        template: typeof message.template === "string" ? message.template : undefined,
      });
    } catch (error) {
      report("runtime-error", { message: error instanceof Error ? error.message : String(error) });
      return;
    }
    selectedId = typeof message.selectedId === "string" ? message.selectedId : undefined;
    applyViewport(message.viewport);
    const mode = typeof message.mode === "string" ? message.mode : typeof message.theme === "string" ? message.theme : "light";
    mount({
      ui: parsedUi.data,
      surfaceId: typeof message.surfaceId === "string" ? message.surfaceId : undefined,
      fixtures,
      state: String(message.state ?? "ready"),
      mode,
      template,
      detail: { role: role ?? (typeof fixtures.role === "string" ? fixtures.role : undefined), fixturesDerived, revision: message.revision },
    });
  }
});

root.addEventListener("click", (event) => {
  const target = (event.target as Element).closest<HTMLElement>("[data-slopmissle-id]");
  if (!target?.dataset.slopmissleId) return;
  selectedId = target.dataset.slopmissleId;
  highlight();
  report("select", { stableId: selectedId });
}, true);

window.addEventListener("error", (event) => report("runtime-error", { message: event.message, ...(event.error instanceof Error && event.error.stack ? { stack: event.error.stack } : {}) }));
window.addEventListener("unhandledrejection", (event) => report("runtime-error", { message: String(event.reason), ...(event.reason instanceof Error && event.reason.stack ? { stack: event.reason.stack } : {}) }));
window.addEventListener("pagehide", dispose, { once: true });
report("connected");
