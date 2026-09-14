/**
 * Semantic edits: typed operations against stable ids that produce text edits.
 * Backed by the Langium CST, never by regex over raw source.
 *
 * CONTRACT — implemented in this file. Types are frozen for parallel work;
 * extend with optional fields / new operation kinds only.
 *
 * Implementation notes:
 * - Every edit position comes from CST nodes (`$cstNode`, `GrammarUtils.findNodesForProperty`,
 *   keyword leaves). The only regular expressions used operate on a single located
 *   token (identifier validation), a single line's leading whitespace (indentation), or
 *   the text between two located tokens (splitting a comma list). They never scan the file.
 * - Where a property is absent and must be inserted, its position and keyword are
 *   derived from the grammar itself (the parser rule's ordered assignments), so inserts
 *   land where the grammar expects them (`emphasis` between `tone` and `density`,
 *   `deployment` after `dialect`, ...).
 * - Every result is re-parsed; edits that introduce new syntax errors are rejected
 *   with `BROKEN_SOURCE`.
 */
import { AstUtils, GrammarAST, GrammarUtils, type AstNode, type CstNode, type LeafCstNode } from "langium";
import {
  isComponentDeclaration,
  isComponentInstance,
  isEntityDeclaration,
  isEventDeclaration,
  isNavigationDeclaration,
  isObjectType,
  isRepeatRenderNode,
  isTraitDeclaration,
  isTypeDeclaration,
  isViewDeclaration,
  type RouteDeclaration,
} from "./generated/ast.js";
import { semanticRenameReferenceSpans } from "./semantic-references.js";
import { slug } from "./build-targets.js";
import {
  analyzeWorkspace,
  derivedKindPrefix,
  leavesOf,
  workspaceServices,
  type AnalyzedDeclaration,
  type AnalyzedUiNode,
  type WorkspaceAnalysis,
} from "./workspace-ast.js";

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

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Validate an untrusted value into a request. Throws SemanticEditError("INVALID_OPERATION"). */
export function parseSemanticEditRequest(value: unknown): SemanticEditRequest {
  if (!isPlainRecord(value)) throw new SemanticEditError("INVALID_OPERATION", "Operation must be a plain object.");
  const allowed = new Set(["operationId", "kind", "targetStableId", "expectedSourceVersion", "payload"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new SemanticEditError("INVALID_OPERATION", "Operation contains unknown fields.");
  for (const field of allowed) {
    if (!(field in value)) throw new SemanticEditError("INVALID_OPERATION", `Operation is missing ${field}.`);
  }
  if (typeof value.operationId !== "string" || value.operationId.length === 0) throw new SemanticEditError("INVALID_OPERATION", "operationId must be a non-empty string.");
  if (!semanticEditKinds.includes(value.kind as SemanticEditKind)) throw new SemanticEditError("INVALID_OPERATION", `Unknown operation kind ${String(value.kind)}.`);
  if (typeof value.targetStableId !== "string" || value.targetStableId.length === 0) throw new SemanticEditError("INVALID_OPERATION", "targetStableId must be a non-empty string.");
  if (!Number.isSafeInteger(value.expectedSourceVersion) || (value.expectedSourceVersion as number) < 0) throw new SemanticEditError("INVALID_OPERATION", "expectedSourceVersion must be a non-negative safe integer.");
  if (!isPlainRecord(value.payload)) throw new SemanticEditError("INVALID_OPERATION", "payload must be a plain object.");
  return {
    operationId: value.operationId,
    kind: value.kind as SemanticEditKind,
    targetStableId: value.targetStableId,
    expectedSourceVersion: value.expectedSourceVersion as number,
    payload: value.payload,
  };
}

// ---------------------------------------------------------------------------
// Small text helpers (line-local only)
// ---------------------------------------------------------------------------

type Edit = SemanticTextEdit;
type Scalar = string | number | boolean;

const identifierPattern = /^[A-Za-z][A-Za-z0-9_]*$/;

function fail(code: string, message: string): never {
  throw new SemanticEditError(code, message);
}

function stringPayload(request: SemanticEditRequest, key: string): string {
  const value = request.payload[key];
  if (typeof value !== "string" || value.length === 0) fail("INVALID_PAYLOAD", `${request.kind} requires payload.${key}.`);
  return value;
}

function optionalStringPayload(request: SemanticEditRequest, key: string): string | undefined {
  const value = request.payload[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.length === 0) fail("INVALID_PAYLOAD", `${request.kind} payload.${key} must be a non-empty string.`);
  return value;
}

function isScalar(value: unknown): value is Scalar {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function isQuoted(value: string): boolean {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"');
}

function lineStart(source: string, offset: number): number {
  return offset <= 0 ? 0 : source.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(source: string, offset: number): number {
  const index = source.indexOf("\n", offset);
  return index < 0 ? source.length : index;
}

function lineIndent(source: string, offset: number): string {
  const start = lineStart(source, offset);
  let end = start;
  while (end < source.length && (source[end] === " " || source[end] === "\t")) end += 1;
  return source.slice(start, end);
}

/** Range that removes `[start, end)` together with its line when it owns the whole line. */
function lineOwnedRange(source: string, start: number, end: number): { start: number; end: number } {
  const ls = lineStart(source, start);
  const le = lineEnd(source, end);
  if (source.slice(ls, start).trim() === "" && source.slice(end, le).trim() === "") {
    return { start: ls, end: le < source.length ? le + 1 : le };
  }
  let trimmed = start;
  while (trimmed > ls && (source[trimmed - 1] === " " || source[trimmed - 1] === "\t")) trimmed -= 1;
  return { start: trimmed, end };
}

/** Re-indent the continuation lines of a multi-line snippet from one indentation to another. */
function relocate(text: string, fromIndent: string, toIndent: string): string {
  return text
    .split("\n")
    .map((line, index) => index === 0 ? line : line.startsWith(fromIndent) ? `${toIndent}${line.slice(fromIndent.length)}` : line)
    .join("\n");
}

function normalizeEdits(source: string, edits: Edit[]): Edit[] {
  const kept = edits
    .filter((edit) => !(edit.start === edit.end && edit.text === "") && source.slice(edit.start, edit.end) !== edit.text)
    .sort((left, right) => left.start - right.start || left.end - right.end);
  for (let index = 1; index < kept.length; index += 1) {
    if (kept[index]!.start < kept[index - 1]!.end) fail("OVERLAPPING_EDITS", "Operation produced overlapping source edits.");
  }
  return kept;
}

function applyEdits(source: string, edits: Edit[]): string {
  return [...edits]
    .sort((left, right) => right.start - left.start)
    .reduce((output, edit) => output.slice(0, edit.start) + edit.text + output.slice(edit.end), source);
}

function offsetMapper(edits: Edit[]): (offset: number) => number {
  return (offset) => {
    let mapped = offset;
    for (const edit of edits) {
      if (edit.end <= offset && !(edit.start === edit.end && edit.start === offset)) mapped += edit.text.length - (edit.end - edit.start);
    }
    return mapped;
  };
}

/** Offset (in the edited source) of the first non-blank character of an insertion edit. */
function insertedOffset(edits: Edit[], insert: Edit): number {
  let offset = insert.start + Math.max(0, insert.text.search(/\S/));
  for (const edit of edits) {
    if (edit === insert) continue;
    if (edit.end <= insert.start) offset += edit.text.length - (edit.end - edit.start);
  }
  return offset;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

// ---------------------------------------------------------------------------
// Grammar-derived property layout
// ---------------------------------------------------------------------------

interface GrammarFeature {
  property: string;
  /** Keywords written immediately before the value (`gap`, `accepts slot`). */
  keywords: string[];
  /** Value is a STRING terminal and must be quoted. */
  quoted: boolean;
  /** Property may be omitted (removable). */
  optional: boolean;
  array: boolean;
  /** Assignment appears after the rule's opening `{`. */
  body: boolean;
  /** `?=` flag keyword, when the assignment is a boolean flag. */
  flag: string | undefined;
}

const featureCache = new Map<string, GrammarFeature[]>();

function walkGrammar(element: GrammarAST.AbstractElement, out: GrammarFeature[], optional: boolean, state: { body: boolean }): void {
  const isOptional = optional || element.cardinality === "?" || element.cardinality === "*";
  if (GrammarAST.isGroup(element) || GrammarAST.isUnorderedGroup(element)) {
    let pending: string[] = [];
    for (const child of element.elements) {
      if (GrammarAST.isKeyword(child)) {
        if (child.value === "{") state.body = true;
        if (/^[A-Za-z]/.test(child.value)) pending.push(child.value);
        else pending = [];
        continue;
      }
      if (GrammarAST.isAssignment(child)) {
        out.push(featureOf(child, pending, isOptional, state));
        pending = [];
        continue;
      }
      walkGrammar(child, out, isOptional, state);
      pending = [];
    }
    return;
  }
  if (GrammarAST.isAlternatives(element)) {
    for (const alternative of element.elements) walkGrammar(alternative, out, isOptional, state);
    return;
  }
  if (GrammarAST.isAssignment(element)) out.push(featureOf(element, [], isOptional, state));
}

function featureOf(assignment: GrammarAST.Assignment, keywords: string[], optional: boolean, state: { body: boolean }): GrammarFeature {
  const terminal = assignment.terminal;
  return {
    property: assignment.feature,
    keywords: [...keywords],
    quoted: GrammarAST.isRuleCall(terminal) && terminal.rule.$refText === "STRING",
    optional: optional || assignment.cardinality === "?" || assignment.cardinality === "*",
    array: assignment.operator === "+=",
    body: state.body,
    flag: assignment.operator === "?=" && GrammarAST.isKeyword(terminal) ? terminal.value : undefined,
  };
}

function grammarFeatures(typeName: string): GrammarFeature[] {
  const cached = featureCache.get(typeName);
  if (cached) return cached;
  const rules = workspaceServices.Slopmissle.Grammar.rules.filter(GrammarAST.isParserRule);
  const rule = rules.find((candidate) => candidate.name === typeName)
    ?? rules.find((candidate) => GrammarUtils.getTypeName(candidate) === typeName);
  const collected: GrammarFeature[] = [];
  if (rule) walkGrammar(rule.definition, collected, false, { body: false });
  const features: GrammarFeature[] = [];
  for (const feature of collected) {
    if (!features.some((existing) => existing.property === feature.property)) features.push(feature);
  }
  featureCache.set(typeName, features);
  return features;
}

function featureFor(ast: AstNode, key: string): GrammarFeature | undefined {
  const features = grammarFeatures(ast.$type);
  return features.find((feature) => feature.property === key)
    ?? features.find((feature) => feature.property !== "name" && feature.keywords.at(-1) === key);
}

function propertyNodes(ast: AstNode, property: string): CstNode[] {
  return ast.$cstNode ? GrammarUtils.findNodesForProperty(ast.$cstNode, property) : [];
}

function serializeExisting(existing: string, value: Scalar): string {
  if (typeof value !== "string") return String(value);
  return existing.startsWith('"') && !isQuoted(value) ? JSON.stringify(value) : value;
}

function serializeNew(feature: GrammarFeature, value: Scalar): string {
  if (typeof value !== "string") return String(value);
  return feature.quoted && !isQuoted(value) ? JSON.stringify(value) : value;
}

function firstOwnLeaf(ast: AstNode): LeafCstNode | undefined {
  return ast.$cstNode ? leavesOf(ast.$cstNode).find((leaf) => leaf.text !== "extern") : undefined;
}

/** Insert `text` right after `anchor`, on a new line when the node is laid out across lines. */
function insertAfterOffset(source: string, ast: AstNode, anchor: number, text: string, afterBrace: boolean): Edit {
  const multiLine = ast.$cstNode ? ast.$cstNode.text.includes("\n") : false;
  const rest = source.slice(anchor);
  const newline = multiLine && /^[ \t]*\r?\n/.test(rest);
  if (newline) {
    const indent = lineIndent(source, anchor) + (afterBrace ? "  " : "");
    return { start: anchor, end: anchor, text: `\n${indent}${text}` };
  }
  return { start: anchor, end: anchor, text: ` ${text}` };
}

function insertFeature(source: string, ast: AstNode, feature: GrammarFeature, text: string): Edit {
  const features = grammarFeatures(ast.$type);
  const index = features.findIndex((candidate) => candidate.property === feature.property);
  let anchor: number | undefined;
  for (const preceding of features.slice(0, Math.max(0, index))) {
    const last = propertyNodes(ast, preceding.property).at(-1);
    if (last && (anchor === undefined || last.end > anchor)) anchor = last.end;
  }
  let afterBrace = false;
  if (feature.body) {
    const brace = ast.$cstNode ? GrammarUtils.findNodeForKeyword(ast.$cstNode, "{") : undefined;
    if (brace && (anchor === undefined || brace.end > anchor)) {
      anchor = brace.end;
      afterBrace = true;
    }
  }
  if (anchor === undefined) anchor = firstOwnLeaf(ast)?.end ?? ast.$cstNode?.offset ?? 0;
  return insertAfterOffset(source, ast, anchor, text, afterBrace);
}

function setFeature(source: string, ast: AstNode, feature: GrammarFeature, value: Scalar): { edit: Edit; previous: string | undefined } {
  const nodes = propertyNodes(ast, feature.property);
  if (nodes.length > 0) {
    const start = nodes[0]!.offset;
    const end = nodes.at(-1)!.end;
    const existing = source.slice(start, end);
    return { edit: { start, end, text: serializeExisting(existing, value) }, previous: existing };
  }
  const text = feature.flag ?? [...feature.keywords, serializeNew(feature, value)].join(" ");
  return { edit: insertFeature(source, ast, feature, text), previous: undefined };
}

function removeFeature(source: string, ast: AstNode, feature: GrammarFeature): { edit: Edit; previous: string } | undefined {
  const nodes = propertyNodes(ast, feature.property);
  if (nodes.length === 0 || !ast.$cstNode) return undefined;
  let start = nodes[0]!.offset;
  const end = nodes.at(-1)!.end;
  const previous = source.slice(start, end);
  const leaves = leavesOf(ast.$cstNode);
  let index = leaves.findIndex((leaf) => leaf.offset >= start);
  for (const keyword of [...feature.keywords].reverse()) {
    const preceding = leaves[index - 1];
    if (preceding && preceding.text === keyword && preceding.astNode === ast) {
      start = preceding.offset;
      index -= 1;
    } else break;
  }
  return { edit: { ...lineOwnedRange(source, start, end), text: "" }, previous };
}

// ---------------------------------------------------------------------------
// Keyword / structural CST helpers
// ---------------------------------------------------------------------------

function isStructuralKeyword(leaf: LeafCstNode): boolean {
  return GrammarAST.isKeyword(leaf.grammarSource) && GrammarUtils.findAssignment(leaf) === undefined;
}

function isStopKeyword(leaf: LeafCstNode): boolean {
  return isStructuralKeyword(leaf) && (/^[A-Za-z]/.test(leaf.text) || leaf.text === "{" || leaf.text === "}");
}

interface KeywordValue {
  keyword: LeafCstNode;
  valueStart: number;
  valueEnd: number;
}

/**
 * Locate `keyword value...` inside a declaration when the grammar does not expose
 * the keyword as an assignment (e.g. `light "#fff"` inside a designToken, or a
 * child statement's leading word). The value runs until the next structural keyword.
 */
function findKeywordValue(ast: AstNode, key: string): KeywordValue | undefined {
  if (!ast.$cstNode) return undefined;
  const leaves = leavesOf(ast.$cstNode);
  for (let index = 0; index < leaves.length; index += 1) {
    const leaf = leaves[index]!;
    if (leaf.text !== key) continue;
    const structural = isStructuralKeyword(leaf);
    const childFirst = leaf.astNode !== ast && leaf.astNode.$cstNode !== undefined && leavesOf(leaf.astNode.$cstNode)[0] === leaf;
    if (!structural && !childFirst) continue;
    const limit = childFirst ? leaf.astNode.$cstNode!.end : ast.$cstNode.end;
    let last: LeafCstNode | undefined;
    for (let cursor = index + 1; cursor < leaves.length && leaves[cursor]!.end <= limit; cursor += 1) {
      const candidate = leaves[cursor]!;
      if (isStopKeyword(candidate)) break;
      last = candidate;
    }
    return { keyword: leaf, valueStart: last ? leaves[index + 1]!.offset : leaf.end, valueEnd: last ? last.end : leaf.end };
  }
  return undefined;
}

function closingBrace(ast: AstNode): LeafCstNode | undefined {
  if (!ast.$cstNode) return undefined;
  const last = leavesOf(ast.$cstNode).at(-1);
  return last?.text === "}" && last.astNode === ast ? last : undefined;
}

function insertBeforeClose(source: string, ast: AstNode, name: string, text: string): Edit {
  const close = closingBrace(ast) ?? fail("INCOMPATIBLE_TARGET", `${name} does not have an editable block.`);
  const ls = lineStart(source, close.offset);
  if (source.slice(ls, close.offset).trim() === "") {
    return { start: ls, end: ls, text: `${lineIndent(source, close.offset)}  ${text}\n` };
  }
  return { start: close.offset, end: close.offset, text: `${text} ` };
}

function ownBraces(ast: AstNode): LeafCstNode[] {
  return ast.$cstNode ? leavesOf(ast.$cstNode).filter((leaf) => leaf.astNode === ast && (leaf.text === "{" || leaf.text === "}")) : [];
}

function matchingClose(ast: AstNode, open: LeafCstNode): LeafCstNode | undefined {
  let depth = 0;
  for (const brace of ownBraces(ast)) {
    if (brace.offset < open.offset) continue;
    depth += brace.text === "{" ? 1 : -1;
    if (depth === 0) return brace;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Render-node text placement
// ---------------------------------------------------------------------------

function insertBefore(source: string, target: CstNode, text: string, fromIndent = ""): Edit {
  const ls = lineStart(source, target.offset);
  if (source.slice(ls, target.offset).trim() === "") {
    const indent = source.slice(ls, target.offset);
    return { start: ls, end: ls, text: `${indent}${relocate(text, fromIndent, indent)}\n` };
  }
  return { start: target.offset, end: target.offset, text: `${text} ` };
}

function insertAfter(source: string, target: CstNode, text: string, fromIndent = ""): Edit {
  const le = lineEnd(source, target.end);
  if (source.slice(target.end, le).trim() === "") {
    const indent = lineIndent(source, target.offset);
    return { start: target.end, end: target.end, text: `\n${indent}${relocate(text, fromIndent, indent)}` };
  }
  return { start: target.end, end: target.end, text: ` ${text}` };
}

function insertInsideBrace(source: string, brace: CstNode, text: string, fromIndent = ""): Edit {
  const le = lineEnd(source, brace.end);
  if (source.slice(brace.end, le).trim() === "") {
    const indent = `${lineIndent(source, brace.offset)}  `;
    return { start: brace.end, end: brace.end, text: `\n${indent}${relocate(text, fromIndent, indent)}` };
  }
  return { start: brace.end, end: brace.end, text: ` ${text}${source[brace.end] === "}" ? " " : ""}` };
}

function renderNodeText(source: string, ui: AnalyzedUiNode): string {
  return source.slice(ui.node.span.start, ui.node.span.end);
}

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

type Target =
  | { kind: "app" }
  | { kind: "declaration"; declaration: AnalyzedDeclaration }
  | { kind: "ui"; ui: AnalyzedUiNode; declaration: AnalyzedDeclaration };

function resolveTarget(analysis: WorkspaceAnalysis, stableId: string): Target {
  const app = analysis.model.app;
  if (app && (stableId === app.stableId || stableId === `app:${app.name}` || stableId === `app.${slug(app.name)}`)) return { kind: "app" };
  for (const declaration of analysis.declarations) {
    const node = declaration.node;
    if (
      node.stableId === stableId
      || node.id === stableId
      || `${node.kind}.${slug(node.name)}` === stableId
      || `${derivedKindPrefix(declaration.ast)}.${slug(node.name)}` === stableId
    ) return { kind: "declaration", declaration };
  }
  for (const declaration of analysis.declarations) {
    const ui = declaration.ui.find((candidate) => candidate.node.stableId === stableId);
    if (ui) return { kind: "ui", ui, declaration };
  }
  // Authored identities below declaration level (e.g. a field identity) address their declaration.
  const quoted = `identity ${JSON.stringify(stableId)}`;
  const owner = analysis.declarations.find((declaration) => declaration.node.source.includes(quoted));
  if (owner) return { kind: "declaration", declaration: owner };
  return fail("UNKNOWN_TARGET", `No declaration or render node has stable id ${stableId}.`);
}

function declarationOf(target: Target): AnalyzedDeclaration {
  if (target.kind === "app") fail("INCOMPATIBLE_TARGET", "This operation requires a declaration or render node target.");
  return target.declaration;
}

function uiOf(target: Target): AnalyzedUiNode {
  if (target.kind === "ui") return target.ui;
  const declaration = declarationOf(target);
  return declaration.ui.find((ui) => ui.node.path === "renderTree.0")
    ?? fail("INCOMPATIBLE_TARGET", `${declaration.node.name} has no render node.`);
}

function declarationAtOffset(analysis: WorkspaceAnalysis, offset: number): AnalyzedDeclaration | undefined {
  return analysis.declarations.find((declaration) => declaration.node.span.start === offset)
    ?? analysis.declarations.find((declaration) => declaration.node.span.start <= offset && offset < declaration.node.span.end);
}

function uiNodeAtOffset(analysis: WorkspaceAnalysis, offset: number): AnalyzedUiNode | undefined {
  for (const declaration of analysis.declarations) {
    const ui = declaration.ui.find((candidate) => candidate.node.span.start === offset);
    if (ui) return ui;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------

interface Finish {
  inverse: SemanticEditRequest[];
  changed?: string[];
}

interface Plan {
  edits: Edit[];
  changed: string[];
  finish: (after: WorkspaceAnalysis, mapOffset: (offset: number) => number, edits: Edit[]) => Finish;
}

function inverseRequest(
  request: SemanticEditRequest,
  kind: SemanticEditKind,
  targetStableId: string,
  payload: Record<string, unknown>,
  suffix = "",
): SemanticEditRequest {
  return {
    operationId: `${request.operationId}:inverse${suffix}`,
    kind,
    targetStableId,
    expectedSourceVersion: request.expectedSourceVersion + 1,
    payload,
  };
}

const noop = (changed: string[] = []): Plan => ({ edits: [], changed, finish: () => ({ inverse: [] }) });

function restoreDeclaration(request: SemanticEditRequest, declaration: AnalyzedDeclaration, suffix = ""): SemanticEditRequest {
  return inverseRequest(request, "replaceDeclaration", declaration.node.stableId, { source: declaration.node.source }, suffix);
}

function declarationInsertion(analysis: WorkspaceAnalysis, request: SemanticEditRequest, text: string): Edit {
  const source = analysis.source;
  const before = optionalStringPayload(request, "beforeStableId");
  const after = optionalStringPayload(request, "afterStableId");
  if (before) {
    const anchor = declarationOf(resolveTarget(analysis, before)).node.span.start;
    return { start: anchor, end: anchor, text: `${text}\n\n` };
  }
  if (after) {
    const anchor = declarationOf(resolveTarget(analysis, after)).node.span.end;
    return { start: anchor, end: anchor, text: `\n\n${text}` };
  }
  const firstTarget = analysis.declarations.find((declaration) => declaration.ast.$type === "BuildTarget");
  if (firstTarget) {
    const anchor = firstTarget.node.span.start;
    return { start: anchor, end: anchor, text: `${text}\n\n` };
  }
  return { start: source.length, end: source.length, text: `${source.endsWith("\n") ? "" : "\n"}\n${text}\n` };
}

function planCreateDeclaration(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const text = stringPayload(request, "source").trim();
  const edit = declarationInsertion(analysis, request, text);
  return {
    edits: [edit],
    changed: [],
    finish: (after, _map, edits) => {
      const created = declarationAtOffset(after, insertedOffset(edits, edit));
      return {
        inverse: created ? [inverseRequest(request, "deleteDeclaration", created.node.stableId, {})] : [],
        changed: created ? [created.node.stableId] : [],
      };
    },
  };
}

function planReplaceDeclaration(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const text = stringPayload(request, "source").trim();
  const { start, end } = declaration.node.span;
  return {
    edits: [{ start, end, text }],
    changed: [declaration.node.stableId],
    finish: (after) => {
      const replaced = declarationAtOffset(after, start);
      return {
        inverse: replaced ? [restoreDeclaration(request, { ...declaration, node: { ...declaration.node, stableId: replaced.node.stableId } })] : [],
        changed: replaced ? [replaced.node.stableId] : [],
      };
    },
  };
}

function planDeleteDeclaration(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const index = analysis.declarations.indexOf(declaration);
  const next = analysis.declarations[index + 1];
  const previous = analysis.declarations[index - 1];
  const sameContainer = (other: AnalyzedDeclaration | undefined): other is AnalyzedDeclaration =>
    other !== undefined && other.ast.$container === declaration.ast.$container;
  const { start, end } = declaration.node.span;
  let edit: Edit;
  const payload: Record<string, unknown> = { source: declaration.node.source };
  if (sameContainer(next)) {
    edit = { start, end: next.node.span.start, text: "" };
    payload.beforeStableId = next.node.stableId;
  } else if (sameContainer(previous)) {
    const atEof = source.slice(end).trim() === "";
    edit = atEof
      ? { start: previous.node.span.end, end: source.length, text: source.endsWith("\n") ? "\n" : "" }
      : { start: previous.node.span.end, end, text: "" };
    payload.afterStableId = previous.node.stableId;
  } else {
    edit = { ...lineOwnedRange(source, start, end), text: "" };
  }
  const appId = analysis.model.app?.stableId ?? "app";
  return {
    edits: [edit],
    changed: [declaration.node.stableId],
    finish: () => ({ inverse: [inverseRequest(request, "createDeclaration", appId, payload)] }),
  };
}

function planRenameDeclaration(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const name = stringPayload(request, "name");
  if (!identifierPattern.test(name)) fail("INVALID_NAME", `${name} is not a valid declaration name.`);
  const spans = semanticRenameReferenceSpans(analysis.source, {
    name: declaration.node.name,
    declarationOffset: declaration.node.span.start,
  });
  if (spans.length === 0) fail("INCOMPATIBLE_TARGET", `${declaration.node.name} cannot be renamed.`);
  const owners = spans.flatMap((span) => {
    const owner = analysis.declarations.find((candidate) => candidate.node.span.start <= span.start && span.start < candidate.node.span.end);
    return owner ? [owner.node.stableId] : [];
  });
  return {
    edits: spans.map((span) => ({ start: span.start, end: span.end, text: name })),
    changed: [declaration.node.stableId, ...owners],
    finish: (after, mapOffset) => {
      const renamed = declarationAtOffset(after, mapOffset(declaration.node.span.start));
      return {
        inverse: renamed ? [inverseRequest(request, "renameDeclaration", renamed.node.stableId, { name: declaration.node.name })] : [],
        changed: renamed ? [renamed.node.stableId] : [],
      };
    },
  };
}

interface PropertyChange {
  edit: Edit;
  previous: string | undefined;
}

function declarationPropertyChange(source: string, declaration: AnalyzedDeclaration, path: string, value: string): PropertyChange {
  const ast = declaration.ast;
  const feature = featureFor(ast, path);
  if (feature) return setFeature(source, ast, feature, value);
  const located = findKeywordValue(ast, path);
  if (located) {
    if (located.valueEnd > located.valueStart) {
      const existing = source.slice(located.valueStart, located.valueEnd);
      return { edit: { start: located.valueStart, end: located.valueEnd, text: serializeExisting(existing, value) }, previous: existing };
    }
    return { edit: { start: located.keyword.end, end: located.keyword.end, text: ` ${value}` }, previous: undefined };
  }
  return { edit: insertBeforeClose(source, ast, declaration.node.name, `${path} ${value}`), previous: undefined };
}

function planUpdateProperty(analysis: WorkspaceAnalysis, request: SemanticEditRequest, path: string, value: string): Plan {
  const target = resolveTarget(analysis, request.targetStableId);
  if (target.kind === "ui") return planRenderProperty(analysis, request, target.ui, path, value);
  const declaration = declarationOf(target);
  if (path.startsWith("renderTree.")) {
    const segments = path.split(".");
    const property = segments.pop()!;
    const uiPath = segments.join(".");
    const ui = declaration.ui.find((candidate) => candidate.node.path === uiPath)
      ?? fail("UNKNOWN_TARGET", `${declaration.node.name} has no render node at ${uiPath}.`);
    return planRenderProperty(analysis, request, ui, property, value);
  }
  const change = declarationPropertyChange(analysis.source, declaration, path, value);
  return {
    edits: [change.edit],
    changed: [declaration.node.stableId],
    finish: (after) => {
      // The stable id itself may have changed (`identity` edits), so address the inverse at the post-edit id.
      const updated = declarationAtOffset(after, declaration.node.span.start);
      const stableId = updated?.node.stableId ?? declaration.node.stableId;
      return {
        inverse: [
          change.previous !== undefined
            ? inverseRequest(request, "updateProperty", stableId, { path, value: change.previous })
            : inverseRequest(request, "replaceDeclaration", stableId, { source: declaration.node.source }),
        ],
        changed: updated ? [updated.node.stableId] : [],
      };
    },
  };
}

const appearanceProperties = new Set(["variant", "tone", "emphasis", "density"]);

function planRenderProperty(
  analysis: WorkspaceAnalysis,
  request: SemanticEditRequest,
  ui: AnalyzedUiNode,
  property: string,
  value: Scalar | undefined,
): Plan {
  const source = analysis.source;
  const ast = ui.ast;
  const owner = ui.owner;
  const key = property === "text" && ast.$type === "TextRenderNode"
    ? "value"
    : property === "style"
      ? "variant"
      : property === "variant" && isComponentInstance(ast)
        ? "variants"
        : property === "align"
          ? "alignment"
          : property;
  const changed = [owner.node.stableId, ui.node.stableId];
  const finishWith = (inverse: (after: WorkspaceAnalysis, mapOffset: (offset: number) => number) => SemanticEditRequest[]): Plan["finish"] =>
    (after, mapOffset) => {
      const updated = uiNodeAtOffset(after, mapOffset(ui.node.span.start));
      return { inverse: inverse(after, mapOffset), changed: updated ? [updated.node.stableId] : [] };
    };
  const inverseSet = (previous: Scalar | undefined): Plan["finish"] => finishWith((after, mapOffset) => {
    const updated = uiNodeAtOffset(after, mapOffset(ui.node.span.start));
    return [inverseRequest(request, "setRenderProperty", updated?.node.stableId ?? ui.node.stableId, previous === undefined ? { property } : { property, value: previous })];
  });

  if (appearanceProperties.has(key)) {
    const metadata = workspaceServices.shared.AstReflection.getTypeMetaData(ast.$type);
    if (!("appearance" in metadata.properties)) {
      fail("INCOMPATIBLE_TARGET", `${ui.node.kind} render nodes have no style.`);
    }
    const appearance = (ast as AstNode & { appearance?: AstNode }).appearance;
    const appearanceFeature = featureFor(ast, "appearance")!;
    if (!appearance) {
      if (value === undefined) return noop();
      if (key !== "variant") fail("INVALID_PAYLOAD", `${ui.node.kind} has no style yet; set style before ${property}.`);
      const { edit } = setFeature(source, ast, { ...appearanceFeature, quoted: true }, value);
      return { edits: [edit], changed, finish: inverseSet(undefined) };
    }
    if (key === "variant" && value === undefined) {
      const removal = removeFeature(source, ast, appearanceFeature);
      if (!removal) return noop();
      return { edits: [removal.edit], changed, finish: finishWith(() => [restoreDeclaration(request, owner)]) };
    }
    const feature = featureFor(appearance, key)!;
    if (value === undefined) {
      const removal = removeFeature(source, appearance, feature);
      if (!removal) return noop();
      return { edits: [removal.edit], changed, finish: inverseSet(removal.previous) };
    }
    const { edit, previous } = setFeature(source, appearance, feature, value);
    return { edits: [edit], changed, finish: inverseSet(previous) };
  }

  const feature = featureFor(ast, key) ?? fail("INVALID_PAYLOAD", `${ui.node.kind} render nodes have no ${property} property.`);
  if (value === undefined) {
    if (!feature.optional) fail("INVALID_PAYLOAD", `${property} is required on ${ui.node.kind} render nodes and cannot be removed.`);
    const removal = removeFeature(source, ast, feature);
    if (!removal) return noop();
    return { edits: [removal.edit], changed, finish: inverseSet(removal.previous) };
  }
  const { edit, previous } = setFeature(source, ast, feature, value);
  return { edits: [edit], changed, finish: inverseSet(previous) };
}

interface ConnectionSite {
  keywordStart: number;
  valueStart: number;
  valueEnd: number;
  feature: GrammarFeature | undefined;
}

function connectionSite(source: string, declaration: AnalyzedDeclaration, property: string): ConnectionSite | undefined {
  const ast = declaration.ast;
  const feature = featureFor(ast, property);
  if (feature) {
    const nodes = propertyNodes(ast, feature.property);
    if (nodes.length === 0) return undefined;
    return { keywordStart: nodes[0]!.offset, valueStart: nodes[0]!.offset, valueEnd: nodes.at(-1)!.end, feature };
  }
  const located = findKeywordValue(ast, property);
  if (!located) return undefined;
  return { keywordStart: located.keyword.offset, valueStart: located.valueStart, valueEnd: located.valueEnd, feature: undefined };
}

function listEntries(source: string, start: number, end: number): Array<{ text: string; start: number; end: number }> {
  const entries: Array<{ text: string; start: number; end: number }> = [];
  let cursor = start;
  for (const part of source.slice(start, end).split(",")) {
    const leading = part.length - part.trimStart().length;
    const text = part.trim();
    entries.push({ text, start: cursor + leading, end: cursor + leading + text.length });
    cursor += part.length + 1;
  }
  return entries.filter((entry) => entry.text.length > 0);
}

function planConnect(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const property = stringPayload(request, "property");
  const value = stringPayload(request, "value");
  const site = connectionSite(source, declaration, property);
  const rawIndex = request.payload.index;
  if (rawIndex !== undefined && !(Number.isInteger(rawIndex) && (rawIndex as number) >= 0)) fail("INVALID_PAYLOAD", "connectDeclarations payload.index must be a non-negative integer.");
  let edit: Edit;
  if (site && site.valueEnd > site.valueStart) {
    const entries = listEntries(source, site.valueStart, site.valueEnd);
    if (entries.some((entry) => entry.text === value)) return noop();
    const position = rawIndex === undefined ? entries.length : Math.min(rawIndex as number, entries.length);
    const before = entries[position];
    edit = before
      ? { start: before.start, end: before.start, text: `${value}, ` }
      : { start: site.valueEnd, end: site.valueEnd, text: `, ${value}` };
  } else if (site) {
    edit = { start: site.valueEnd, end: site.valueEnd, text: ` ${value}` };
  } else {
    edit = declarationPropertyChange(source, declaration, property, value).edit;
  }
  return {
    edits: [edit],
    changed: [declaration.node.stableId],
    finish: () => ({ inverse: [inverseRequest(request, "disconnectDeclarations", declaration.node.stableId, { property, value })] }),
  };
}

function planDisconnect(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const property = stringPayload(request, "property");
  const value = stringPayload(request, "value");
  const site = connectionSite(source, declaration, property);
  const entries = site ? listEntries(source, site.valueStart, site.valueEnd) : [];
  const index = entries.findIndex((entry) => entry.text === value);
  if (!site || index < 0) fail("MISSING_CONNECTION", `Connection ${property} ${value} does not exist.`);
  let edit: Edit;
  if (entries.length === 1) {
    const removal = site.feature ? removeFeature(source, declaration.ast, site.feature) : undefined;
    edit = removal ? removal.edit : { ...lineOwnedRange(source, site.keywordStart, site.valueEnd), text: "" };
  } else if (index < entries.length - 1) {
    edit = { start: entries[index]!.start, end: entries[index + 1]!.start, text: "" };
  } else {
    edit = { start: entries[index - 1]!.end, end: entries[index]!.end, text: "" };
  }
  return {
    edits: [edit],
    changed: [declaration.node.stableId],
    finish: () => ({ inverse: [inverseRequest(request, "connectDeclarations", declaration.node.stableId, { property, value, index })] }),
  };
}

function planAddField(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const declaration = declarationOf(resolveTarget(analysis, request.targetStableId));
  const name = stringPayload(request, "name");
  const type = stringPayload(request, "type");
  const ast = declaration.ast;
  const text = `${name}: ${type}`;
  let edit: Edit;
  if (isComponentDeclaration(ast)) {
    const props = propertyNodes(ast, "props");
    const open = ast.$cstNode ? GrammarUtils.findNodeForKeyword(ast.$cstNode, "(") : undefined;
    if (props.length > 0) edit = { start: props.at(-1)!.end, end: props.at(-1)!.end, text: `, ${text}` };
    else if (open) edit = { start: open.end, end: open.end, text };
    else {
      const anchor = (propertyNodes(ast, "identity")[0] ?? propertyNodes(ast, "name")[0])?.end ?? fail("INCOMPATIBLE_TARGET", `${declaration.node.name} has no header.`);
      edit = { start: anchor, end: anchor, text: ` (${text})` };
    }
  } else {
    const container = isTypeDeclaration(ast) ? ast.value : ast;
    if (!(isEntityDeclaration(container) || isTraitDeclaration(container) || isEventDeclaration(container) || isObjectType(container))) {
      fail("INCOMPATIBLE_TARGET", "Fields can only be added to entities, traits, events, object types, or component props.");
    }
    const fields = propertyNodes(container, "fields");
    const last = fields.at(-1);
    if (last) edit = insertAfter(source, last, text);
    else {
      const open = container.$cstNode ? GrammarUtils.findNodeForKeyword(container.$cstNode, "{") : undefined;
      edit = insertInsideBrace(source, open ?? fail("INCOMPATIBLE_TARGET", `${declaration.node.name} has no field block.`), text);
    }
  }
  return {
    edits: [edit],
    changed: [declaration.node.stableId],
    finish: () => ({ inverse: [restoreDeclaration(request, declaration)] }),
  };
}

function renderInsertion(
  analysis: WorkspaceAnalysis,
  declaration: AnalyzedDeclaration,
  parent: AnalyzedUiNode | undefined,
  index: number | undefined,
  text: string,
): Edit {
  const source = analysis.source;
  let siblings: AstNode[];
  let container: AstNode;
  if (parent) {
    const record = parent.ast as AstNode & { children?: unknown; fallback?: unknown };
    const property = Array.isArray(record.children) ? "children" : Array.isArray(record.fallback) ? "fallback" : undefined;
    if (!property) fail("INCOMPATIBLE_TARGET", `${parent.node.kind} render nodes cannot contain children.`);
    siblings = (record as unknown as Record<string, AstNode[]>)[property]!;
    container = parent.ast;
  } else {
    const record = declaration.ast as AstNode & { renderTree?: unknown };
    if (!Array.isArray(record.renderTree)) fail("INCOMPATIBLE_TARGET", `${declaration.node.name} has no render tree.`);
    siblings = record.renderTree as AstNode[];
    container = declaration.ast;
  }
  const at = Math.max(0, Math.min(index ?? siblings.length, siblings.length));
  if (siblings.length === 0) {
    const open = container.$cstNode ? GrammarUtils.findNodeForKeyword(container.$cstNode, "{") : undefined;
    const close = open ? matchingClose(container, open as LeafCstNode) : undefined;
    if (!open || !close) fail("INCOMPATIBLE_TARGET", `${parent?.node.kind ?? declaration.node.name} has no block to insert into.`);
    const leaves = leavesOf(container.$cstNode!);
    const previous = leaves[leaves.indexOf(close) - 1];
    return previous && previous !== open ? insertAfter(source, previous, text) : insertInsideBrace(source, open, text);
  }
  if (at < siblings.length) return insertBefore(source, siblings[at]!.$cstNode!, text);
  return insertAfter(source, siblings[at - 1]!.$cstNode!, text);
}

function planInsertRenderNodeText(
  analysis: WorkspaceAnalysis,
  request: SemanticEditRequest,
  declaration: AnalyzedDeclaration,
  parent: AnalyzedUiNode | undefined,
  index: number | undefined,
  text: string,
): Plan {
  const edit = renderInsertion(analysis, declaration, parent, index, text);
  return {
    edits: [edit],
    changed: [declaration.node.stableId, ...(parent ? [parent.node.stableId] : [])],
    finish: (after, _map, edits) => {
      const created = uiNodeAtOffset(after, insertedOffset(edits, edit));
      return {
        inverse: created ? [inverseRequest(request, "deleteRenderNode", created.node.stableId, {})] : [restoreDeclaration(request, declaration)],
        changed: created ? [created.node.stableId] : [],
      };
    },
  };
}

function planInsertRenderNode(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const target = resolveTarget(analysis, request.targetStableId);
  const text = stringPayload(request, "source").trim();
  const rawIndex = request.payload.index;
  if (rawIndex !== undefined && !(Number.isInteger(rawIndex) && (rawIndex as number) >= 0)) fail("INVALID_PAYLOAD", "insertRenderNode payload.index must be a non-negative integer.");
  const parentId = optionalStringPayload(request, "parentStableId");
  let parent: AnalyzedUiNode | undefined;
  if (parentId) {
    const parentTarget = resolveTarget(analysis, parentId);
    if (parentTarget.kind !== "ui") fail("INCOMPATIBLE_TARGET", `${parentId} is not a render node.`);
    parent = parentTarget.ui;
  } else if (target.kind === "ui") {
    parent = target.ui;
  }
  const declaration = parent ? parent.owner : declarationOf(target);
  return planInsertRenderNodeText(analysis, request, declaration, parent, rawIndex as number | undefined, text);
}

function planBindAction(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const target = resolveTarget(analysis, request.targetStableId);
  const value = stringPayload(request, "value");
  const label = String(request.payload.label ?? value);
  const text = `button ${JSON.stringify(label)} dispatches ${value}`;
  const parent = target.kind === "ui" ? target.ui : undefined;
  return planInsertRenderNodeText(analysis, request, parent ? parent.owner : declarationOf(target), parent, undefined, text);
}

function planDeleteRenderNode(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const text = relocate(renderNodeText(source, ui), lineIndent(source, ui.node.span.start), "");
  const restorable = ui.containerProperty === "children" || ui.containerProperty === "renderTree" || ui.containerProperty === "fallback";
  return {
    edits: [{ ...lineOwnedRange(source, ui.node.span.start, ui.node.span.end), text: "" }],
    changed: [ui.owner.node.stableId, ui.node.stableId],
    finish: () => ({
      inverse: [
        restorable
          ? inverseRequest(request, "insertRenderNode", ui.owner.node.stableId, {
            ...(ui.parent ? { parentStableId: ui.parent.node.stableId } : {}),
            index: ui.index,
            source: text,
          })
          : restoreDeclaration(request, ui.owner),
      ],
    }),
  };
}

function moveRenderNode(source: string, ui: AnalyzedUiNode, follower: AstNode | undefined, predecessor: AstNode | undefined): Edit[] {
  const text = renderNodeText(source, ui);
  const fromIndent = lineIndent(source, ui.node.span.start);
  const removal: Edit = { ...lineOwnedRange(source, ui.node.span.start, ui.node.span.end), text: "" };
  const insertion = follower
    ? insertBefore(source, follower.$cstNode!, text, fromIndent)
    : insertAfter(source, predecessor!.$cstNode!, text, fromIndent);
  return [removal, insertion];
}

function planReorderRenderNode(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const rawIndex = request.payload.index;
  if (!(Number.isInteger(rawIndex) && (rawIndex as number) >= 0)) fail("INVALID_PAYLOAD", "reorderRenderNode requires payload.index.");
  const siblings = ui.siblings;
  const from = ui.index;
  const to = Math.min(rawIndex as number, siblings.length - 1);
  if (from === to) return noop();
  const order = siblings.filter((_, index) => index !== from);
  order.splice(to, 0, ui.ast);
  const edits = moveRenderNode(analysis.source, ui, order[to + 1], order[to - 1]);
  const insertion = edits[1]!;
  return {
    edits,
    changed: [ui.owner.node.stableId, ui.node.stableId],
    finish: (after, _map, applied) => {
      const moved = uiNodeAtOffset(after, insertedOffset(applied, insertion));
      return {
        inverse: [inverseRequest(request, "reorderRenderNode", moved?.node.stableId ?? ui.node.stableId, { index: from })],
        changed: moved ? [moved.node.stableId] : [],
      };
    },
  };
}

function wrapNode(source: string, ui: AnalyzedUiNode, header: string): Edit {
  const indent = lineIndent(source, ui.node.span.start);
  const nested = relocate(renderNodeText(source, ui), indent, `${indent}  `);
  return { start: ui.node.span.start, end: ui.node.span.end, text: `${header} {\n${indent}  ${nested}\n${indent}}` };
}

function planMoveToSlot(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const target = resolveTarget(analysis, request.targetStableId);
  const ui = uiOf(target);
  const beforeStableId = optionalStringPayload(request, "beforeStableId");
  if (beforeStableId) {
    const before = resolveTarget(analysis, beforeStableId);
    if (before.kind !== "ui") fail("INCOMPATIBLE_TARGET", `${beforeStableId} is not a render node.`);
    if (before.ui.owner !== ui.owner) fail("INCOMPATIBLE_TARGET", "Render nodes can only be reordered inside the same declaration.");
    const inside = before.ui.node.span.start >= ui.node.span.start && before.ui.node.span.end <= ui.node.span.end;
    if (inside) return noop();
    const edits = moveRenderNode(source, ui, before.ui.ast, undefined);
    const insertion = edits[1]!;
    const follower = ui.siblings[ui.index + 1];
    const followerIdentity = (follower as (AstNode & { identity?: unknown }) | undefined)?.identity;
    const ownIdentity = (ui.ast as AstNode & { identity?: unknown }).identity;
    return {
      edits,
      changed: [ui.owner.node.stableId, ui.node.stableId, before.ui.node.stableId],
      finish: (after, _map, applied) => {
        const moved = uiNodeAtOffset(after, insertedOffset(applied, insertion));
        const precise = typeof followerIdentity === "string" && typeof ownIdentity === "string";
        return {
          inverse: [
            precise
              ? inverseRequest(request, "moveToSlot", ownIdentity, { beforeStableId: followerIdentity })
              : restoreDeclaration(request, ui.owner),
          ],
          changed: moved ? [moved.node.stableId] : [],
        };
      },
    };
  }
  const slot = stringPayload(request, "slot");
  if (!identifierPattern.test(slot)) fail("INVALID_NAME", `${slot} is not a valid slot name.`);
  return {
    edits: [wrapNode(source, ui, `slot ${slot}`)],
    changed: [ui.owner.node.stableId, ui.node.stableId],
    finish: () => ({ inverse: [restoreDeclaration(request, ui.owner)] }),
  };
}

function planWrapLayout(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const layout = String(request.payload.layout ?? "stack vertical gap 12");
  return {
    edits: [wrapNode(analysis.source, ui, layout)],
    changed: [ui.owner.node.stableId, ui.node.stableId],
    finish: () => ({ inverse: [restoreDeclaration(request, ui.owner)] }),
  };
}

function planChangeVariant(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const target = resolveTarget(analysis, request.targetStableId);
  const value = stringPayload(request, "value");
  if (target.kind === "ui") return planRenderProperty(analysis, request, target.ui, "variant", value);
  return planUpdateProperty(analysis, request, "variant", value);
}

function planApplyDesignToken(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  return planRenderProperty(analysis, request, ui, "style", stringPayload(request, "token"));
}

function planSetVisibilityPermission(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const target = resolveTarget(analysis, request.targetStableId);
  const declaration = declarationOf(target);
  const value = stringPayload(request, "value");
  const ast = declaration.ast;
  let routes: Array<{ route: RouteDeclaration; navigation: AnalyzedDeclaration }> = [];
  const navigations = analysis.declarations.filter((candidate) => isNavigationDeclaration(candidate.ast));
  const routesForViews = (viewNames: Set<string>) => navigations.flatMap((navigation) =>
    (navigation.ast as AstNode & { routes: RouteDeclaration[] }).routes
      .filter((route) => viewNames.has(route.view.$refText))
      .map((route) => ({ route, navigation })));
  if (isViewDeclaration(ast)) routes = routesForViews(new Set([ast.name]));
  else if (isNavigationDeclaration(ast)) routes = ast.routes.map((route) => ({ route, navigation: declaration }));
  else if (isComponentDeclaration(ast)) {
    const views = analysis.declarations.filter((candidate) => isViewDeclaration(candidate.ast) && (
      candidate.ast.components.some((component) => component.$refText === ast.name)
      || AstUtils.streamAllContents(candidate.ast).some((node) => isComponentInstance(node) && node.component.$refText === ast.name)
    ));
    routes = routesForViews(new Set(views.map((view) => view.node.name)));
  } else {
    fail("INCOMPATIBLE_TARGET", `Visibility permissions are enforced on navigation routes; ${declaration.node.name} has no routed view.`);
  }
  if (routes.length === 0) fail("INCOMPATIBLE_TARGET", `${declaration.node.name} has no navigation route on which to enforce visibility.`);
  const edits = routes.map(({ route }) => setFeature(source, route, featureFor(route, "requiredCapability")!, value).edit);
  const touched = unique(routes.map(({ navigation }) => navigation.node.stableId));
  const restore = routes
    .map(({ navigation }) => navigation)
    .filter((navigation, index, all) => all.indexOf(navigation) === index)
    .map((navigation, index) => restoreDeclaration(request, navigation, index === 0 ? "" : `:${index}`));
  return {
    edits,
    changed: [declaration.node.stableId, ...touched],
    finish: () => ({ inverse: restore }),
  };
}

const boundaryStates = ["loading", "empty", "error"] as const;

function planAddStateBoundary(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const state = stringPayload(request, "state");
  if (!(boundaryStates as readonly string[]).includes(state)) fail("INVALID_PAYLOAD", `Unsupported repeat boundary ${state}.`);
  if (!isRepeatRenderNode(ui.ast)) fail("INCOMPATIBLE_TARGET", "State boundaries can only be added to a repeat render node.");
  const existing = (ui.ast as unknown as Record<string, AstNode[]>)[state];
  if (existing && existing.length > 0) fail("INVALID_PAYLOAD", `The repeat already declares a ${state} boundary.`);
  const label = String(request.payload.label ?? state);
  const text = `${state} { text ${JSON.stringify(label)} }`;
  const laterKeyword = boundaryStates
    .slice(boundaryStates.indexOf(state as (typeof boundaryStates)[number]) + 1)
    .map((later) => GrammarUtils.findNodeForKeyword(ui.ast.$cstNode, later))
    .find((node): node is CstNode => node !== undefined);
  const edit = laterKeyword ? insertBefore(source, laterKeyword, text) : insertAfter(source, ui.ast.$cstNode!, text);
  return {
    edits: [edit],
    changed: [ui.owner.node.stableId, ui.node.stableId],
    finish: () => ({ inverse: [restoreDeclaration(request, ui.owner)] }),
  };
}

function planExtractComponent(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const source = analysis.source;
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const name = stringPayload(request, "name");
  if (!identifierPattern.test(name)) fail("INVALID_NAME", `${name} is not a valid component name.`);
  const identity = String(request.payload.identity ?? `component.${slug(name)}`);
  const alias = `${name[0]!.toLowerCase()}${name.slice(1)}`;
  const original = relocate(renderNodeText(source, ui), lineIndent(source, ui.node.span.start), "  ");
  const component = `component ${name} identity ${JSON.stringify(identity)} {\n  ${original}\n}`;
  const replacement: Edit = { start: ui.node.span.start, end: ui.node.span.end, text: `instance ${name} as ${alias} {}` };
  const insertion = declarationInsertion(analysis, { ...request, payload: {} }, component);
  return {
    edits: [replacement, insertion],
    changed: [ui.owner.node.stableId, ui.node.stableId, identity],
    finish: () => ({
      inverse: [
        inverseRequest(request, "deleteDeclaration", identity, {}),
        restoreDeclaration(request, ui.owner, ":owner"),
      ],
    }),
  };
}

function planSetRenderProperty(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  const ui = uiOf(resolveTarget(analysis, request.targetStableId));
  const property = stringPayload(request, "property");
  const value = request.payload.value;
  if (value !== undefined && value !== null && !isScalar(value)) fail("INVALID_PAYLOAD", "setRenderProperty payload.value must be a string, number, or boolean.");
  return planRenderProperty(analysis, request, ui, property, value === null ? undefined : value as Scalar | undefined);
}

function planEdit(analysis: WorkspaceAnalysis, request: SemanticEditRequest): Plan {
  switch (request.kind) {
    case "createDeclaration": return planCreateDeclaration(analysis, request);
    case "replaceDeclaration": return planReplaceDeclaration(analysis, request);
    case "deleteDeclaration": return planDeleteDeclaration(analysis, request);
    case "renameDeclaration": return planRenameDeclaration(analysis, request);
    case "updateProperty": return planUpdateProperty(analysis, request, stringPayload(request, "path"), String(request.payload.value ?? ""));
    case "bindQuery":
    case "createDeploymentBinding": return planUpdateProperty(analysis, request, stringPayload(request, "property"), stringPayload(request, "value"));
    case "connectDeclarations": return planConnect(analysis, request);
    case "disconnectDeclarations": return planDisconnect(analysis, request);
    case "addField": return planAddField(analysis, request);
    case "bindAction": return planBindAction(analysis, request);
    case "moveToSlot": return planMoveToSlot(analysis, request);
    case "wrapLayout": return planWrapLayout(analysis, request);
    case "changeVariant": return planChangeVariant(analysis, request);
    case "applyDesignToken": return planApplyDesignToken(analysis, request);
    case "setVisibilityPermission": return planSetVisibilityPermission(analysis, request);
    case "addStateBoundary": return planAddStateBoundary(analysis, request);
    case "extractComponent": return planExtractComponent(analysis, request);
    case "setRenderProperty": return planSetRenderProperty(analysis, request);
    case "insertRenderNode": return planInsertRenderNode(analysis, request);
    case "deleteRenderNode": return planDeleteRenderNode(analysis, request);
    case "reorderRenderNode": return planReorderRenderNode(analysis, request);
    default: return fail("INVALID_OPERATION", `Unknown operation kind ${String((request as { kind: unknown }).kind)}.`);
  }
}

function newErrors(before: string[], after: string[]): string[] {
  const pool = [...before];
  const fresh: string[] = [];
  for (const message of after) {
    const index = pool.indexOf(message);
    if (index >= 0) pool.splice(index, 1);
    else fresh.push(message);
  }
  return fresh;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Apply one edit request to source. Pure. Throws SemanticEditError on failure. */
export function applySemanticEdit(source: string, request: SemanticEditRequest): SemanticEditResult {
  if (!semanticEditKinds.includes(request.kind)) throw new SemanticEditError("INVALID_OPERATION", `Unknown operation kind ${String(request.kind)}.`);
  if (!isPlainRecord(request.payload)) throw new SemanticEditError("INVALID_OPERATION", "payload must be a plain object.");
  const before = analyzeWorkspace(source);
  const plan = planEdit(before, request);
  const edits = normalizeEdits(source, plan.edits);
  if (edits.length === 0) return { source, edits: [], changedStableIds: [], inverse: [] };
  const next = applyEdits(source, edits);
  const after = analyzeWorkspace(next);
  const fresh = newErrors(before.errorMessages, after.errorMessages);
  if (fresh.length > 0) throw new SemanticEditError("BROKEN_SOURCE", `${request.kind} would leave the source unparsable: ${fresh[0]}`);
  const finished = plan.finish(after, offsetMapper(edits), edits);
  return {
    source: next,
    edits,
    changedStableIds: unique([...plan.changed, ...(finished.changed ?? [])]),
    inverse: finished.inverse,
  };
}

function minimalEdit(before: string, after: string): Edit[] {
  if (before === after) return [];
  let prefix = 0;
  const limit = Math.min(before.length, after.length);
  while (prefix < limit && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < limit - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix += 1;
  return [{ start: prefix, end: before.length - suffix, text: after.slice(prefix, after.length - suffix) }];
}

/** Apply a batch atomically: all edits succeed or none are returned. */
export function applySemanticEdits(source: string, requests: SemanticEditRequest[]): SemanticEditResult {
  if (!Array.isArray(requests)) throw new SemanticEditError("INVALID_OPERATION", "Semantic edits must be an array.");
  let current = source;
  const changed: string[] = [];
  const inverses: SemanticEditRequest[][] = [];
  const results: SemanticEditResult[] = [];
  for (const request of requests) {
    const result = applySemanticEdit(current, request);
    results.push(result);
    current = result.source;
    changed.push(...result.changedStableIds);
    inverses.push(result.inverse);
  }
  return {
    source: current,
    edits: requests.length === 1 ? results[0]!.edits : minimalEdit(source, current),
    changedStableIds: unique(changed),
    inverse: inverses.reverse().flat(),
  };
}
