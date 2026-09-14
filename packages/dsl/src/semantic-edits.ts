/**
 * Semantic edits: typed operations against stable ids that produce text edits.
 * Backed by the Langium CST, never by regex over raw source.
 *
 * CONTRACT — implemented in this file. Types are frozen for parallel work;
 * extend with optional fields / new operation kinds only.
 */

export const semanticEditKinds = [
  "createDeclaration",
  "replaceDeclaration",
  "deleteDeclaration",
  "renameDeclaration",
  "updateProperty",
  "connectDeclarations",
  "disconnectDeclarations",
  "addField",
  "bindQuery",
  "bindAction",
  "moveToSlot",
  "wrapLayout",
  "changeVariant",
  "applyDesignToken",
  "setVisibilityPermission",
  "addStateBoundary",
  "extractComponent",
  "createDeploymentBinding",
  /** Set/clear a scalar property on a UI node (emphasis, gap, direction, style, text...). */
  "setRenderProperty",
  /** Insert a UI node at a path inside a component/view render tree. */
  "insertRenderNode",
  /** Delete a UI node by stable id. */
  "deleteRenderNode",
  /** Reorder a UI node among siblings. */
  "reorderRenderNode",
] as const;

export type SemanticEditKind = (typeof semanticEditKinds)[number];

export interface SemanticEditRequest {
  operationId: string;
  kind: SemanticEditKind;
  /** Declaration or UI node stable id. */
  targetStableId: string;
  expectedSourceVersion: number;
  payload: Record<string, unknown>;
}

export interface SemanticTextEdit {
  start: number;
  end: number;
  text: string;
}

export interface SemanticEditResult {
  source: string;
  edits: SemanticTextEdit[];
  changedStableIds: string[];
  /** Operations that revert this edit against the resulting source. */
  inverse: SemanticEditRequest[];
}

export class SemanticEditError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SemanticEditError";
  }
}

/** Validate an untrusted value into a request. Throws SemanticEditError("INVALID_OPERATION"). */
export function parseSemanticEditRequest(_value: unknown): SemanticEditRequest {
  throw new SemanticEditError("NOT_IMPLEMENTED", "parseSemanticEditRequest is not implemented yet");
}

/** Apply one edit request to source. Pure. Throws SemanticEditError on failure. */
export function applySemanticEdit(_source: string, _request: SemanticEditRequest): SemanticEditResult {
  throw new SemanticEditError("NOT_IMPLEMENTED", "applySemanticEdit is not implemented yet");
}

/** Apply a batch atomically: all edits succeed or none are returned. */
export function applySemanticEdits(_source: string, _requests: SemanticEditRequest[]): SemanticEditResult {
  throw new SemanticEditError("NOT_IMPLEMENTED", "applySemanticEdits is not implemented yet");
}
