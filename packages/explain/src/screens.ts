/**
 * The render tree of a screen, carried through to the studio.
 *
 * "What fills the screen" listed the data a view depends on but never showed
 * the view. The tree is already in the workspace model; this narrows it to what
 * a wireframe needs and keeps the stable ids so every node still clicks
 * through to its source.
 */
import type { WorkspaceModel, WorkspaceUiNode } from "@slopmissle/dsl";

export const screensVersion = 1;

export interface ScreenNode {
  stableId: string;
  /** stack, text, button, repeat, instance, field, asset, when, slot… */
  kind: string;
  /** Scalar properties: text, label, direction, gap, style, emphasis. */
  properties: Record<string, string | number | boolean>;
  children: ScreenNode[];
}

export interface ScreenView {
  stableId: string;
  name: string;
  /** `view` or `component`. */
  kind: string;
  /** The view's declared title, when it has one. */
  title?: string;
  nodes: ScreenNode[];
}

function toNode(node: WorkspaceUiNode): ScreenNode {
  return {
    stableId: node.stableId,
    kind: node.kind,
    properties: node.properties,
    children: node.children.map(toNode),
  };
}

/** Every view and component in the application, keyed by stable id. */
export function screensOf(model: WorkspaceModel): Record<string, ScreenView> {
  const screens: Record<string, ScreenView> = {};
  for (const declaration of model.declarations) {
    if (declaration.kind !== "view" && declaration.kind !== "component") continue;
    if (declaration.ui.length === 0) continue;
    const title = declaration.properties["title"];
    screens[declaration.stableId] = {
      stableId: declaration.stableId,
      name: declaration.name,
      kind: declaration.kind,
      ...(typeof title === "string" ? { title } : {}),
      nodes: declaration.ui.map(toNode),
    };
  }
  return screens;
}
