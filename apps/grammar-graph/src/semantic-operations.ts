import { parseSlopmissleApplication } from "./slopmissle-parser.js";
import type { GrammarGraph, GrammarNode } from "./grammar-parser.js";
import { semanticRenameReferenceSpans } from "@slopmissle/dsl";

export const semanticOperationKinds = [
  "createDeclaration", "replaceDeclaration", "deleteDeclaration", "renameDeclaration", "updateProperty",
  "connectDeclarations", "disconnectDeclarations", "addField", "bindQuery", "bindAction",
  "moveToSlot", "wrapLayout", "changeVariant", "applyDesignToken",
  "setVisibilityPermission", "addStateBoundary", "extractComponent", "createDeploymentBinding",
] as const;

export type SemanticOperationKind = typeof semanticOperationKinds[number];

export interface SemanticOperation {
  operationId: string;
  kind: SemanticOperationKind;
  targetStableId: string;
  expectedSourceVersion: number;
  payload: Record<string, unknown>;
}

export interface SourceChange {
  start: number;
  end: number;
  text: string;
}

export interface SemanticOperationResult {
  source: string;
  sourceVersion: number;
  changes: SourceChange[];
  changedStableIds: string[];
  graphBefore: GrammarGraph;
  graphAfter: GrammarGraph;
  diagnostics: Array<{ code: string; message: string }>;
  previewInvalidationScope: string[];
  inverse: SemanticOperation[];
}

export class SemanticOperationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "SemanticOperationError";
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch { return false; }
}

export function validateSemanticOperation(value: unknown): SemanticOperation {
  if (!isPlainRecord(value)) throw new SemanticOperationError("INVALID_OPERATION", "Operation must be a plain object.");
  const input = value;
  const allowed = new Set(["operationId", "kind", "targetStableId", "expectedSourceVersion", "payload"]);
  if (Object.keys(input).some((key) => !allowed.has(key))) throw new SemanticOperationError("INVALID_OPERATION", "Operation contains unknown fields.");
  for (const field of ["operationId", "kind", "targetStableId", "expectedSourceVersion", "payload"]) {
    if (!(field in input)) throw new SemanticOperationError("INVALID_OPERATION", `Operation is missing ${field}.`);
  }
  if (typeof input.operationId !== "string" || !input.operationId) throw new SemanticOperationError("INVALID_OPERATION", "operationId must be a non-empty string.");
  if (!semanticOperationKinds.includes(input.kind as SemanticOperationKind)) throw new SemanticOperationError("INVALID_OPERATION", `Unknown operation kind ${String(input.kind)}.`);
  if (typeof input.targetStableId !== "string" || !input.targetStableId) throw new SemanticOperationError("INVALID_OPERATION", "targetStableId must be a non-empty string.");
  if (!Number.isSafeInteger(input.expectedSourceVersion) || (input.expectedSourceVersion as number) < 0) throw new SemanticOperationError("INVALID_OPERATION", "expectedSourceVersion must be a non-negative safe integer.");
  if (!isPlainRecord(input.payload)) throw new SemanticOperationError("INVALID_OPERATION", "payload must be a plain object.");
  return input as unknown as SemanticOperation;
}

function targetNode(graph: GrammarGraph, stableId: string): GrammarNode {
  const quoted = `identity "${stableId}"`;
  const node = graph.nodes.find((candidate) => candidate.stableId === stableId || candidate.id === stableId) ??
    graph.nodes.find((candidate) => candidate.source.includes(quoted));
  if (!node) throw new SemanticOperationError("MISSING_TARGET", `No declaration has stable ID ${stableId}.`);
  return node;
}

