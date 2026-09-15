/**
 * Integration for the flow tier: rail, strip, app tier, search and cell detail.
 *
 * These were built independently against frozen contracts, so this is the only
 * module that knows about all of them. It owns the surface state — which flow
 * is open, or which app family — and keeps the decomposition in sync with the
 * compiled workspace model.
 *
 * NAVIGATION IS ONE GESTURE. The rail, the app tier and the search palette all
 * emit one bubbling `studio:navigate` event; this listens once, sets the
 * surface, raises the Flows tab and replays the per-flow selection the rail
 * remembered. A click must never appear to do nothing, which is exactly what
 * happens if the Source tab is showing and nobody raises Flows.
 */
import { mountAppTier, type AppTierHandle } from "./app-tier.js";
import { mountCellDetail, type CellDetailPanel } from "./cell-detail.js";
import { decompose, type Flow, type FlowDecomposition } from "./flow-model.js";
import type { Proposer } from "./proposals.js";
import { mountRail, navigationEventName, type RailHandle, type StudioNavigation, type StudioSurface } from "./rail.js";
import { mountSearch, type SearchHandle } from "./search.js";
import { mountStrip, stripSelectEvent, type StripPanel, type StripSelectDetail } from "./strip.js";
import type { StudioStore } from "./store.js";

export interface FlowSurfaceElements {
  rail: HTMLElement;
  strip: HTMLElement;
  appTier: HTMLElement;
  /** Host for the expanded column detail. Omitted leaves the panel unmounted. */
  cellDetail?: HTMLElement | undefined;
  /** Host for the search palette. Defaults to document.body when omitted. */
  search?: HTMLElement | undefined;
}

export interface FlowSurfaceOptions {
  /** Required for the editing gestures in the cell detail. */
  proposer?: Proposer | undefined;
  /** Raises the Flows tab. Defaults to clicking the tab button in the document. */
  raiseFlows?: (() => void) | undefined;
  /** Called when the rail's `+` asks for a new flow. */
  onDeclareFlow?: (() => void) | undefined;
}

export interface FlowSurfacePanel {
  /** The surface currently open. */
  surface(): StudioSurface;
  dispose(): void;
}

const emptyDecomposition = (): FlowDecomposition => ({
  contractVersion: 1,
  flows: [],
  appTier: { things: [], screens: [], moves: [], rules: [], reactions: [], look: [], plumbing: [] },
  unplaced: [],
  duplication: 0,
  coverage: 0,
});

/**
 * The flow model is young and runs over every declaration on each compile. A
 * throw here must never take the studio down with it, so it degrades to an
 * empty decomposition and the rest of the studio carries on.
 */
function safeDecompose(store: StudioStore): FlowDecomposition {
  try {
    return decompose(store.getState().model);
  } catch {
    return emptyDecomposition();
  }
}

/** The default tab raise: click the Flows tab if some other tab is showing. */
export function raiseFlowTab(doc: Document = document): void {
  const tab = doc.querySelector<HTMLButtonElement>('.surface-tabs button[data-surface="flow"]');
  if (!tab || tab.classList.contains("active")) return;
  tab.click();
}

