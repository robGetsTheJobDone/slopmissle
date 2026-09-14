/**
 * Proposal drawer: the only place accepted source changes. Shows the typed
 * operations, the assumptions the resolver had to make, the compiler
 * validation, the source diff, and before/after previews.
 */
import { previewProtocol, previewUpdateMessage } from "./preview-host.js";
import type { Proposer } from "./proposals.js";
import type { Proposal, StudioStore } from "./store.js";

export interface DrawerElements {
  drawer: HTMLElement;
  title: HTMLElement;
  operationCount: HTMLElement;
  changed: HTMLElement;
  validation: HTMLElement;
  assumptions: HTMLElement;
  operations: HTMLElement;
  before: HTMLElement;
  after: HTMLElement;
  beforeFrame: HTMLIFrameElement;
  afterFrame: HTMLIFrameElement;
  accept: HTMLButtonElement;
  reject: HTMLElement;
  close: HTMLElement;
  status: HTMLElement;
}

export interface ProposalSummary {
  operationCount: string;
  changed: string;
  validation: string;
  statusClass: string;
  statusText: string;
  acceptDisabled: boolean;
}

export function proposalSummary(proposal: Proposal): ProposalSummary {
  const count = `${proposal.operations.length} typed operation${proposal.operations.length === 1 ? "" : "s"}`;
  const changed = `${proposal.changedStableIds.length} changed declaration${proposal.changedStableIds.length === 1 ? "" : "s"}`;
  if (proposal.validation === "pending") {
    return { operationCount: count, changed, validation: "Patch valid · compiling proposal…", statusClass: "ai-status status-working", statusText: "Compiling proposal…", acceptDisabled: true };
  }
  if (proposal.validation === "passed") {
    return { operationCount: count, changed, validation: "Compiler, UI IR, and renderer capabilities valid", statusClass: "ai-status status-ready", statusText: "Proposal validated. Review the diff, then accept.", acceptDisabled: false };
  }
  const messages = proposal.diagnostics.map((diagnostic) => diagnostic.message).join(" · ");
  return { operationCount: count, changed, validation: `Rejected · ${messages}`, statusClass: "ai-status status-error", statusText: messages, acceptDisabled: true };
}

export function mountProposalDrawer(store: StudioStore, elements: DrawerElements, proposer: Proposer): { render(): void; dispose(): void } {
  const origin = window.location.origin;

  function postComparison(proposal: Proposal): void {
    const state = store.getState();
    const before = previewUpdateMessage(state);
    if (before) elements.beforeFrame.contentWindow?.postMessage(before, origin);
    if (!proposal.afterUi) return;
    const after = previewUpdateMessage(state, { ui: proposal.afterUi, application: proposal.afterApplication });
    if (after) elements.afterFrame.contentWindow?.postMessage({ ...after, protocol: previewProtocol }, origin);
  }

  function render(): void {
    const proposal = store.getState().proposal;
    elements.drawer.hidden = !proposal;
    if (!proposal) return;
    const summary = proposalSummary(proposal);
    elements.title.textContent = proposal.title;
    elements.operationCount.textContent = summary.operationCount;
    elements.changed.textContent = summary.changed;
    elements.validation.textContent = summary.validation;
    elements.status.hidden = false;
    elements.status.className = summary.statusClass;
    elements.status.textContent = summary.statusText;
    elements.accept.disabled = summary.acceptDisabled;
    elements.assumptions.replaceChildren();
    elements.assumptions.hidden = proposal.assumptions.length === 0;
    for (const assumption of proposal.assumptions) {
      const item = document.createElement("p");
      item.className = "assumption";
      item.textContent = assumption;
      elements.assumptions.append(item);
    }
    elements.before.textContent = proposal.before;
    elements.after.textContent = proposal.after;
    elements.operations.replaceChildren();
    proposal.operations.forEach((operation, index) => {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.dataset.operationIndex = String(index);
      const body = document.createElement("span");
      const kind = document.createElement("strong");
      kind.textContent = operation.kind;
      const detail = document.createElement("small");
      detail.textContent = `${operation.targetStableId} · ${JSON.stringify(operation.payload)}`;
      body.append(kind, detail);
      label.append(checkbox, body);
      elements.operations.append(label);
    });
    requestAnimationFrame(() => postComparison(proposal));
  }

  function accept(): void {
    const proposal = store.getState().proposal;
    if (!proposal || proposal.validation !== "passed") return;
    const selected = [...elements.operations.querySelectorAll<HTMLInputElement>("input[data-operation-index]:checked")]
      .map((input) => proposal.operations[Number(input.dataset.operationIndex)]!);
    if (!selected.length) return;
    if (selected.length !== proposal.operations.length) {
      store.dispatch({ type: "proposalDismissed" });
      void proposer.propose(`${proposal.title} · partial`, proposal.origin, selected);
      return;
    }
    store.dispatch({ type: "proposalAccepted", time: Date.now() });
    store.dispatch({ type: "aiStatus", status: { tone: "ready", text: "Changes accepted and applied to the .slop source." } });
  }

  const dismiss = () => store.dispatch({ type: "proposalDismissed" });
  elements.accept.addEventListener("click", accept);
  elements.reject.addEventListener("click", dismiss);
  elements.close.addEventListener("click", dismiss);
  const unsubscribe = store.subscribe((state, previous) => { if (state.proposal !== previous.proposal) render(); });
  render();
  return {
    render,
    dispose() {
      unsubscribe();
      elements.accept.removeEventListener("click", accept);
      elements.reject.removeEventListener("click", dismiss);
      elements.close.removeEventListener("click", dismiss);
    },
  };
}

export function mountHistoryList(store: StudioStore, container: HTMLElement): () => void {
  function render(): void {
    const entries = [...store.getState().history.past].reverse();
    container.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No semantic edits accepted yet.";
      container.append(empty);
      return;
    }
    for (const entry of entries) {
      const article = document.createElement("article");
      article.className = "audit-item";
      const origin = document.createElement("span");
      origin.textContent = entry.origin;
      const title = document.createElement("strong");
      title.textContent = entry.title;
      const detail = document.createElement("small");
      detail.textContent = `${new Date(entry.time).toLocaleTimeString()} · ${entry.operations.map((operation) => operation.kind).join(", ")}`;
      article.append(origin, title, detail);
      container.append(article);
    }
  }
  const unsubscribe = store.subscribe((state, previous) => { if (state.history !== previous.history) render(); });
  render();
  return unsubscribe;
}