function renderNodeSpan(source: string, owner: GrammarNode, stableId?: string): { start: number; end: number } {
  const local = source.slice(owner.sourceSpan.start, owner.sourceSpan.end);
  let statementStart: number;
  if (stableId && stableId !== owner.stableId && stableId !== owner.id) {
    const identity = local.indexOf(`identity "${stableId}"`);
    if (identity < 0) throw new SemanticOperationError("MISSING_TARGET", `No render node has stable ID ${stableId}.`);
    statementStart = local.lastIndexOf("\n", identity) + 1;
    statementStart += local.slice(statementStart).match(/^\s*/)?.[0].length ?? 0;
  } else {
    const bodyStart = local.indexOf("{") + 1;
    const render = /\b(stack|grid|split|overlay|scroll|slot|instance|when|repeat|text|asset|form|button)\b/.exec(local.slice(bodyStart));
    if (!render?.index && render?.index !== 0) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${owner.name} has no render node.`);
    statementStart = bodyStart + render.index;
  }
  const lineEnd = local.indexOf("\n", statementStart);
  const opening = local.indexOf("{", statementStart);
  let statementEnd = lineEnd < 0 ? local.length : lineEnd;
  if (opening >= 0 && (lineEnd < 0 || opening < lineEnd)) {
    let depth = 0;
    for (let index = opening; index < local.length; index += 1) {
      if (local[index] === "{") depth += 1;
      else if (local[index] === "}" && --depth === 0) { statementEnd = index + 1; break; }
    }
  }
  return { start: owner.sourceSpan.start + statementStart, end: owner.sourceSpan.start + statementEnd };
}

function stringPayload(operation: SemanticOperation, key: string): string {
  const value = operation.payload[key];
  if (typeof value !== "string" || value.length === 0) throw new SemanticOperationError("INVALID_PAYLOAD", `${operation.kind} requires payload.${key}.`);
  return value;
}

function lineIndent(source: string, offset: number): string {
  const lineStart = source.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  return source.slice(lineStart, offset).match(/^\s*/)?.[0] ?? "";
}

function updatePropertyChange(source: string, node: GrammarNode, path: string, value: string): SourceChange {
  if (path === "renderTree.0.direction" || path === "renderTree.0.gap" || path === "renderTree.0.style") {
    return updateRenderProperty(source, node, path.slice("renderTree.0.".length), value);
  }
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const local = source.slice(node.sourceSpan.start, node.sourceSpan.end);
  const existing = new RegExp(`^(\\s*)${escaped}\\s+[^\\n{}]+`, "m").exec(local);
  if (existing?.index !== undefined) {
    const currentValue = existing[0].trimStart().slice(path.length).trim();
    const serializedValue = currentValue.startsWith('"') && !(value.startsWith('"') && value.endsWith('"'))
      ? JSON.stringify(value)
      : value;
    const start = node.sourceSpan.start + existing.index + existing[1]!.length;
    return { start, end: start + existing[0].trimStart().length, text: `${path} ${serializedValue}` };
  }
  const close = source.lastIndexOf("}", node.sourceSpan.end);
  if (close < node.sourceSpan.start) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${node.name} does not have an editable block.`);
  const indent = `${lineIndent(source, node.sourceSpan.start)}  `;
  return { start: close, end: close, text: `${indent}${path} ${value}\n` };
}

function connectPropertyChange(source: string, node: GrammarNode, property: string, value: string): SourceChange {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const local = source.slice(node.sourceSpan.start, node.sourceSpan.end);
  const existing = new RegExp(`^(\\s*)${escaped}\\s+([^\\n{}]+)`, "m").exec(local);
  if (existing?.index === undefined) return updatePropertyChange(source, node, property, value);
  const values = existing[2]!.split(",").map((item) => item.trim());
  if (values.includes(value)) return { start: node.sourceSpan.start, end: node.sourceSpan.start, text: "" };
  const start = node.sourceSpan.start + existing.index + existing[1]!.length;
  return { start, end: start + existing[0].trimStart().length, text: `${property} ${existing[2]!.trim()}, ${value}` };
}

