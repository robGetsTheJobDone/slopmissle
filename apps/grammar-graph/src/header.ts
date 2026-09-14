/**
 * Header controls: build target, preview role, theme, and viewport. The target
 * list comes from the compiled workspace model; the role list from the compiled
 * application IR (see preview-fixtures.availableRoles).
 */
import { availableRoles } from "./preview-fixtures.js";
import { anonymousRole, type StudioStore, type Theme, type Viewport } from "./store.js";

export interface HeaderElements {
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
    elements.viewport.value = state.viewport;
    elements.previewState.value = state.previewState;
    fillOptions(elements.surface, (state.compiled?.ui?.surfaces ?? []).map((surface) => ({ value: surface.id, label: `${surface.kind} · ${surface.name}` })), state.surfaceId);
    elements.undo.disabled = state.history.past.length === 0;
    elements.redo.disabled = state.history.future.length === 0;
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
