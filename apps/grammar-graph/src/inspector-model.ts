/**
 * Schema-driven inspector: fields come from `declaration.properties` and
 * `ui.properties`; edits map to `updateProperty` / `setRenderProperty`.
 * For a selected target it shows dialect, template, deployment bindings, and
 * the environment keys those bindings require.
 */
import type { SemanticEditRequest, WorkspaceDeclaration, WorkspaceModel, WorkspaceTarget, WorkspaceUiNode } from "@slopmissle/dsl";
import { resolveOperations, type ResolvedOperations } from "./edit-resolution.js";
import { findDeclaration, findUiNode, type StudioState } from "./store.js";

export interface InspectorField {
  key: string;
  value: string;
  editable: boolean;
  /** Present when the field is absent on the node but valid for its kind. */
  placeholder?: string | undefined;
  options?: readonly string[] | undefined;
}

export interface InspectorConnection { declarationId: string; stableId: string; name: string; kind: string; direction: "→" | "←"; reference: string }

export interface TargetPresentation {
  name: string;
  dialect: string;
  template: string | undefined;
  renderer: string | undefined;
  host: string | undefined;
  designSystemId: string | undefined;
  deploymentId: string | undefined;
  environment: string | undefined;
  bindings: Array<{ kind: string; adapterId: string; adapterName: string; environmentKeys: string[] }>;
  environmentKeys: string[];
}

export interface InspectorPresentation {
  empty: boolean;
  kind?: string;
  name?: string;
  location?: string;
  stableId?: string;
  owner?: { name: string; stableId: string } | undefined;
  fields: InspectorField[];
  target?: TargetPresentation | undefined;
  connections: InspectorConnection[];
}

/** Optional scalar properties per render primitive, offered as empty editable fields. */
export const renderNodeSchema: Record<string, Array<{ key: string; options?: readonly string[] }>> = {
  stack: [{ key: "direction", options: ["vertical", "horizontal"] }, { key: "gap" }, { key: "padding" }, { key: "align", options: ["start", "center", "end", "stretch"] }, { key: "style" }],
  grid: [{ key: "columns" }, { key: "gap" }, { key: "style" }],
  scroll: [{ key: "direction", options: ["vertical", "horizontal", "both"] }],
  text: [{ key: "text" }, { key: "style" }, { key: "emphasis", options: ["low", "regular", "high"] }, { key: "tone", options: ["neutral", "accent", "positive", "warning", "critical"] }, { key: "density", options: ["compact", "comfortable"] }],
  button: [{ key: "label" }, { key: "style" }, { key: "emphasis", options: ["low", "regular", "high"] }, { key: "tone", options: ["neutral", "accent", "positive", "warning", "critical"] }, { key: "density", options: ["compact", "comfortable"] }],
  form: [{ key: "title" }, { key: "style" }],
  asset: [{ key: "style" }],
  image: [{ key: "style" }],
};

const readOnlyRenderProperties = new Set(["identity", "name", "component", "handler", "action", "variants"]);

function scalarText(value: unknown): string {
  return Array.isArray(value) ? value.join(", ") : String(value);
}

export function targetPresentation(model: WorkspaceModel, target: WorkspaceTarget): TargetPresentation {
  const bindings = target.bindings.map((binding) => ({
    kind: binding.kind,
    adapterId: binding.adapterId,
    adapterName: model.declarations.find((declaration) => declaration.id === binding.adapterId)?.name ?? binding.adapterId.split(":").at(-1)!,
    environmentKeys: binding.environmentKeys,
  }));
  return {
    name: target.name,
    dialect: target.dialect,
    template: target.template,
    renderer: target.renderer,
    host: target.host,
    designSystemId: target.designSystemId,
    deploymentId: target.deploymentId,
    environment: target.environment,
    bindings,
    environmentKeys: [...new Set(bindings.flatMap((binding) => binding.environmentKeys))],
  };
}