function updateRenderProperty(source: string, node: GrammarNode, property: string, value: string): SourceChange {
  const local = source.slice(node.sourceSpan.start, node.sourceSpan.end);
  const header = /^(\s*)(stack\s+(?:vertical|horizontal)|grid\s+columns\s+\d+|split|overlay|scroll\s+(?:vertical|horizontal|both))([^\n{]*)(?=\s*\{)/m.exec(local);
  if (header?.index === undefined) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${node.name} has no editable root layout.`);
  let next = `${header[2]}${header[3]}`.trimEnd();
  if (property === "direction") next = next.replace(/^stack\s+(?:vertical|horizontal)/, `stack ${value}`);
  else if (property === "gap") next = /\bgap\s+-?\d+/.test(next) ? next.replace(/\bgap\s+-?\d+/, `gap ${value}`) : `${next} gap ${value}`;
  else if (property === "style") next = /\bstyle\s+"[^"]+"/.test(next) ? next.replace(/\bstyle\s+"[^"]+"/, `style "${value}"`) : `${next} style "${value}"`;
  const start = node.sourceSpan.start + header.index + header[1]!.length;
  return { start, end: start + `${header[2]}${header[3]}`.trimEnd().length, text: next };
}

function addRenderNode(source: string, node: GrammarNode, renderSource: string): SourceChange {
  const close = source.lastIndexOf("}", node.sourceSpan.end);
  if (close < node.sourceSpan.start) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${node.name} has no render block.`);
  const indent = `${lineIndent(source, node.sourceSpan.start)}  `;
  return { start: close, end: close, text: `${indent}${renderSource}\n` };
}

function visibilityChange(source: string, graph: GrammarGraph, node: GrammarNode, permission: string): SourceChange {
  if (node.kind === "view") {
    const route = new RegExp(`^(\\s*route\\s+[^\\n]+\\sview\\s+${node.name}\\b)([^\\n]*)$`, "m").exec(source);
    if (!route?.index && route?.index !== 0) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${node.name} has no navigation route on which to enforce visibility.`);
    const current = route[0];
    const text = /\brequires\s+\w+/.test(current) ? current.replace(/\brequires\s+\w+/, `requires ${permission}`) : `${current.trimEnd()} requires ${permission}`;
    return { start: route.index, end: route.index + current.length, text };
  }
  if (node.kind === "navigation") return updatePropertyChange(source, node, "requires", permission);
  const relatedView = graph.nodes.find((candidate) => candidate.kind === "view" && candidate.source.includes(node.name));
  if (relatedView) return visibilityChange(source, graph, relatedView, permission);
  throw new SemanticOperationError("INCOMPATIBLE_TARGET", `Visibility permissions are enforced on navigation routes; ${node.name} has no routed view.`);
}

function operationChanges(source: string, graph: GrammarGraph, operation: SemanticOperation): SourceChange[] {
  if (operation.kind === "createDeclaration") {
    const declaration = stringPayload(operation, "source").trim();
    const firstTarget = graph.nodes.find((node) => node.kind === "target");
    if (firstTarget) return [{ start: firstTarget.sourceSpan.start, end: firstTarget.sourceSpan.start, text: `${declaration}\n\n` }];
    return [{ start: source.length, end: source.length, text: `${source.endsWith("\n") ? "" : "\n"}\n${declaration}\n` }];
  }
  const node = targetNode(graph, operation.targetStableId);
  switch (operation.kind) {
    case "replaceDeclaration":
      return [{ start: node.sourceSpan.start, end: node.sourceSpan.end, text: stringPayload(operation, "source").trim() }];
    case "deleteDeclaration":
      return [{ start: node.sourceSpan.start, end: node.sourceSpan.end, text: "" }];
    case "renameDeclaration": {
      const name = stringPayload(operation, "name");
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw new SemanticOperationError("INVALID_NAME", `${name} is not a valid declaration name.`);
      return semanticRenameReferenceSpans(source, {
        name: node.name,
        declarationOffset: node.sourceSpan.start,
      }).map(({ start, end }) => ({ start, end, text: name }));
    }
    case "updateProperty":
      return [updatePropertyChange(source, node, stringPayload(operation, "path"), String(operation.payload.value ?? ""))];
    case "connectDeclarations":
      return [connectPropertyChange(source, node, stringPayload(operation, "property"), stringPayload(operation, "value"))];
    case "bindQuery":
    case "createDeploymentBinding":
      return [updatePropertyChange(source, node, stringPayload(operation, "property"), stringPayload(operation, "value"))];
    case "bindAction":
      return [addRenderNode(source, node, `button "${String(operation.payload.label ?? operation.payload.value)}" dispatches ${stringPayload(operation, "value")}`)];
    case "setVisibilityPermission":
      return [visibilityChange(source, graph, node, stringPayload(operation, "value"))];
    case "disconnectDeclarations": {
      const property = stringPayload(operation, "property");
      const value = stringPayload(operation, "value");
      const local = source.slice(node.sourceSpan.start, node.sourceSpan.end);
      const match = new RegExp(`^\\s*${property}\\s+${value}\\s*$`, "m").exec(local);
      if (match?.index === undefined) throw new SemanticOperationError("MISSING_CONNECTION", `Connection ${property} ${value} does not exist.`);
      return [{ start: node.sourceSpan.start + match.index, end: node.sourceSpan.start + match.index + match[0].length + 1, text: "" }];
    }
    case "addField":
      {
        if (node.kind === "component") {
          const headerEnd = source.indexOf("{", node.sourceSpan.start);
          const header = source.slice(node.sourceSpan.start, headerEnd);
          const name = stringPayload(operation, "name"); const type = stringPayload(operation, "type");
          const close = header.lastIndexOf(")");
          if (close >= 0) return [{ start: node.sourceSpan.start + close, end: node.sourceSpan.start + close, text: `${header.slice(header.lastIndexOf("(") + 1, close).trim() ? ", " : ""}${name}: ${type}` }];
          return [{ start: headerEnd, end: headerEnd, text: `(${name}: ${type}) ` }];
        }
        if (node.kind !== "entity" && node.kind !== "type") throw new SemanticOperationError("INCOMPATIBLE_TARGET", "Fields can only be added to entities, object types, or component props.");
        const close = source.lastIndexOf("}", node.sourceSpan.end);
        if (close < node.sourceSpan.start) throw new SemanticOperationError("INCOMPATIBLE_TARGET", `${node.name} has no field block.`);
        return [{ start: close, end: close, text: `${lineIndent(source, node.sourceSpan.start)}  ${stringPayload(operation, "name")}: ${stringPayload(operation, "type")}\n` }];
      }
    case "changeVariant":
      return [updatePropertyChange(source, node, "variant", stringPayload(operation, "value"))];
    case "applyDesignToken":
      return [updateRenderProperty(source, node, "style", stringPayload(operation, "token"))];
    case "addStateBoundary":
      {
        const state = stringPayload(operation, "state");
        if (!["loading", "empty", "error"].includes(state)) throw new SemanticOperationError("INVALID_PAYLOAD", `Unsupported repeat boundary ${state}.`);
        const span = renderNodeSpan(source, node, operation.targetStableId);
        const original = source.slice(span.start, span.end);
        if (!/^repeat\b/.test(original.trimStart())) throw new SemanticOperationError("INCOMPATIBLE_TARGET", "State boundaries can only be added to a repeat render node.");
        const indent = lineIndent(source, span.start);
        return [{ start: span.end, end: span.end, text: `\n${indent}${state} { text "${String(operation.payload.label ?? state)}" }` }];
      }
    case "wrapLayout": {
      const layout = String(operation.payload.layout ?? "stack vertical gap 12");
      const span = renderNodeSpan(source, node, operation.targetStableId);
      const original = source.slice(span.start, span.end);
      const indent = lineIndent(source, span.start);
      const nested = original.split("\n").map((line) => `  ${line}`).join("\n");
      return [{ start: span.start, end: span.end, text: `${layout} {\n${indent}${nested}\n${indent}}` }];
    }
    case "moveToSlot": {
      const span = renderNodeSpan(source, node, operation.targetStableId);
      const original = source.slice(span.start, span.end);
      const beforeStableId = operation.payload.beforeStableId;
      if (typeof beforeStableId === "string") {
        const beforeOwner = targetNode(graph, beforeStableId);
        if (beforeOwner.id !== node.id) throw new SemanticOperationError("INCOMPATIBLE_TARGET", "Render nodes can only be reordered inside the same declaration.");
        const before = renderNodeSpan(source, beforeOwner, beforeStableId);
        if (before.start >= span.start && before.start <= span.end) return [];
        return [{ start: span.start, end: span.end, text: "" }, { start: before.start, end: before.start, text: `${original}\n${lineIndent(source, before.start)}` }];
      }
      const slot = stringPayload(operation, "slot");
      const indent = lineIndent(source, span.start);
      const nested = original.split("\n").map((line) => `  ${line}`).join("\n");
      return [{ start: span.start, end: span.end, text: `slot ${slot} {\n${indent}${nested}\n${indent}}` }];
    }
    case "extractComponent": {
      const span = renderNodeSpan(source, node, operation.targetStableId);
      const name = stringPayload(operation, "name");
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new SemanticOperationError("INVALID_NAME", `${name} is not a valid component name.`);
      const original = source.slice(span.start, span.end);
      const componentIdentity = String(operation.payload.identity ?? `component.${name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase()}`);
      const alias = `${name[0]!.toLowerCase()}${name.slice(1)}`;
      return [
        { start: span.start, end: span.end, text: `instance ${name} as ${alias} {}` },
        { start: source.length, end: source.length, text: `${source.endsWith("\n") ? "" : "\n"}\ncomponent ${name} identity "${componentIdentity}" {\n  ${original.trimStart()}\n}\n` },
      ];
    }
    default:
      return [];
  }
}

function applyChanges(source: string, changes: SourceChange[]): string {
  const sorted = [...changes].sort((left, right) => right.start - left.start);
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index - 1]!.start < sorted[index]!.end) throw new SemanticOperationError("OVERLAPPING_EDITS", "Atomic operation contains overlapping source edits.");
  }
  return sorted.reduce((output, change) => output.slice(0, change.start) + change.text + output.slice(change.end), source);
}

export function applySemanticOperations(source: string, sourceVersion: number, values: unknown[]): SemanticOperationResult {
  if (!Number.isSafeInteger(sourceVersion) || sourceVersion < 0) throw new SemanticOperationError("INVALID_VERSION", "Source version must be a non-negative safe integer.");
  if (!Array.isArray(values) || values.length === 0) throw new SemanticOperationError("INVALID_OPERATION", "At least one semantic operation is required.");
  const operations = values.map(validateSemanticOperation);
  if (new Set(operations.map((operation) => operation.operationId)).size !== operations.length) {
    throw new SemanticOperationError("DUPLICATE_OPERATION", "Semantic operation IDs must be unique.");
  }
  if (operations.some((operation) => operation.expectedSourceVersion !== sourceVersion)) {
    throw new SemanticOperationError("STALE_OPERATION", `Source is version ${sourceVersion}; the proposal targets another version.`);
  }
  const graphBefore = parseSlopmissleApplication(source);
  const changes = operations.flatMap((operation) => operationChanges(source, graphBefore, operation))
    .filter((change) => !(change.start === change.end && change.text === "") && source.slice(change.start, change.end) !== change.text);
  const updated = applyChanges(source, changes);
  if (changes.length > 0 && sourceVersion === Number.MAX_SAFE_INTEGER) {
    throw new SemanticOperationError("VERSION_OVERFLOW", "Source version cannot advance beyond Number.MAX_SAFE_INTEGER.");
  }
  const graphAfter = parseSlopmissleApplication(updated);
  if (graphAfter.nodes.length === 0) throw new SemanticOperationError("INVALID_RESULT", "The operation removed every application declaration.");
  return {
    source: updated,
    sourceVersion: changes.length === 0 ? sourceVersion : sourceVersion + 1,
    changes: [...changes].sort((left, right) => left.start - right.start),
    changedStableIds: [...new Set(operations.map((operation) => operation.targetStableId))],
    graphBefore,
    graphAfter,
    diagnostics: [],
    previewInvalidationScope: [...new Set(operations.map((operation) => operation.targetStableId))],
    inverse: [],
  };
}

export class SemanticHistory {
  private undoStack: Array<{ source: string; version: number }> = [];
  private redoStack: Array<{ source: string; version: number }> = [];
  constructor(public source: string, public version = 0) {}
  apply(operations: unknown[]): SemanticOperationResult {
    const previous = { source: this.source, version: this.version };
    const result = applySemanticOperations(this.source, this.version, operations);
    if (result.changes.length === 0) return result;
    this.undoStack.push(previous);
    this.redoStack = [];
    this.source = result.source;
    this.version = result.sourceVersion;
    return result;
  }
  undo(): boolean {
    if (this.undoStack.length > 0 && this.version === Number.MAX_SAFE_INTEGER) throw new SemanticOperationError("VERSION_OVERFLOW", "Source version cannot advance beyond Number.MAX_SAFE_INTEGER.");
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push({ source: this.source, version: this.version });
    this.source = previous.source;
    this.version += 1;
    return true;
  }
  redo(): boolean {
    if (this.redoStack.length > 0 && this.version === Number.MAX_SAFE_INTEGER) throw new SemanticOperationError("VERSION_OVERFLOW", "Source version cannot advance beyond Number.MAX_SAFE_INTEGER.");
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push({ source: this.source, version: this.version });
    this.source = next.source;
    this.version += 1;
    return true;
  }
  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }
}
