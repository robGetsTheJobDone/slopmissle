/**
 * The flow strip: one entry point rendered as four fixed columns.
 *
 * Positions never move. TRIGGER, ACTIONS, CHANGES and THEN are always present
 * and always in that order, including when a column holds nothing - a blank
 * beat renders visibly blank with a quiet label rather than being padded,
 * hidden or collapsed away.
 *
 * The panel is read-only against the store. It never dispatches: selection,
 * the shared-with lookup and the create-this affordance are emitted as
 * `CustomEvent`s on the container, and integration is wired elsewhere.
 */
import type { Flow, FlowMember } from "./flow-model.js";
import type { Label } from "./labels.js";
import type { StudioStore } from "./store.js";
import { findDeclaration } from "./store.js";
import {
  stripLayout,
  stripSummary,
  stripView,
  type StripCell,
  type StripCellState,
  type StripColumnView,
  type StripDeclarationInfo,
} from "./strip-model.js";

/** `strip:select` - a cell was clicked. */
export interface StripSelectDetail { id: string; stableId: string; kind: string }
/** `strip:shared` - the shared-with badge was opened. */
export interface StripSharedDetail { id: string; stableId: string; flowIds: string[] }
/** `strip:create` - the one-click create affordance on an unresolved reference. */
export interface StripCreateDetail { id: string; kind: string; name: string }

export const stripSelectEvent = "strip:select";
export const stripSharedEvent = "strip:shared";
export const stripCreateEvent = "strip:create";

export interface StripOptions {
  /** The flow to render. Also settable later through `setFlow`. */
  flow?: Flow | undefined;
  /** Label resolver override; defaults to the label layer with a keyword echo. */
  label?: ((kind: string) => Label) | undefined;
  /** Per-member disabled / impacted / unresolved state. */
  state?: ((member: FlowMember) => StripCellState | undefined) | undefined;
  /** Member count past which columns collapse to counts. */
  budget?: number | undefined;
  /** Container width provider; defaults to the element, then the window. */
  width?: (() => number) | undefined;
  /** Human names for the other flows behind a shared-with badge. */
  flowName?: ((flowId: string) => string) | undefined;
}

export interface StripPanel {
  element: HTMLElement;
  render(): void;
  setFlow(flow: Flow | undefined): void;
  dispose(): void;
}

function text<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, value: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = value;
  return node;
}

