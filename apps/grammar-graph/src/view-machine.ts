/**
 * The studio's view state machine. Pure, headless, no DOM, no store.
 *
 * WHY
 * View state was spread across five owners: the store's `selection`, the flow
 * coordinator's local `surface` variable, the centre tabs' `.active` classes,
 * the rail's remembered-selection map, and the preview's own notion of what it
 * was showing. Nothing reconciled them, which produced exactly the bugs seen:
 *
 *   - every navigate raised the Flows tab, so Source and Preview could not be
 *     opened at all;
 *   - selection could not be cleared, because something replayed it on the
 *     next render;
 *   - the same click produced different results depending on which surface
 *     happened to have been rendered last.
 *
 * This module is the only owner. The frontend renders `ViewState` and sends
 * `ViewEvent`s back. It may hold no view state of its own.
 *
 * THREE RULES THAT FIX THE BUGS, and every transition must honour them:
 *   1. Selecting NEVER changes the tab. Only an explicit tab event does.
 *   2. Selection is always clearable, and selecting the same id again clears it.
 *   3. `detail` is DERIVED from selection on read. It is never stored, so it
 *      cannot disagree with the selection it describes.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields or new event
 * members only.
 */
import type { Category } from "./ontology.js";
import type { FlowDecomposition } from "./flow-model.js";
import { focusFor, type FocusTarget } from "./focus.js";
import type { WorkspaceModel } from "@slopmissle/dsl";

export const viewMachineContractVersion = 1;

/** Which centre tab is showing. Independent of `surface`. */
export type Tab = "flows" | "source" | "preview";
export const tabs: readonly Tab[] = ["flows", "source", "preview"];

/** What the Flows tab is pointed at. Independent of `tab`. */
export type Surface =
  | { kind: "flow"; flowId: string }
  | { kind: "catalogue"; category?: Category | undefined };

/** Where a selection came from, for origin-aware rendering. */
export type SelectionOrigin = "rail" | "strip" | "catalogue" | "search" | "preview" | "source" | "detail";

export interface Selection {
  stableId: string;
  origin: SelectionOrigin;
}

/** A preview condition is a STATE OF THE DATA, never a place you navigate to. */
export type PreviewCondition = "ready" | "loading" | "empty" | "error" | "unauthorized";

export interface ViewState {
  tab: Tab;
  surface: Surface;
  selection?: Selection | undefined;
  /** Catalogue filter. Narrows what is listed; never hides the surface. */
  filter?: Category | undefined;
  chatOpen: boolean;
  previewCondition: PreviewCondition;
  /** Per-flow selection memory, so returning to a flow restores where you were. */
  remembered: Readonly<Record<string, string>>;
}

export type ViewEvent =
  /** Explicit tab change. The ONLY thing that may change `tab`. */
  | { type: "tab"; tab: Tab }
  | { type: "openFlow"; flowId: string }
  | { type: "openCatalogue"; category?: Category | undefined }
  /** Selecting the currently selected id clears it. */
  | { type: "select"; stableId: string; origin: SelectionOrigin }
  | { type: "clearSelection" }
  | { type: "filter"; category?: Category | undefined }
  | { type: "toggleChat" }
  | { type: "previewCondition"; condition: PreviewCondition }
  /** A recompile: retire a surface whose flow no longer exists. */
  | { type: "modelChanged"; decomposition: FlowDecomposition };

/**
 * The origin a RESTORED selection reports.
 *
 * `remembered` stores a stableId and nothing else, so the origin a selection
 * originally carried is not recoverable. A restored selection is always shown
 * inside the flow it was remembered for, and the strip is what draws a flow's
 * members, so `strip` is the only origin that cannot lie about where the
 * highlight will appear. Rule 2 does not depend on origin - selecting the same
 * id again clears it whatever origin either side carries - so a restored
 * selection is still clearable by clicking the very thing it highlights.
 */
const restoredOrigin: SelectionOrigin = "strip";

