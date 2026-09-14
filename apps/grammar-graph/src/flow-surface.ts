/**
 * Integration for the flow tier: rail, strip, app tier and search.
 *
 * These four were built independently against frozen contracts, so this module
 * is the only place that knows about all of them. It owns the surface state -
 * which flow is open, or which app family - and keeps the decomposition in
 * sync with the compiled workspace model.
 *
 * Navigation is one gesture: zoom out to the app, zoom into a flow. Selection
 * inside a flow survives leaving and returning, because the rail remembers it
 * and replays it on the navigate event.
 */
import { mountAppTier, type AppTierHandle } from "./app-tier.js";
import { decompose, type Flow, type FlowDecomposition } from "./flow-model.js";
import { mountRail, navigationEventName, type RailHandle, type StudioNavigation, type StudioSurface } from "./rail.js";
import { mountSearch, type SearchHandle } from "./search.js";
import { mountStrip, type StripPanel } from "./strip.js";
import type { StudioStore } from "./store.js";

export interface FlowSurfaceElements {
  rail: HTMLElement;
  strip: HTMLElement;
  appTier: HTMLElement;
  /** Host for the search palette. Defaults to document.body when omitted. */
  search?: HTMLElement | undefined;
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

export function mountFlowSurface(store: StudioStore, elements: FlowSurfaceElements): FlowSurfacePanel {
  let decomposition = safeDecompose(store);
  let surface: StudioSurface = { kind: "app" };

  const flowById = (id: string): Flow | undefined => decomposition.flows.find((flow) => flow.id === id);
  const flowName = (id: string): string => flowById(id)?.name ?? id;

  const strip: StripPanel = mountStrip(elements.strip, store, { flowName });

  const railHandle: RailHandle = mountRail(elements.rail, { decomposition, surface }, { styles: false });
  const appTierHandle: AppTierHandle = mountAppTier(elements.appTier, { decomposition }, { styles: false });
  const searchHandle: SearchHandle = mountSearch(elements.search ?? document.body, { decomposition }, { styles: false });

  /**
   * The centre pane is tabbed (Flows / preview / canvas / graph). Navigating to
   * a flow from the rail or the search palette has to raise the Flows tab, or
   * the click appears to do nothing while another tab is showing.
   */
  function raiseFlowTab(): void {
    const tab = document.querySelector<HTMLButtonElement>('.surface-tabs button[data-surface="flow"]');
    if (!tab || tab.classList.contains("active")) return;
    tab.click();
  }

  /** Show exactly one of the two centre surfaces. */
  function applySurface(): void {
    const current = surface;
    const isFlow = current.kind === "flow";
    elements.strip.hidden = !isFlow;
    elements.appTier.hidden = isFlow;
    strip.setFlow(current.kind === "flow" ? flowById(current.flowId) : undefined);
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

  function onNavigate(event: Event): void {
    const detail = (event as CustomEvent<StudioNavigation>).detail;
    if (!detail) return;
    if (detail.type === "declareFlow") return;
    surface = detail.surface;
    raiseFlowTab();
    if (detail.select !== undefined) {
      store.dispatch({ type: "select", stableId: detail.select, origin: "inspector" });
    }
    render();
  }

  document.addEventListener(navigationEventName, onNavigate);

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
      document.removeEventListener(navigationEventName, onNavigate);
      unsubscribe();
      searchHandle.dispose();
      appTierHandle.dispose();
      railHandle.dispose();
      strip.dispose();
    },
  };
}
