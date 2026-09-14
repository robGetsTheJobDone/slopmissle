/**
 * Payload requirements per semantic edit kind, consumed by the copilot plan
 * schema in build.mjs (through tsx) and by the copilot proposal resolver.
 *
 * Kept as a type-only dependency on @slopmissle/dsl so build.mjs can load it
 * without pulling Langium into the build process. `satisfies` fails the
 * typecheck when `semanticEditKinds` gains or loses a member; tests assert the
 * key order matches the contract.
 */
import type { SemanticEditKind } from "@slopmissle/dsl";

export const semanticEditPayloadSchema = {
  createDeclaration: ["source"],
  replaceDeclaration: ["source"],
  deleteDeclaration: [],
  renameDeclaration: ["name"],
  updateProperty: ["path"],
  connectDeclarations: ["property", "value"],
  disconnectDeclarations: ["property", "value"],
  addField: ["name", "type"],
  bindQuery: ["property", "value"],
  bindAction: ["value"],
  moveToSlot: [],
  wrapLayout: [],
  changeVariant: ["value"],
  applyDesignToken: ["token"],
  setVisibilityPermission: ["value"],
  addStateBoundary: ["state"],
  extractComponent: ["name"],
  createDeploymentBinding: ["property", "value"],
  setRenderProperty: ["property"],
  insertRenderNode: ["source"],
  deleteRenderNode: [],
  reorderRenderNode: ["index"],
} as const satisfies Record<SemanticEditKind, readonly string[]>;

export const semanticEditKinds = Object.keys(semanticEditPayloadSchema) as SemanticEditKind[];

/** Every payload field any kind may carry; the plan schema exposes them all as nullable strings. */
export const semanticPayloadFields = [
  "source", "name", "type", "path", "value", "property", "token", "slot",
  "beforeStableId", "parentStableId", "layout", "state", "label", "identity", "index",
] as const;

/** Fields whose logical type is a number (the planner sends strings; the resolver coerces). */
export const numericPayloadFields = ["index"] as const;

export function missingPayloadFields(kind: SemanticEditKind, payload: Record<string, unknown>): string[] {
  const missing: string[] = semanticEditPayloadSchema[kind].filter((field) => payload[field] === undefined || payload[field] === null || payload[field] === "");
  if (kind === "moveToSlot" && !payload.slot && !payload.beforeStableId) missing.push("slot or beforeStableId");
  return missing;
}