function uiFields(node: WorkspaceUiNode): InspectorField[] {
  const fields: InspectorField[] = Object.entries(node.properties).map(([key, value]) => ({
    key,
    value: scalarText(value),
    editable: !readOnlyRenderProperties.has(key),
    options: renderNodeSchema[node.kind]?.find((entry) => entry.key === key)?.options,
  }));
  for (const entry of renderNodeSchema[node.kind] ?? []) {
    if (node.properties[entry.key] === undefined) fields.push({ key: entry.key, value: "", editable: true, placeholder: `add ${entry.key}`, options: entry.options });
  }
  return fields;
}

function declarationFields(declaration: WorkspaceDeclaration): InspectorField[] {
  return Object.entries(declaration.properties).map(([key, value]) => ({ key, value: scalarText(value), editable: !Array.isArray(value) }));
}

function connectionsOf(model: WorkspaceModel, declaration: WorkspaceDeclaration): InspectorConnection[] {
  return model.references.flatMap((reference) => {
    if (reference.from !== declaration.id && reference.to !== declaration.id) return [];
    const otherId = reference.from === declaration.id ? reference.to : reference.from;
    const other = model.declarations.find((candidate) => candidate.id === otherId);
    if (!other) return [];
    return [{ declarationId: other.id, stableId: other.stableId, name: other.name, kind: other.kind, direction: reference.from === declaration.id ? "→" as const : "←" as const, reference: reference.kind }];
  });
}

export function inspectorPresentation(state: Pick<StudioState, "model" | "selection">): InspectorPresentation {
  const { model } = state;
  const stableId = state.selection.stableId;
  if (!stableId) return { empty: true, fields: [], connections: [] };
  const declaration = findDeclaration(model, stableId);
  if (declaration) {
    const target = model.targets.find((candidate) => candidate.id === declaration.id);
    return {
      empty: false,
      kind: `${declaration.extern ? "extern " : ""}${declaration.kind} · ${declaration.category}`,
      name: declaration.name,
      location: `${declaration.stableId} · line ${declaration.span.line}`,
      stableId: declaration.stableId,
      fields: declarationFields(declaration),
      target: target ? targetPresentation(model, target) : undefined,
      connections: connectionsOf(model, declaration),
    };
  }
  const located = findUiNode(model, stableId);
  if (located) {
    return {
      empty: false,
      kind: `${located.node.kind} · render node`,
      name: located.node.stableId,
      location: `${located.node.path} · line ${located.node.span.line}`,
      stableId: located.node.stableId,
      owner: { name: located.declaration.name, stableId: located.declaration.stableId },
      fields: uiFields(located.node),
      connections: [],
    };
  }
  return { empty: false, kind: "Unknown selection", name: stableId, location: "Not present in the current model", stableId, fields: [], connections: [] };
}

function coerce(value: string): string | number | boolean {
  if (/^-?\d+$/.test(value)) return Number(value);
  if (value === "true" || value === "false") return value === "true";
  return value;
}

/** Operations for editing one inspector field; an empty value clears a render property. */
export function propertyEditOperations(state: Pick<StudioState, "model" | "selection" | "sourceVersion">, key: string, value: string): ResolvedOperations | undefined {
  const stableId = state.selection.stableId;
  if (!stableId) return undefined;
  const base = { operationId: crypto.randomUUID(), targetStableId: stableId, expectedSourceVersion: state.sourceVersion };
  const declaration = findDeclaration(state.model, stableId);
  if (declaration) {
    if (declaration.properties[key] !== undefined && scalarText(declaration.properties[key]) === value) return undefined;
    if (key === "name") return value && value !== declaration.name ? { operations: [{ ...base, kind: "renameDeclaration", payload: { name: value } }], assumptions: [] } : undefined;
    return { operations: [{ ...base, kind: "updateProperty", payload: { path: key, value } }], assumptions: [] };
  }
  const located = findUiNode(state.model, stableId);
  if (!located || readOnlyRenderProperties.has(key)) return undefined;
  const current = located.node.properties[key];
  const trimmed = value.trim();
  if ((current === undefined && trimmed === "") || (current !== undefined && String(current) === trimmed)) return undefined;
  const operation: SemanticEditRequest = { ...base, kind: "setRenderProperty", payload: trimmed === "" ? { property: key } : { property: key, value: coerce(trimmed) } };
  return resolveOperations(state.model, [operation]);
}