export function mountStrip(container: HTMLElement, store: StudioStore, options: StripOptions = {}): StripPanel {
  let flow = options.flow;
  const expanded = new Set<StripColumnView["column"]>();
  const openShared = new Set<string>();

  const measure = (): number => options.width?.() ?? container.clientWidth ?? 0;
  const nameOf = (flowId: string): string => options.flowName?.(flowId) ?? flowId;

  const declaration = (member: FlowMember): StripDeclarationInfo | undefined => {
    const found = findDeclaration(store.getState().model, member.id) ?? findDeclaration(store.getState().model, member.stableId);
    return found ? { kind: found.kind, name: found.name } : undefined;
  };

  function emit<T>(type: string, detail: T): void {
    container.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true }));
  }

  function renderCell(cell: StripCell, selected: string | undefined): HTMLElement {
    const article = document.createElement("article");
    article.className = "flow-strip-cell";
    article.dataset.id = cell.id;
    article.dataset.stableId = cell.stableId;
    article.dataset.kind = cell.kind;
    article.classList.toggle("is-disabled", cell.disabled);
    article.classList.toggle("is-unresolved", cell.unresolved);
    article.classList.toggle("is-impacted", cell.impacted);
    article.classList.toggle("is-selected", selected !== undefined && selected === cell.stableId);

    const main = document.createElement("button");
    main.type = "button";
    main.className = "flow-strip-cell-main";
    main.title = cell.label.gloss || cell.label.keyword;
    // Human phrase primary, canonical keyword beneath it, permanently. No toggle.
    main.append(
      text("strong", "flow-strip-human", cell.label.human),
      text("span", "flow-strip-name", cell.name),
      text("code", "flow-strip-keyword", cell.label.keyword),
    );
    main.onclick = () => emit<StripSelectDetail>(stripSelectEvent, { id: cell.id, stableId: cell.stableId, kind: cell.kind });
    article.append(main);

    if (cell.impacted) {
      const marker = text("span", "flow-strip-impact", "changed elsewhere");
      marker.title = "Another flow changed this declaration since you last looked";
      article.append(marker);
    }

    if (cell.shared) {
      const open = openShared.has(cell.id);
      const badge = document.createElement("button");
      badge.type = "button";
      badge.className = "flow-strip-shared";
      badge.textContent = `shared ×${cell.sharedWith.length}`;
      badge.setAttribute("aria-expanded", String(open));
      badge.onclick = () => {
        if (openShared.has(cell.id)) openShared.delete(cell.id);
        else openShared.add(cell.id);
        emit<StripSharedDetail>(stripSharedEvent, { id: cell.id, stableId: cell.stableId, flowIds: cell.sharedWith });
        render();
      };
      article.append(badge);
      const list = document.createElement("ul");
      list.className = "flow-strip-shared-list";
      list.hidden = !open;
      for (const flowId of cell.sharedWith) list.append(text("li", "flow-strip-shared-item", nameOf(flowId)));
      article.append(list);
    }

    if (cell.unresolved) {
      const create = document.createElement("button");
      create.type = "button";
      create.className = "flow-strip-create";
      create.textContent = `Create ${cell.label.keyword}`;
      create.onclick = () => emit<StripCreateDetail>(stripCreateEvent, { id: cell.id, kind: cell.kind, name: cell.name });
      article.append(create);
    }
    return article;
  }

  function renderColumn(view: StripColumnView, selected: string | undefined): HTMLElement {
    const section = document.createElement("section");
    section.className = "flow-strip-column";
    section.dataset.column = view.column;
    section.classList.toggle("is-empty", view.empty);
    section.classList.toggle("is-collapsed", view.collapsed);

    const head = document.createElement("header");
    head.className = "flow-strip-column-head";
    head.append(text("h3", "flow-strip-column-title", view.heading), text("span", "flow-strip-column-count", String(view.count)));
    section.append(head);

    const body = document.createElement("div");
    body.className = "flow-strip-cells";
    if (view.empty) {
      // Visibly blank. Never padded, never removed from the DOM.
      body.append(text("p", "flow-strip-blank", view.blankLabel));
    } else if (view.collapsed) {
      const expand = document.createElement("button");
      expand.type = "button";
      expand.className = "flow-strip-collapsed";
      expand.textContent = `${view.count} declaration${view.count === 1 ? "" : "s"}`;
      expand.title = "Over the one-screen budget. Expand this column.";
      expand.onclick = () => { expanded.add(view.column); render(); };
      body.append(expand);
    } else {
      for (const cell of view.cells) body.append(renderCell(cell, selected));
    }
    section.append(body);
    return section;
  }

  function render(): void {
    container.replaceChildren();
    container.classList.add("flow-strip-host");
    if (!flow) {
      container.append(text("p", "flow-strip-none", "No flow selected."));
      return;
    }
    const state = store.getState();
    const view = stripView(flow, {
      declaration,
      ...(options.state ? { state: options.state } : {}),
      ...(options.label ? { label: options.label } : {}),
      ...(options.budget === undefined ? {} : { budget: options.budget }),
      expanded: [...expanded],
    });

    const root = document.createElement("div");
    root.className = "flow-strip";
    root.dataset.rootKind = view.rootKind;
    root.dataset.flowId = view.flowId;
    root.classList.toggle("is-suggested", view.suggested);
    root.classList.toggle("is-over-budget", view.overBudget);

    const head = document.createElement("header");
    head.className = "flow-strip-head";
    head.append(text("h2", "flow-strip-name-heading", view.flowName), text("p", "flow-strip-meta", stripSummary(view)));
    root.append(head);

    const columns = document.createElement("div");
    columns.className = "flow-strip-columns";
    const layout = stripLayout(measure());
    columns.dataset.layout = layout;
    columns.classList.toggle("is-stacked", layout === "stacked");
    for (const column of view.columns) columns.append(renderColumn(column, state.selection.stableId));
    root.append(columns);
    container.append(root);
  }

  const onResize = (): void => render();
  if (typeof window !== "undefined") window.addEventListener("resize", onResize);

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.model !== previous.model || state.selection !== previous.selection) render();
  });

  render();

  return {
    element: container,
    render,
    setFlow(next) {
      flow = next;
      expanded.clear();
      openShared.clear();
      render();
    },
    dispose() {
      unsubscribe();
      if (typeof window !== "undefined") window.removeEventListener("resize", onResize);
    },
  };
}