export function initialViewState(): ViewState {
  return {
    tab: "flows",
    // The catalogue, not a flow: on first open nothing has been compiled, so
    // naming a flow here would be a guess that the first `modelChanged` would
    // have to retire.
    surface: { kind: "catalogue", category: undefined },
    selection: undefined,
    filter: undefined,
    chatOpen: false,
    // Nothing has compiled yet. `ready` would claim a preview exists.
    previewCondition: "loading",
    remembered: {},
  };
}

/**
 * Write (or erase) one flow's remembered selection.
 *
 * Returns the SAME map reference when nothing changes, so callers can compare
 * by identity and return the same `ViewState` for a no-op.
 */
function withRemembered(
  remembered: Readonly<Record<string, string>>,
  flowId: string,
  stableId: string | undefined,
): Readonly<Record<string, string>> {
  const current = remembered[flowId];
  if (stableId === undefined) {
    if (current === undefined) return remembered;
    const next = { ...remembered };
    delete next[flowId];
    return next;
  }
  if (current === stableId) return remembered;
  return { ...remembered, [flowId]: stableId };
}

/**
 * Leaving a flow records where the person was in it.
 *
 * An absent selection erases the memory rather than leaving the previous one
 * standing: returning must not resurrect a selection that was deliberately
 * dismissed.
 */
function rememberOnLeave(state: ViewState): Readonly<Record<string, string>> {
  if (state.surface.kind !== "flow") return state.remembered;
  return withRemembered(state.remembered, state.surface.flowId, state.selection?.stableId);
}

/** Pure reducer. Same state and event always produce the same next state. */
export function reduceView(state: ViewState, event: ViewEvent): ViewState {
  switch (event.type) {
    // RULE 1. This is the only case in this function that writes `tab`.
    case "tab":
      return state.tab === event.tab ? state : { ...state, tab: event.tab };

    case "openFlow": {
      // Re-opening the flow already open changes nothing at all, including the
      // selection: the person is already there, so restoring the memory over
      // their live selection would be the "replayed selection" bug again.
      if (state.surface.kind === "flow" && state.surface.flowId === event.flowId) return state;
      const remembered = rememberOnLeave(state);
      const restored = remembered[event.flowId];
      // No memory for this flow means entering it with nothing selected. The
      // alternative - carrying the previous surface's selection in - is exactly
      // what made the same click behave differently depending on where you had
      // just been.
      const selection: Selection | undefined =
        restored === undefined ? undefined : { stableId: restored, origin: restoredOrigin };
      return { ...state, surface: { kind: "flow", flowId: event.flowId }, selection, remembered };
    }

    case "openCatalogue": {
      const remembered = rememberOnLeave(state);
      const category = event.category;
      // DECISION, where the contract left a choice. `filter` is the person's
      // own narrowing control; `surface.category` is where navigation pointed.
      // Opening the catalogue AT a category sets both. Opening it with no
      // category clears the surface's category, and clears `filter` only when
      // `filter` is still exactly the category navigation last put there - i.e.
      // the filter was navigation's doing, not the person's. A filter they set
      // themselves survives, because "show me the catalogue" is not "throw away
      // my filter".
      const navigationCategory = state.surface.kind === "catalogue" ? state.surface.category : undefined;
      const filter =
        category ??
        (state.filter !== undefined && state.filter === navigationCategory ? undefined : state.filter);
      if (
        state.surface.kind === "catalogue" &&
        state.surface.category === category &&
        state.filter === filter &&
        remembered === state.remembered
      ) {
        return state;
      }
      return { ...state, surface: { kind: "catalogue", category }, filter, remembered };
    }

    // RULE 2. Selecting the currently selected id clears it, whatever origin
    // either side carries: a person clicking the same thing twice means "not
    // that", however they reached it the second time.
    case "select": {
      const clearing = state.selection?.stableId === event.stableId;
      const remembered =
        state.surface.kind === "flow"
          ? withRemembered(state.remembered, state.surface.flowId, clearing ? undefined : event.stableId)
          : state.remembered;
      const selection: Selection | undefined = clearing ? undefined : { stableId: event.stableId, origin: event.origin };
      return { ...state, selection, remembered };
    }

    case "clearSelection": {
      if (state.selection === undefined) return state;
      // Erase the flow's memory too, or returning resurrects what was just
      // dismissed.
      const remembered =
        state.surface.kind === "flow" ? withRemembered(state.remembered, state.surface.flowId, undefined) : state.remembered;
      return { ...state, selection: undefined, remembered };
    }

    case "filter":
      // Narrows the listing only. It never moves the surface and never moves
      // the tab.
      return state.filter === event.category ? state : { ...state, filter: event.category };

    case "toggleChat":
      return { ...state, chatOpen: !state.chatOpen };

    // A condition of the DATA. It may not move the tab, the surface or the
    // selection: an empty or failing preview is not a place you navigated to.
    case "previewCondition":
      return state.previewCondition === event.condition ? state : { ...state, previewCondition: event.condition };

    case "modelChanged": {
      const live = new Set(event.decomposition.flows.map((flow) => flow.id));
      let remembered = state.remembered;
      const dead = Object.keys(remembered).filter((flowId) => !live.has(flowId));
      if (dead.length > 0) {
        const next = { ...remembered };
        for (const flowId of dead) delete next[flowId];
        remembered = next;
      }
      // A surface pointing at a flow that no longer exists retires to the
      // catalogue. `filter` is left alone: the recompile is not a reason to
      // discard what the person was narrowing to.
      const surface: Surface =
        state.surface.kind === "flow" && !live.has(state.surface.flowId)
          ? { kind: "catalogue", category: undefined }
          : state.surface;
      // DECISION, where the contract left a choice. The selection is never
      // cleared here. A decomposition cannot tell a deleted declaration from a
      // preview render node (which is not a flow member or an app-tier entry
      // and never was), so "does this still resolve?" is unanswerable from the
      // event alone. `detailTarget` derives through `focusFor`, which falls
      // back to a source target for an id it does not know, so a stale
      // selection degrades into something viewable instead of being silently
      // dismissed - and a selection that still resolves is untouched, which is
      // what the contract requires.
      if (surface === state.surface && remembered === state.remembered) return state;
      return { ...state, surface, remembered };
    }
  }
}

