/**
 * Host side of the preview iframe protocol (see preview.ts). Posts `update`
 * messages built from compiler outputs and the studio's target/role/theme/
 * viewport choices; relays `select`, `ready`, and `runtime-error` back into
 * the store.
 */
import type { UiIr } from "@slopmissle/ui";
import type { ApplicationIr } from "@slopmissle/ir";
import { selectedSurfaceId, selectedTarget, type PreviewTemplateInfo, type StudioState, type StudioStore } from "./store.js";

export const previewProtocol = 1;

export interface PreviewUpdateMessage {
  protocol: 1;
  source: "slopmissle-editor";
  kind: "update";
  ui: UiIr;
  application: ApplicationIr | undefined;
  surfaceId: string | undefined;
  role: string;
  seed: number;
  theme: string;
  mode: string;
  viewport: string;
  state: string;
  selectedId: string | undefined;
  revision: number;
  designSystemId: string | undefined;
  template: string | undefined;
}

export function previewUpdateMessage(state: StudioState, override: { ui?: UiIr | undefined; application?: ApplicationIr | undefined } = {}): PreviewUpdateMessage | undefined {
  const ui = override.ui ?? state.compiled?.ui;
  if (!ui) return undefined;
  const application = "application" in override ? override.application : state.compiled?.application;
  const target = selectedTarget(state);
  return {
    protocol: previewProtocol,
    source: "slopmissle-editor",
    kind: "update",
    ui,
    application,
    surfaceId: selectedSurfaceId({ compiled: { ui, diagnostics: [] }, surfaceId: state.surfaceId }),
    role: state.role,
    seed: 7,
    theme: state.theme,
    mode: state.theme,
    viewport: state.viewport,
    state: state.previewState,
    selectedId: state.selection.stableId,
    revision: state.sourceVersion,
    designSystemId: target?.designSystemId,
    template: target?.template,
  };
}

export function parseReadyTemplate(value: unknown): PreviewTemplateInfo | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  return {
    id: String(record.id ?? ""),
    source: String(record.source ?? ""),
    approximated: record.approximated === true,
    note: typeof record.note === "string" ? record.note : undefined,
    requestedTemplate: typeof record.requestedTemplate === "string" ? record.requestedTemplate : undefined,
  };
}

/** Whether a state transition needs a fresh preview update. */
export function previewInputsChanged(next: StudioState, previous: StudioState): boolean {
  return next.compiled?.ui !== previous.compiled?.ui || next.compiled?.application !== previous.compiled?.application
    || next.role !== previous.role || next.theme !== previous.theme || next.viewport !== previous.viewport || next.previewState !== previous.previewState
    || next.surfaceId !== previous.surfaceId || next.target !== previous.target || next.model !== previous.model;
}

export interface PreviewHost { post(): void; dispose(): void }

export function mountPreviewHost(store: StudioStore, frame: HTMLIFrameElement, elements: { badge: HTMLElement; runtimeError: HTMLElement; shell: HTMLElement }): PreviewHost {
  const origin = window.location.origin;
  const post = () => {
    const message = previewUpdateMessage(store.getState());
    if (message) frame.contentWindow?.postMessage(message, origin);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    const message = event.data as Record<string, unknown> | null;
    if (!message || typeof message !== "object" || message.protocol !== previewProtocol || message.source !== "slopmissle-preview") return;
    if (message.kind === "connected") post();
    if (message.kind === "select" && typeof message.stableId === "string") store.dispatch({ type: "select", stableId: message.stableId, origin: "preview" });
    if (message.kind === "ready") store.dispatch({ type: "previewReady", template: parseReadyTemplate(message.template) });
    if (message.kind === "runtime-error") store.dispatch({ type: "runtimeError", message: String(message.message) });
  };
  window.addEventListener("message", onMessage);
  const unsubscribe = store.subscribe((state, previous) => {
    if (previewInputsChanged(state, previous)) post();
    else if (state.selection !== previous.selection && state.selection.origin !== "preview") {
      frame.contentWindow?.postMessage({ protocol: previewProtocol, source: "slopmissle-editor", kind: "select", stableId: state.selection.stableId }, origin);
    }
    if (state.previewTemplate !== previous.previewTemplate) {
      const template = state.previewTemplate;
      elements.badge.hidden = !template?.approximated && !template?.note;
      elements.badge.textContent = template?.note ?? (template?.approximated ? `Preview approximated (${template.requestedTemplate ?? template.id})` : "");
    }
    if (state.runtimeError !== previous.runtimeError) {
      elements.runtimeError.hidden = !state.runtimeError;
      elements.runtimeError.textContent = state.runtimeError ?? "";
    }
    if (state.viewport !== previous.viewport) elements.shell.className = `preview-shell ${state.viewport}`;
  });
  return { post, dispose() { unsubscribe(); window.removeEventListener("message", onMessage); } };
}