export function mountFlowSurface(store: StudioStore, elements: FlowSurfaceElements, options: FlowSurfaceOptions = {}): FlowSurfacePanel {
  let decomposition = safeDecompose(store);
  let surface: StudioSurface = { kind: "app" };

  const flowById = (id: string): Flow | undefined => decomposition.flows.find((flow) => flow.id === id);
  const flowName = (id: string): string => flowById(id)?.name ?? id;
  const raise = options.raiseFlows ?? (() => raiseFlowTab(elements.rail.ownerDocument));

  const strip: StripPanel = mountStrip(elements.strip, store, { flowName });
  const railHandle: RailHandle = mountRail(elements.rail, { decomposition, surface }, { styles: false });
  const appTierHandle: AppTierHandle = mountAppTier(elements.appTier, { decomposition }, { styles: false });
  const searchHandle: SearchHandle = mountSearch(elements.search ?? elements.rail.ownerDocument.body, { decomposition }, { styles: false });
  const cellDetail: CellDetailPanel | undefined = elements.cellDetail && options.proposer
    ? mountCellDetail(elements.cellDetail, store, options.proposer, { flowName })
    : undefined;

  /** Show exactly one of the two centre surfaces. */
  function applySurface(): void {
    const isFlow = surface.kind === "flow";
    elements.strip.hidden = !isFlow;
    elements.appTier.hidden = isFlow;
    const open = surface.kind === "flow" ? flowById(surface.flowId) : undefined;
    strip.setFlow(open);
    cellDetail?.setFlow(open);
  }

  function render(): void {
    const selection = store.getState().selection.stableId;
    railHandle.update({ decomposition, surface, selection });
    appTierHandle.update(surface.kind === "app" && surface.family
      ? { decomposition, selection, focusFamily: surface.family }
      : { decomposition, selection });
    searchHandle.update({ decomposition });
    applySurface();
  }

  /** Identity of a surface, so we can tell a real move from a re-render. */
  const surfaceKey = (value: StudioSurface): string =>
    value.kind === "flow" ? `flow:${value.flowId}` : `catalogue:${value.family ?? ""}`;

  /**
   * Selecting toggles. Clicking the selected thing again clears it, which is
   * the only way to deselect - without this the selection sticks for good.
   */
  function toggleSelection(stableId: string): void {
    const current = store.getState().selection.stableId;
    store.dispatch({
      type: "select",
      stableId: current === stableId ? undefined : stableId,
      origin: "inspector",
    });
  }

  function onNavigate(event: Event): void {
    const detail = (event as CustomEvent<StudioNavigation>).detail;
    if (!detail) return;
    if (detail.type === "declareFlow") { options.onDeclareFlow?.(); return; }

    const moved = surfaceKey(detail.surface) !== surfaceKey(surface);
    surface = detail.surface;

    // Raise the Flows tab ONLY when the surface actually moved. Raising on
    // every navigate - a bare selection included - made the Source and Preview
    // tabs impossible to stay on: any click yanked you back here.
    if (moved) raise();

    if (detail.select !== undefined) {
      toggleSelection(detail.select);
    } else if (moved && detail.surface.kind === "flow") {
      // Returning to a flow lands where you were. Only on an actual move, and
      // never overriding a selection the user just made, or a cleared one
      // comes straight back.
      const remembered = railHandle.rememberedSelection(detail.surface.flowId);
      if (remembered !== undefined) {
        store.dispatch({ type: "select", stableId: remembered, origin: "inspector" });
      }
    }
    render();
  }

  /** Clicking a cell expands its column in the detail panel and selects it. */
  function onStripSelect(event: Event): void {
    const detail = (event as CustomEvent<StripSelectDetail>).detail;
    if (!detail) return;
    toggleSelection(detail.stableId);
    if (store.getState().selection.stableId !== undefined) cellDetail?.openForKind(detail.kind);
  }

  const doc = elements.rail.ownerDocument;
  doc.addEventListener(navigationEventName, onNavigate);
  elements.strip.addEventListener(stripSelectEvent, onStripSelect);

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.model !== previous.model) {
      decomposition = safeDecompose(store);
      // A recompile can retire the open flow; fall back to the app tier.
      if (surface.kind === "flow" && !flowById(surface.flowId)) surface = { kind: "app" };
    }
    render();
  });

  render();

  return {
    surface: () => surface,
    dispose: () => {
      doc.removeEventListener(navigationEventName, onNavigate);
      elements.strip.removeEventListener(stripSelectEvent, onStripSelect);
      unsubscribe();
      cellDetail?.dispose();
      searchHandle.dispose();
      appTierHandle.dispose();
      railHandle.dispose();
      strip.dispose();
    },
  };
}