/**
 * The detail target for the current selection, derived on read.
 * `undefined` when nothing is selected - the panel then renders nothing at all
 * rather than an empty shell.
 */
export function detailTarget(
  state: ViewState,
  model: WorkspaceModel,
  decomposition: FlowDecomposition,
): FocusTarget | undefined {
  // RULE 3. Derived, never stored, so it cannot disagree with the selection it
  // describes.
  const selection = state.selection;
  if (!selection) return undefined;
  return focusFor(selection.stableId, model, decomposition);
}

/** The flow currently open, if the surface is a flow and it still exists. */
export function openFlowId(state: ViewState, decomposition: FlowDecomposition): string | undefined {
  if (state.surface.kind !== "flow") return undefined;
  const flowId = state.surface.flowId;
  return decomposition.flows.some((flow) => flow.id === flowId) ? flowId : undefined;
}

export interface ViewStore {
  getState(): ViewState;
  send(event: ViewEvent): ViewState;
  subscribe(listener: (state: ViewState, previous: ViewState, event: ViewEvent) => void): () => void;
}

export function createViewStore(initial: ViewState = initialViewState()): ViewStore {
  let state = initial;
  const listeners = new Set<(state: ViewState, previous: ViewState, event: ViewEvent) => void>();
  return {
    getState: () => state,
    send(event: ViewEvent): ViewState {
      const previous = state;
      const next = reduceView(previous, event);
      // Identity, not deep equality: `reduceView` returns the same reference
      // for a no-op precisely so subscribers can skip the work.
      if (next === previous) return state;
      state = next;
      for (const listener of [...listeners]) listener(next, previous, event);
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
