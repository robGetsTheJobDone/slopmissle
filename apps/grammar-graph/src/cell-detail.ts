/**
 * Cell detail: the expanded view of one strip column.
 *
 * This replaces the old inspector. The inspector was a fourth column that
 * showed whatever was last clicked anywhere in the studio; this opens in place,
 * under the strip, for the column you expanded, and shows only what that beat
 * holds.
 *
 * Every declaration renders human label primary with the canonical keyword
 * beneath it, permanently and with no toggle, plus the gloss and the
 * shared-with list. Section 05's four gestures are direct controls here: one
 * click inside the column where the edit belongs, never a modal and never a
 * trip to another surface. Type slots are pickers, name slots are free text —
 * constraining types survived the scaffold coming off, constraining syntax
 * inverted and left people worse.
 *
 * Nothing is written to the source: every gesture goes through `proposals.ts`,
 * so the compiler validates it and the consequence drawer tiers it first.
 */
import type { SemanticEditRequest } from "@slopmissle/dsl";
import { mountDetailSurface, type DetailSurface } from "./detail-surface.js";
import { columnOf, flowContractVersion, type Flow, type FlowColumn, type FlowDecomposition, type FlowMember } from "./flow-model.js";
import { focusFor } from "./focus.js";
import { labelFor, type Label } from "./labels.js";
import type { Proposer } from "./proposals.js";
import { findDeclaration, type StudioStore } from "./store.js";
import { stripHeadings } from "./strip-model.js";

/** Field types offered by the `Add a field` picker. The grammar's primitives. */
export const fieldTypes: readonly string[] = ["string", "integer", "decimal", "boolean", "date", "timestamp"];

/** A slot in a gesture form: free text for names, a picker for everything typed. */
interface Slot {
  key: string;
  label: string;
  /** `undefined` means free text. Otherwise the options, resolved per render. */
  options?: (state: PickerContext) => Array<{ value: string; label: string }>;
}

interface PickerContext {
  /** Every declaration in the workspace, by kind. */
  byKind(...kinds: string[]): Array<{ value: string; label: string }>;
  /** Declarations that are members of the open flow, by kind. */
  inFlow(...kinds: string[]): Array<{ value: string; label: string }>;
}

export interface Gesture {
  id: string;
  label: string;
  column: FlowColumn;
  /** Which declarations may be the edit target. */
  target: { label: string; kinds: readonly string[]; flowOnly: boolean };
  slots: readonly Slot[];
  /** Builds the payload for the semantic edit from the filled slots. */
  payload(values: Record<string, string>): Record<string, unknown>;
  kind: SemanticEditRequest["kind"];
  title(values: Record<string, string>): string;
}

/**
 * The four gestures of spec section 05. Each lives in exactly one column and
 * nowhere else, so a gesture is always found where its effect lands.
 */
export const gestures: readonly Gesture[] = [
  {
    id: "add-field",
    label: "Add a field",
    column: "changes",
    target: { label: "Thing", kinds: ["entity", "trait", "event", "type"], flowOnly: false },
    slots: [
      { key: "name", label: "Name" },
      { key: "type", label: "Type", options: () => fieldTypes.map((value) => ({ value, label: value })) },
    ],
    kind: "addField",
    payload: (values) => ({ name: values["name"] ?? "", type: values["type"] ?? "string" }),
    title: (values) => `Add field ${values["name"] ?? ""}`,
  },
  {
    id: "add-button",
    label: "Add a button",
    column: "actions",
    target: { label: "Screen", kinds: ["view", "component"], flowOnly: true },
    slots: [
      { key: "label", label: "Label" },
      { key: "action", label: "Action", options: (context) => context.byKind("action") },
    ],
    kind: "insertRenderNode",
    payload: (values) => ({ source: `button ${JSON.stringify(values["label"] ?? "Button")} dispatches ${values["action"] ?? ""}` }),
    title: (values) => `Add button ${values["label"] ?? ""}`,
  },
  {
    id: "gate-action",
    label: "Gate an action",
    column: "actions",
    target: { label: "Screen", kinds: ["view", "navigation", "component"], flowOnly: true },
    slots: [{ key: "value", label: "Who can", options: (context) => context.byKind("capability") }],
    kind: "setVisibilityPermission",
    payload: (values) => ({ value: values["value"] ?? "" }),
    title: (values) => `Gate on ${values["value"] ?? ""}`,
  },
  {
    id: "add-consequence",
    label: "Add a consequence",
    column: "then",
    target: { label: "Handler", kinds: ["mutation", "action", "workflow", "job", "agent", "subscription"], flowOnly: true },
    slots: [{ key: "value", label: "Event", options: (context) => context.byKind("event") }],
    kind: "connectDeclarations",
    payload: (values) => ({ property: "emits", value: values["value"] ?? "" }),
    title: (values) => `Emit ${values["value"] ?? ""}`,
  },
];

