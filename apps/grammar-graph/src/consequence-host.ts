/**
 * Wires the consequence drawer to the proposal lifecycle.
 *
 * Classification runs on the main thread but needs no parser: both workspace
 * models are already computed by the compiler worker (the current one on the
 * store, the proposed one on the proposal), so this imports
 * `classifyConsequence` rather than `classifyEdit` and keeps Langium out of
 * the page bundle.
 *
 * A report is only shown once the proposal has compiled. Classifying a
 * proposal that does not yet compile would describe consequences of source
 * that can never be applied.
 */
import { mountConsequenceDrawer, type ConsequenceDrawer } from "./consequence.js";
import { classifyConsequence, type ConsequenceReport } from "./safety.js";
import type { StudioStore } from "./store.js";

export interface ConsequenceHost {
  /** The report currently on screen, for tests and integration. */
  report(): ConsequenceReport | undefined;
  dispose(): void;
}

export function mountConsequenceHost(store: StudioStore, element: HTMLElement): ConsequenceHost {
  let current: ConsequenceReport | undefined;

  const drawer: ConsequenceDrawer = mountConsequenceDrawer(element, {
    accept: () => {
      const proposal = store.getState().proposal;
      if (!proposal || proposal.validation !== "passed") return;
      store.dispatch({ type: "proposalAccepted", time: Date.now() });
      store.dispatch({ type: "aiStatus", status: { tone: "ready", text: "Changes accepted and applied to the .slop source." } });
    },
    reject: () => store.dispatch({ type: "proposalDismissed" }),
  });

  function classify(): ConsequenceReport | undefined {
    const state = store.getState();
    const proposal = state.proposal;
    if (!proposal || proposal.validation !== "passed" || !proposal.afterModel) return undefined;
    try {
      return classifyConsequence(state.model, proposal.afterModel, { changedStableIds: proposal.changedStableIds });
    } catch {
      // A classifier failure must never block the proposal drawer behind it.
      return undefined;
    }
  }

  function render(): void {
    current = classify();
    drawer.render(current);
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.proposal !== previous.proposal) render();
  });

  render();

  return {
    report: () => current,
    dispose: () => {
      unsubscribe();
      drawer.dispose();
    },
  };
}
