/**
 * Makes planned operations satisfiable against the grammar before they reach
 * the worker. The one known constraint today: `emphasis`, `tone`, and
 * `density` are written after `style "variant"`, so setting them on a node
 * without a style must first insert one. The assumption is reported so the
 * proposal drawer can show it.
 */
import type { SemanticEditRequest, WorkspaceModel, WorkspaceUiNode } from "@slopmissle/dsl";
import { findUiNode, walkUi } from "./store.js";

export const styleDependentProperties = new Set(["emphasis", "tone", "density"]);
const preferredVariants = ["title", "item-title", "lede", "muted", "card"];

/** A style variant already present in the source, preferring common text variants; `title` when none exist. */
export function defaultStyleVariant(model: WorkspaceModel, node?: WorkspaceUiNode): string {
  const present = new Set<string>();
  for (const declaration of model.declarations) walkUi(declaration.ui, (candidate) => { if (typeof candidate.properties.style === "string" && (!node || candidate.kind === node.kind)) present.add(candidate.properties.style); });
  return preferredVariants.find((variant) => present.has(variant)) ?? [...present][0] ?? "title";
}

export interface ResolvedOperations { operations: SemanticEditRequest[]; assumptions: string[] }

export function resolveOperations(model: WorkspaceModel, operations: SemanticEditRequest[]): ResolvedOperations {
  const output: SemanticEditRequest[] = [];
  const assumptions: string[] = [];
  const styled = new Set<string>();
  for (const operation of operations) {
    const property = operation.payload.property;
    if (operation.kind === "setRenderProperty" && property === "style" && operation.payload.value) styled.add(operation.targetStableId);
    if (operation.kind === "applyDesignToken") styled.add(operation.targetStableId);
    if (operation.kind === "setRenderProperty" && typeof property === "string" && styleDependentProperties.has(property) && operation.payload.value !== undefined && !styled.has(operation.targetStableId)) {
      const located = findUiNode(model, operation.targetStableId);
      if (located && located.node.properties.style === undefined) {
        const variant = defaultStyleVariant(model, located.node);
        output.push({ operationId: `${operation.operationId}:style`, kind: "setRenderProperty", targetStableId: operation.targetStableId, expectedSourceVersion: operation.expectedSourceVersion, payload: { property: "style", value: variant } });
        assumptions.push(`${located.node.kind} ${operation.targetStableId} had no style; inserted style "${variant}" so ${property} ${String(operation.payload.value)} is valid.`);
        styled.add(operation.targetStableId);
      }
    }
    output.push(operation);
  }
  return { operations: output, assumptions };
}