export interface CellDetailOptions {
  flow?: Flow | undefined;
  /** Human names for the other flows behind a shared-with list. */
  flowName?: ((flowId: string) => string) | undefined;
  label?: ((kind: string) => Label) | undefined;
  /**
   * The current decomposition, so a selection that is NOT in the open column
   * can still be routed by `focusFor`. Without it the fallback still renders -
   * it just cannot name the owning flow.
   */
  decomposition?: (() => FlowDecomposition | undefined) | undefined;
  /** Open another flow's column, from the fallback's flow target. */
  onOpenFlow?: ((flowId: string, column: FlowColumn) => void) | undefined;
  /** Test seam: skip the fallback surface's stylesheet link. */
  styles?: boolean | undefined;
}

/** Used when no decomposition is supplied: routing still has to work. */
const noFlows: FlowDecomposition = {
  contractVersion: flowContractVersion,
  flows: [],
  appTier: { things: [], screens: [], moves: [], rules: [], reactions: [], look: [], plumbing: [] },
  unplaced: [],
  duplication: 0,
  coverage: 0,
};

export interface CellDetailPanel {
  element: HTMLElement;
  /** Open a column's detail. `undefined` closes the panel. */
  open(column: FlowColumn | undefined): void;
  column(): FlowColumn | undefined;
  setFlow(flow: Flow | undefined): void;
  /** Open the column that holds this declaration kind, if any. */
  openForKind(kind: string): void;
  render(): void;
  dispose(): void;
}

function text<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, value: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

function operationId(): string {
  const source = globalThis.crypto;
  return source && "randomUUID" in source ? source.randomUUID() : `op-${Math.random().toString(36).slice(2)}`;
}

