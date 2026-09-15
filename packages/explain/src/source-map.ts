/**
 * Stable id to source range.
 *
 * Ships with the compile response rather than being added later: every Explain
 * ref has to be traceable to a range from the start, or identity gets
 * retrofitted at much higher cost once the editor exists.
 */
import type { WorkspaceModel } from "@slopmissle/dsl";

export interface SourceRange {
  start: number;
  end: number;
  line: number;
  column: number;
}

export type SourceMap = Record<string, SourceRange>;

export function sourceMapOf(model: WorkspaceModel): SourceMap {
  const map: SourceMap = {};
  const add = (stableId: string, span: SourceRange): void => {
    if (!map[stableId]) map[stableId] = span;
  };

  for (const declaration of model.declarations) {
    add(declaration.stableId, declaration.span);
    // Render nodes are clicked far more often than declarations are.
    const walk = (nodes: typeof declaration.ui): void => {
      for (const node of nodes) {
        add(node.stableId, node.span);
        walk(node.children);
      }
    };
    walk(declaration.ui);
  }
  return map;
}
