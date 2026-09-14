/**
 * Schema-driven inspector panel. Fields, the target summary, and the edit
 * operations all come from `inspector-model.ts`; committing a field opens a
 * proposal rather than mutating source directly.
 */
import { inspectorPresentation, propertyEditOperations, type InspectorField, type InspectorPresentation, type TargetPresentation } from "./inspector-model.js";
import type { Proposer } from "./proposals.js";
import type { StudioStore } from "./store.js";

export interface InspectorElements {
  empty: HTMLElement;
  body: HTMLElement;
  kind: HTMLElement;
  name: HTMLElement;
  location: HTMLElement;
  fields: HTMLElement;
  target: HTMLElement;
  connections: HTMLElement;
}

export interface InspectorPanel { render(): void; dispose(): void }

function fieldControl(field: InspectorField): HTMLInputElement | HTMLSelectElement {
  if (field.options?.length) {
    const select = document.createElement("select");
    for (const option of ["", ...field.options]) {
      const item = document.createElement("option");
      item.value = option;
      item.textContent = option || "—";
      select.append(item);
    }
    select.value = field.value;
    select.disabled = !field.editable;
    return select;
  }
  const input = document.createElement("input");
  input.value = field.value;
  input.disabled = !field.editable;
  if (field.placeholder) input.placeholder = field.placeholder;
  return input;
}

export function renderTargetCard(container: HTMLElement, target: TargetPresentation | undefined): void {
  container.replaceChildren();
  container.hidden = !target;
  if (!target) return;
  const heading = document.createElement("h3");
  heading.textContent = "Build target";
  const summary = document.createElement("dl");
  summary.className = "target-summary";
  const rows: Array<[string, string | undefined]> = [
    ["dialect", target.dialect],
    ["template", target.template],
    ["renderer", target.renderer],
    ["host", target.host],
    ["design system", target.designSystemId],
    ["deployment", target.deploymentId],
    ["environment", target.environment],
  ];
  for (const [label, value] of rows) {
    if (!value) continue;
    const term = document.createElement("dt");
    term.textContent = label;
    const definition = document.createElement("dd");
    definition.textContent = value;
    summary.append(term, definition);
  }
  container.append(heading, summary);
  if (target.bindings.length) {
    const bindings = document.createElement("div");
    bindings.className = "target-bindings";
    for (const binding of target.bindings) {
      const row = document.createElement("div");
      row.className = "target-binding";
      row.dataset.bindingKind = binding.kind;
      row.textContent = `${binding.kind} → ${binding.adapterName}`;
      bindings.append(row);
    }
    container.append(bindings);
  }
  const keys = document.createElement("div");
  keys.className = "target-environment-keys";
  keys.dataset.environmentKeys = target.environmentKeys.join(",");
  keys.textContent = target.environmentKeys.length ? `Required env: ${target.environmentKeys.join(", ")}` : "No environment keys required.";
  container.append(keys);
}

export function mountInspector(store: StudioStore, elements: InspectorElements, proposer: Proposer): InspectorPanel {
  function commit(field: InspectorField, value: string): void {
    const state = store.getState();
    const resolved = propertyEditOperations(state, field.key, value);
    if (resolved) void proposer.propose(`Set ${field.key}`, "visual", resolved);
  }

  function render(): void {
    const presentation: InspectorPresentation = inspectorPresentation(store.getState());
    elements.empty.hidden = !presentation.empty;
    elements.body.hidden = presentation.empty;
    if (presentation.empty) return;
    elements.kind.textContent = presentation.kind ?? "";
    elements.name.textContent = presentation.name ?? "";
    elements.location.textContent = presentation.owner
      ? `${presentation.location ?? ""} · in ${presentation.owner.name}`
      : presentation.location ?? "";
    elements.fields.replaceChildren();
    for (const field of presentation.fields) {
      const label = document.createElement("label");
      label.dataset.field = field.key;
      const caption = document.createElement("span");
      caption.textContent = field.key;
      const control = fieldControl(field);
      control.onchange = () => commit(field, control.value);
      label.append(caption, control);
      elements.fields.append(label);
    }
    renderTargetCard(elements.target, presentation.target);
    elements.connections.replaceChildren();
    for (const connection of presentation.connections) {
      const button = document.createElement("button");
      button.className = "connection-item";
      button.textContent = `${connection.direction} ${connection.name} · ${connection.reference}`;
      button.onclick = () => store.dispatch({ type: "select", stableId: connection.stableId, origin: "inspector" });
      elements.connections.append(button);
    }
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.selection !== previous.selection || state.model !== previous.model) render();
  });
  render();
  return { render, dispose: unsubscribe };
}