export function mountCellDetail(host: HTMLElement, store: StudioStore, proposer: Proposer, options: CellDetailOptions = {}): CellDetailPanel {
  let flow = options.flow;
  let column: FlowColumn | undefined;
  let openGesture: string | undefined;
  const label = options.label ?? labelFor;
  const nameOf = (flowId: string): string => options.flowName?.(flowId) ?? flowId;

  /**
   * The fix for the dead click. A selection that is not in the open column -
   * a Rule, a Thing, a token, or a Move belonging to some other flow - used to
   * render nothing at all. It now routes through `focusFor` to the surface its
   * family deserves, mounted under the column detail rather than replacing it.
   */
  let fallbackHost: HTMLElement | undefined;
  let fallback: DetailSurface | undefined;

  function decompositionNow(): FlowDecomposition {
    return options.decomposition?.() ?? noFlows;
  }

  function ensureFallback(): DetailSurface {
    if (!fallbackHost) {
      fallbackHost = document.createElement("div");
      fallbackHost.className = "cell-detail-fallback";
    }
    if (!fallback) {
      fallback = mountDetailSurface(fallbackHost, {
        source: () => {
          const state = store.getState();
          return { model: state.model, theme: state.theme, decomposition: options.decomposition?.() };
        },
        label,
        ...(options.onOpenFlow ? { onOpenFlow: options.onOpenFlow } : {}),
        ...(options.styles === undefined ? {} : { styles: options.styles }),
      });
    }
    return fallback;
  }

  function pickerContext(): PickerContext {
    const model = store.getState().model;
    const option = (kinds: readonly string[], pool: typeof model.declarations) =>
      pool.filter((entry) => kinds.includes(entry.kind)).map((entry) => ({ value: entry.name, label: `${entry.name} · ${entry.kind}` }));
    const memberIds = new Set((flow?.members ?? []).map((member) => member.id));
    return {
      byKind: (...kinds) => option(kinds, model.declarations),
      inFlow: (...kinds) => option(kinds, model.declarations.filter((entry) => memberIds.has(entry.id))),
    };
  }

  /** Declarations eligible as the target of a gesture, newest model each time. */
  function targets(gesture: Gesture): Array<{ value: string; label: string }> {
    const model = store.getState().model;
    const memberIds = new Set((flow?.members ?? []).map((member) => member.id));
    return model.declarations
      .filter((entry) => gesture.target.kinds.includes(entry.kind))
      .filter((entry) => !gesture.target.flowOnly || memberIds.has(entry.id))
      .map((entry) => ({ value: entry.stableId, label: `${entry.name} · ${entry.kind}` }));
  }

  function renderEntry(member: FlowMember): HTMLElement {
    const model = store.getState().model;
    const declaration = findDeclaration(model, member.id) ?? findDeclaration(model, member.stableId);
    const kind = declaration?.kind ?? member.id.split(":")[0] ?? "declaration";
    const resolved = label(kind);
    const item = document.createElement("li");
    item.className = "cell-detail-entry";
    item.dataset["stableId"] = member.stableId;
    item.classList.toggle("is-selected", store.getState().selection.stableId === member.stableId);
    // Human phrase primary, canonical keyword beneath it. Permanently, no toggle.
    item.append(
      text("strong", "cell-detail-human", resolved.human),
      text("span", "cell-detail-name", declaration?.name ?? member.id),
      text("code", "cell-detail-keyword", resolved.keyword),
      text("p", "cell-detail-gloss", resolved.gloss),
    );
    if (member.sharedWith.length) {
      item.append(text("span", "cell-detail-shared", `shared with ${member.sharedWith.map(nameOf).join(", ")}`));
    }
    return item;
  }

  function renderForm(gesture: Gesture): HTMLElement {
    const form = document.createElement("form");
    form.className = "cell-detail-form";
    form.dataset["gesture"] = gesture.id;
    const context = pickerContext();
    const values: Record<string, string> = {};

    const targetSelect = document.createElement("select");
    targetSelect.setAttribute("aria-label", gesture.target.label);
    for (const entry of targets(gesture)) {
      const option = document.createElement("option");
      option.value = entry.value;
      option.textContent = entry.label;
      targetSelect.append(option);
    }
    const targetLabel = document.createElement("label");
    targetLabel.append(document.createTextNode(gesture.target.label), targetSelect);
    form.append(targetLabel);

    for (const slot of gesture.slots) {
      const field = document.createElement("label");
      field.append(document.createTextNode(slot.label));
      if (slot.options) {
        // Type slots are pickers.
        const select = document.createElement("select");
        select.name = slot.key;
        for (const entry of slot.options(context)) {
          const option = document.createElement("option");
          option.value = entry.value;
          option.textContent = entry.label;
          select.append(option);
        }
        values[slot.key] = select.value;
        select.onchange = () => { values[slot.key] = select.value; };
        field.append(select);
      } else {
        // Name slots are free text.
        const input = document.createElement("input");
        input.type = "text";
        input.name = slot.key;
        input.required = true;
        values[slot.key] = "";
        input.oninput = () => { values[slot.key] = input.value; };
        field.append(input);
      }
      form.append(field);
    }

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "primary";
    submit.textContent = gesture.label;
    form.append(submit);

    form.onsubmit = (event) => {
      event.preventDefault();
      const state = store.getState();
      const targetStableId = targetSelect.value;
      if (!targetStableId) return;
      const request: SemanticEditRequest = {
        operationId: operationId(),
        kind: gesture.kind,
        targetStableId,
        expectedSourceVersion: state.sourceVersion,
        payload: gesture.payload(values),
      };
      openGesture = undefined;
      void proposer.propose(gesture.title(values), "visual", [request]);
      render();
    };
    return form;
  }

  /**
   * Render the routed surface for the current selection, unless that
   * declaration is already on screen in the expanded column.
   */
  function renderFallback(): void {
    const state = store.getState();
    const stableId = state.selection.stableId;
    const shown =
      flow && column ? flow.byColumn[column].some((member) => member.stableId === stableId) : false;
    if (!stableId || shown) {
      fallback?.show(undefined);
      return;
    }
    const surface = ensureFallback();
    surface.show(focusFor(stableId, state.model, decompositionNow()));
    if (fallbackHost) host.append(fallbackHost);
  }

  function render(): void {
    host.replaceChildren();
    if (!flow || !column) {
      renderFallback();
      return;
    }
    const root = document.createElement("div");
    root.className = "cell-detail";
    root.dataset["column"] = column;

    const head = document.createElement("header");
    head.className = "cell-detail-head";
    head.append(text("h3", "cell-detail-title", stripHeadings[column]));
    const close = document.createElement("button");
    close.type = "button";
    close.className = "cell-detail-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close cell detail");
    close.onclick = () => { column = undefined; openGesture = undefined; render(); };
    head.append(close);
    root.append(head);

    const members = flow.byColumn[column];
    if (members.length === 0) {
      root.append(text("p", "cell-detail-empty", "no consequences"));
    } else {
      const list = document.createElement("ul");
      list.className = "cell-detail-list";
      for (const member of members) list.append(renderEntry(member));
      root.append(list);
    }

    const available = gestures.filter((gesture) => gesture.column === column);
    if (available.length) {
      const bar = document.createElement("div");
      bar.className = "cell-detail-gestures";
      for (const gesture of available) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cell-detail-gesture";
        button.dataset["gesture"] = gesture.id;
        button.textContent = gesture.label;
        button.classList.toggle("is-open", openGesture === gesture.id);
        button.onclick = () => { openGesture = openGesture === gesture.id ? undefined : gesture.id; render(); };
        bar.append(button);
      }
      root.append(bar);
      const open = available.find((gesture) => gesture.id === openGesture);
      if (open) root.append(renderForm(open));
    }

    host.append(root);
    renderFallback();
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.model !== previous.model || state.selection !== previous.selection) render();
  });

  render();

  return {
    element: host,
    open(next) { column = next; openGesture = undefined; render(); },
    column: () => column,
    setFlow(next) { flow = next; column = undefined; openGesture = undefined; render(); },
    openForKind(kind) {
      const found = columnOf(kind);
      if (found) { column = found; openGesture = undefined; render(); }
    },
    render,
    dispose() { unsubscribe(); fallback?.dispose(); fallback = undefined; fallbackHost = undefined; host.replaceChildren(); },
  };
}
