import type { WorkspaceModel } from "@slopmissle/dsl";
import type { ProjectMap } from "@slopmissle/explain/envelope";

export interface ProjectRoute {
  name: string;
  path: string;
  viewId?: string;
  viewName: string;
  start: boolean;
}

export interface ProjectNode {
  id: string;
  name: string;
  kind: string;
}

export interface ProjectLink {
  from: string;
  to: string;
  kind: string;
}

export function projectMapOf(model: WorkspaceModel): ProjectMap {
  const byDeclarationId = new Map(model.declarations.map((item) => [item.id, item]));
  return {
    routes: model.routes.map(({ name, path, viewId, viewName, start, label, requiredCapability, tab }) => ({ name, path, viewName, ...(viewId ? { viewId } : {}), start, ...(label ? { label } : {}), ...(requiredCapability ? { requiredCapability } : {}), tab })),
    nodes: model.declarations.map((item) => ({ id: item.stableId, name: item.name, kind: item.kind })),
    links: model.references.flatMap((reference) => {
      const from = byDeclarationId.get(reference.from);
      const to = byDeclarationId.get(reference.to);
      return from && to ? [{ from: from.stableId, to: to.stableId, kind: reference.kind }] : [];
    }),
  };
}
