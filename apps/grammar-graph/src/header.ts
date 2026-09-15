/**
 * Header controls: app name, build target, preview role, theme, viewport, and
 * compile status. Target and role are lenses over everything below.
 *
 * The theme control is applied for real. It stamps `data-theme` on the document
 * element, which is where `style.css` defines both palettes; the previous build
 * dispatched the action and rendered dark regardless, so the header said
 * "Light" while the app was dark. Nothing else in the studio writes that
 * attribute.
 */
import { availableRoles } from "./preview-fixtures.js";
import { anonymousRole, type StudioStore, type Theme, type Viewport } from "./store.js";

export interface HeaderElements {
  appName: HTMLElement;
  target: HTMLSelectElement;
  role: HTMLSelectElement;
  theme: HTMLSelectElement;
  viewport: HTMLSelectElement;
  surface: HTMLSelectElement;
  previewState: HTMLSelectElement;
  compileStatus: HTMLElement;
  fileSummary: HTMLElement;
  undo: HTMLButtonElement;
  redo: HTMLButtonElement;
}

export function fillOptions(select: HTMLSelectElement, values: ReadonlyArray<{ value: string; label: string }>, selected: string | undefined): void {
  const previous = selected ?? select.value;
  select.replaceChildren();
  for (const entry of values) {
    const option = document.createElement("option");
    option.value = entry.value;
    option.textContent = entry.label;
    select.append(option);
  }
  if (values.some((entry) => entry.value === previous)) select.value = previous;
  else if (values[0]) select.value = values[0].value;
}

export function roleOptions(application: Parameters<typeof availableRoles>[0]): string[] {
  const roles = availableRoles(application);
  return roles.includes(anonymousRole) ? roles : [...roles, anonymousRole];
}

/** The single writer of the theme attribute. Every surface resolves its palette from it. */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.documentElement.dataset["theme"] = theme;
}

export function mountHeader(store: StudioStore, elements: HeaderElements): { dispose(): void } {
  const onTarget = () => store.dispatch({ type: "setTarget", name: elements.target.value });
  const onRole = () => store.dispatch({ type: "setRole", role: elements.role.value });
  const onTheme = () => store.dispatch({ type: "setTheme", theme: elements.theme.value as Theme });
  const onViewport = () => store.dispatch({ type: "setViewport", viewport: elements.viewport.value as Viewport });
  const onSurface = () => store.dispatch({ type: "setSurface", surfaceId: elements.surface.value || undefined });
  const onPreviewState = () => store.dispatch({ type: "setPreviewState", state: elements.previewState.value as "ready" });
  const onUndo = () => store.dispatch({ type: "undo" });
  const onRedo = () => store.dispatch({ type: "redo" });

  elements.target.addEventListener("change", onTarget);
  elements.role.addEventListener("change", onRole);
  elements.theme.addEventListener("change", onTheme);
  elements.viewport.addEventListener("change", onViewport);
  elements.surface.addEventListener("change", onSurface);
  elements.previewState.addEventListener("change", onPreviewState);
  elements.undo.addEventListener("click", onUndo);
  elements.redo.addEventListener("click", onRedo);

  function render(): void {
    const state = store.getState();
    fillOptions(elements.target, state.model.targets.map((target) => ({ value: target.name, label: `${target.name} · ${target.dialect}` })), state.target);
    fillOptions(elements.role, roleOptions(state.compiled?.application).map((role) => ({ value: role, label: role })), state.role);
    elements.theme.value = state.theme;
    applyTheme(state.theme, elements.theme.ownerDocument);
    elements.viewport.value = state.viewport;
    elements.previewState.value = state.previewState;
    fillOptions(elements.surface, (state.compiled?.ui?.surfaces ?? []).map((surface) => ({ value: surface.id, label: `${surface.kind} · ${surface.name}` })), state.surfaceId);
    elements.undo.disabled = state.history.past.length === 0;
    elements.redo.disabled = state.history.future.length === 0;
    elements.appName.textContent = state.model.app?.name ?? "Slopmissle Studio";
    const status = state.compileStatus;
    elements.compileStatus.textContent = status === "compiling" ? "Compiling" : status === "error" ? "Has errors" : status === "ready" ? "Compiled" : "Idle";
    elements.compileStatus.className = `status status-${status === "error" ? "error" : status === "ready" ? "ready" : "working"}`;
    elements.fileSummary.textContent = `${state.fileName} · ${state.model.declarations.length} declarations · ${state.model.references.length} connections`;
  }

  const unsubscribe = store.subscribe(render);
  render();
  return {
    dispose() {
      unsubscribe();
      elements.target.removeEventListener("change", onTarget);
      elements.role.removeEventListener("change", onRole);
      elements.theme.removeEventListener("change", onTheme);
      elements.viewport.removeEventListener("change", onViewport);
      elements.surface.removeEventListener("change", onSurface);
      elements.previewState.removeEventListener("change", onPreviewState);
      elements.undo.removeEventListener("click", onUndo);
      elements.redo.removeEventListener("click", onRedo);
    },
  };
}
