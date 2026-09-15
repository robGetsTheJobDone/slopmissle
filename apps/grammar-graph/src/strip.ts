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
import { families, flowContractVersion, type Family, type Flow, type FlowDecomposition, type FlowMember } from "./flow-model.js";
import { flowIr, type FlowIr, type FlowIrGraph } from "./flow-ir.js";
import type { Label } from "./labels.js";
import type { StudioStore } from "./store.js";
import { findDeclaration } from "./store.js";
import {
  stripLayout,
  stripSummary,
  stripView,
  type StripCell,
  type StripCellState,
  type StripChainNode,
  type StripColumnView,
  type StripDeclarationInfo,
  type StripExitView,
} from "./strip-model.js";

/** `strip:select` - a cell was clicked. */
export interface StripSelectDetail { id: string; stableId: string; kind: string }
/** `strip:shared` - the shared-with badge was opened. */
export interface StripSharedDetail { id: string; stableId: string; flowIds: string[] }
/** `strip:create` - the one-click create affordance on an unresolved reference. */
export interface StripCreateDetail { id: string; kind: string; name: string }
/**
 * `strip:exit` - an exit chip was clicked. The strip never navigates itself and
 * never imports the shell; it says which flow the edge is addressed to and the
 * shell decides what that means.
 */
export interface StripExitDetail { fromId: string; kind: string; targetFlowId: string; targetFlowName: string }

export const stripSelectEvent = "strip:select";
export const stripSharedEvent = "strip:shared";
export const stripCreateEvent = "strip:create";
export const stripExitEvent = "strip:exit";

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
  /**
   * The decomposition this flow came from. Exits are addressed to a named flow,
   * so without it a chip can only show the flow id (or whatever `flowName`
   * resolves). Everything else renders the same.
   */
  decomposition?: FlowDecomposition | undefined;
  /**
   * The typed references the topology is read from. Defaults to the store's
   * model, which is populated by the compiler; a caller that already has a
   * model in hand (or a test with a hand-built graph) passes it directly.
   */
  graph?: FlowIrGraph | undefined;
  /** Topology override, for a caller that computed the IR once already. */
  ir?: FlowIr | undefined;
}

export interface StripPanel {
  element: HTMLElement;
  render(): void;
  setFlow(flow: Flow | undefined): void;
  dispose(): void;
}

/**
 * A decomposition holding just this flow, for a caller that has one flow and no
 * decomposition. Exits are computed from the members' own shared-with lists, so
 * they still appear; only the destination NAME has to fall back to the flow id.
 */
function soleFlow(flow: Flow): FlowDecomposition {
  const appTier = {} as Record<Family, never[]>;
  for (const family of families) appTier[family] = [];
  return { contractVersion: flowContractVersion, flows: [flow], appTier, unplaced: [], duplication: 1, coverage: 1 };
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
  const openChains = new Set<string>();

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

  /**
   * A chain, collapsed to its first hop. The head is always drawn; the rest is
   * behind a badge carrying the fan-out and the depth, and expands IN PLACE so
   * the column keeps its position. Fan-out renders as siblings, because that is
   * what it is: one event with three subscribers, not a three-step sequence.
   */
  function renderNode(node: StripChainNode, selected: string | undefined): HTMLElement {
    const cell = renderCell(node.cell, selected);
    if (node.children.length === 0) return cell;

    const chain = document.createElement("div");
    chain.className = "flow-strip-chain";
    chain.dataset.id = node.cell.id;
    const open = openChains.has(node.cell.id);
    chain.classList.toggle("is-open", open);
    chain.append(cell);

    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "flow-strip-chain-badge";
    badge.dataset.fanout = String(node.fanout);
    badge.dataset.depth = String(node.depth);
    badge.setAttribute("aria-expanded", String(open));
    badge.textContent = open
      ? "hide what follows"
      : `${node.fanout} next · ${node.depth} deep`;
    badge.title = `${node.fanout} declaration${node.fanout === 1 ? "" : "s"} hang off this one, ${node.depth} hop${node.depth === 1 ? "" : "s"} at the deepest`;
    badge.onclick = () => {
      if (openChains.has(node.cell.id)) openChains.delete(node.cell.id);
      else openChains.add(node.cell.id);
      render();
    };
    chain.append(badge);

    const children = document.createElement("div");
    children.className = "flow-strip-chain-children";
    children.hidden = !open;
    for (const child of node.children) children.append(renderNode(child, selected));
    chain.append(children);
    return chain;
  }

  function renderExits(exits: StripExitView[]): HTMLElement {
    const list = document.createElement("ul");
    list.className = "flow-strip-exits";
    for (const exit of exits) {
      const item = document.createElement("li");
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "flow-strip-exit";
      chip.dataset.kind = exit.kind;
      chip.dataset.flowId = exit.targetFlowId;
      chip.dataset.fromId = exit.fromId;
      const name = options.flowName?.(exit.targetFlowId) ?? exit.targetFlowName;
      chip.textContent = `${exit.kind} → ${name}`;
      chip.title = `${exit.fromId} ${exit.kind}s into ${name}`;
      chip.onclick = () =>
        emit<StripExitDetail>(stripExitEvent, {
          fromId: exit.fromId,
          kind: exit.kind,
          targetFlowId: exit.targetFlowId,
          targetFlowName: name,
        });
      item.append(chip);
      list.append(item);
    }
    return list;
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
      for (const node of view.nodes) body.append(renderNode(node, selected));
    }
    section.append(body);

    // Exits leave the column they leave from, addressed to a named flow. No
    // wire is routed: with declarations shared across flows at 1.68x, a wire
    // per target is unreadable long before it is wrong.
    if (view.exits.length > 0 && !view.collapsed) section.append(renderExits(view.exits));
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
    const decomposition = options.decomposition ?? soleFlow(flow);
    const ir = options.ir ?? flowIr(flow, decomposition, options.graph ?? state.model);
    const view = stripView(flow, {
      declaration,
      ...(options.state ? { state: options.state } : {}),
      ...(options.label ? { label: options.label } : {}),
      ...(options.budget === undefined ? {} : { budget: options.budget }),
      expanded: [...expanded],
      openChains: [...openChains],
      ir,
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

    // The loop does not go forward to THEN, so it is not a column: it is drawn
    // under the strip as a return to TRIGGER, labelled in plain language.
    if (view.loops.length > 0) {
      const loops = document.createElement("ul");
      loops.className = "flow-strip-loops";
      for (const loop of view.loops) {
        const item = document.createElement("li");
        item.className = "flow-strip-loop";
        item.dataset.kind = loop.kind;
        item.dataset.from = loop.fromId;
        item.dataset.to = loop.toId;
        item.append(text("span", "flow-strip-loop-arrow", "↩ back to TRIGGER"), text("span", "flow-strip-loop-label", loop.label));
        loops.append(item);
      }
      root.append(loops);
    }

    // Quiet, not an error. A flow that writes and refreshes nothing usually
    // means the screen sits still after the press, but a worker flow that
    // writes has no screen to refresh, so this is a smell and says so.
    if (view.missingRenderLoop) {
      const warning = text(
        "p",
        "flow-strip-warning",
        "this flow writes, and nothing here refreshes what the trigger reads",
      );
      warning.title = "Usually the screen will not update after the press. Not always: a worker flow has no screen.";
      root.append(warning);
    }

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
      openChains.clear();
      render();
    },
    dispose() {
      unsubscribe();
      if (typeof window !== "undefined") window.removeEventListener("resize", onResize);
    },
  };
}
