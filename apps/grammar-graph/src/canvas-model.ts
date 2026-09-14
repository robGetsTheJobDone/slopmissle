/**
 * Component tree rows for the visual canvas, derived from `declaration.ui`.
 */
import type { SemanticEditRequest, WorkspaceDeclaration, WorkspaceModel, WorkspaceUiNode } from "@slopmissle/dsl";
import { findUiNode, walkUi } from "./store.js";

export interface CanvasRow { node: WorkspaceUiNode; depth: number; summary: string; derived: boolean }
export interface CanvasSurface { declaration: WorkspaceDeclaration; rows: CanvasRow[] }

export function nodeSummary(node: WorkspaceUiNode): string {
  const { properties } = node;
  const parts: string[] = [];
  for (const key of ["text", "label", "title", "name", "component", "direction", "columns", "state"]) {
    const value = properties[key];
    if (value !== undefined) parts.push(key === "text" || key === "label" || key === "title" ? String(value) : `${key} ${String(value)}`);
  }
  if (typeof properties.style === "string") parts.push(`style "${properties.style}"`);
  if (properties.emphasis !== undefined) parts.push(`emphasis ${String(properties.emphasis)}`);
  return parts.join(" · ");
}

export function canvasSurfaces(model: WorkspaceModel): CanvasSurface[] {
  return model.declarations.filter((declaration) => declaration.ui.length > 0).map((declaration) => {
    const rows: CanvasRow[] = [];
    walkUi(declaration.ui, (node, _parent, depth) => rows.push({ node, depth, summary: nodeSummary(node), derived: node.stableId.includes("#") }));
    return { declaration, rows };
  });
}

/** Drag-to-reorder: move `movedId` to the position of `droppedOnId` when both share a parent. */
export function reorderOperation(model: WorkspaceModel, movedId: string, droppedOnId: string, expectedSourceVersion: number): SemanticEditRequest | undefined {
  if (movedId === droppedOnId) return undefined;
  const moved = findUiNode(model, movedId);
  const dropped = findUiNode(model, droppedOnId);
  if (!moved || !dropped || moved.declaration !== dropped.declaration || moved.parent !== dropped.parent) return undefined;
  return { operationId: crypto.randomUUID(), kind: "reorderRenderNode", targetStableId: movedId, expectedSourceVersion, payload: { index: dropped.index } };
}
