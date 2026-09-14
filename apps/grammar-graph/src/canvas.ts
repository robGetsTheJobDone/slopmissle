/**
 * Visual canvas: one card per component/view with its render tree. Rows are
 * derived by `canvas-model.ts`; drag-and-drop reorders siblings through a
 * `reorderRenderNode` proposal.
 */
import { canvasSurfaces, reorderOperation } from "./canvas-model.js";
import type { Proposer } from "./proposals.js";
import type { StudioStore } from "./store.js";

const dragType = "text/slopmissle-stable-id";

export interface CanvasPanel { render(): void; dispose(): void }

export function mountCanvas(store: StudioStore, container: HTMLElement, proposer: Proposer): CanvasPanel {
  function applySelection(): void {
    const selected = store.getState().selection.stableId;
    for (const item of container.querySelectorAll<HTMLElement>("[data-stable-id]")) {
      item.classList.toggle("selected", item.dataset.stableId === selected);
    }
  }

  function render(): void {
    const surfaces = canvasSurfaces(store.getState().model);
    container.replaceChildren();
    if (!surfaces.length) {
      const empty = document.createElement("div");
      empty.className = "canvas-empty";
      empty.innerHTML = "<span>◇</span><h2>No interface declarations</h2><p>Add a component or view to begin visually editing.</p>";
      container.append(empty);
      return;
    }
    for (const surface of surfaces) {
      const card = document.createElement("article");
      card.className = "surface-card";
      card.dataset.stableId = surface.declaration.stableId;
      const heading = document.createElement("header");
      const kind = document.createElement("span");
      kind.textContent = surface.declaration.kind;
      const name = document.createElement("strong");
      name.textContent = surface.declaration.name;
      const id = document.createElement("small");
      id.textContent = surface.declaration.stableId;
      heading.append(kind, name, id);
      heading.onclick = () => store.dispatch({ type: "select", stableId: surface.declaration.stableId, origin: "canvas" });
      card.append(heading);
      const tree = document.createElement("div");
      tree.className = "component-tree";
      for (const row of surface.rows) {
        const button = document.createElement("button");
        button.style.paddingLeft = `${12 + row.depth * 16}px`;
        button.dataset.stableId = row.node.stableId;
        button.draggable = !row.derived;
        const label = document.createElement("span");
        label.textContent = row.node.kind;
        const summary = document.createElement("small");
        summary.textContent = row.summary || (row.derived ? "derived node" : row.node.stableId);
        button.append(label, summary);
        button.onclick = () => store.dispatch({ type: "select", stableId: row.node.stableId, origin: "canvas" });
        button.ondragstart = (event) => event.dataTransfer?.setData(dragType, row.node.stableId);
        button.ondragover = (event) => event.preventDefault();
        button.ondrop = (event) => {
          event.preventDefault();
          const moved = event.dataTransfer?.getData(dragType);
          if (!moved) return;
          const state = store.getState();
          const operation = reorderOperation(state.model, moved, row.node.stableId, state.sourceVersion);
          if (operation) void proposer.propose("Reorder render node", "visual", [operation]);
        };
        tree.append(button);
      }
      card.append(tree);
      container.append(card);
    }
    applySelection();
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (state.model !== previous.model) render();
    else if (state.selection !== previous.selection) applySelection();
  });
  render();
  return { render, dispose: unsubscribe };
}
