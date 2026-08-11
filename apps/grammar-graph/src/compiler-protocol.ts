import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, UiLoweringError, type UiIr } from "@slopmissle/ui";
import type { ApplicationIr } from "@slopmissle/ir";
import { parseSlopmissleApplication } from "./slopmissle-parser.js";
import type { GrammarGraph } from "./grammar-parser.js";
import { semanticOperationKinds } from "./semantic-operations.js";

export type CompilePurpose = "editor" | "proposal" | "ai-validation";
export interface CompileRequest { kind: "compile"; requestId: number; source: string; sourceVersion: number; purpose?: CompilePurpose }
export interface CompileDiagnostic { code: string; message: string; line?: number | undefined; column?: number | undefined; targetId?: string | undefined }
export interface CompileResponse {
  kind: "compiled" | "protocol-error";
  requestId: number;
  purpose: CompilePurpose;
  sourceVersion: number;
  graph: GrammarGraph;
  application?: ApplicationIr;
  ui?: UiIr;
  sourceMap?: unknown[];
  semanticCapabilities?: readonly string[];
  diagnostics: readonly CompileDiagnostic[];
}

export function matchesCompileResponse(response: CompileResponse, expected: { requestId: number; sourceVersion: number; purpose: CompilePurpose }): boolean {
  return response.kind === "compiled" && response.requestId === expected.requestId && response.sourceVersion === expected.sourceVersion && response.purpose === expected.purpose;
}

function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function parseCompileRequest(value: unknown): CompileRequest {
  if (!plainRecord(value)) throw new Error("Compile request must be a plain object");
  const allowed = new Set(["kind", "requestId", "source", "sourceVersion", "purpose"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new Error("Compile request contains unknown fields");
  if (value.kind !== "compile") throw new Error("Compile request kind must be compile");
  if (!Number.isSafeInteger(value.requestId) || (value.requestId as number) < 0) throw new Error("Compile requestId must be a non-negative safe integer");
  if (typeof value.source !== "string") throw new Error("Compile source must be a string");
  if (!Number.isSafeInteger(value.sourceVersion) || (value.sourceVersion as number) < 0) throw new Error("Compile sourceVersion must be a non-negative safe integer");
  if (value.purpose !== undefined && !["editor", "proposal", "ai-validation"].includes(value.purpose as string)) throw new Error("Compile purpose is invalid");
  return value as unknown as CompileRequest;
}

function authoredIdentitySpans(source: string) {
  return [...source.matchAll(/\bidentity\s+"([^"]+)"/g)].map((match) => {
    const start = match.index ?? 0;
    const lineStart = source.lastIndexOf("\n", start) + 1;
    const lineEnd = source.indexOf("\n", start);
    return { stableId: match[1], span: { start: lineStart, end: lineEnd < 0 ? source.length : lineEnd, line: source.slice(0, lineStart).split("\n").length, column: start - lineStart + 1 }, propertyPaths: [] };
  });
}

export function handleCompileRequest(value: unknown): CompileResponse {
  let request: CompileRequest;
  try { request = parseCompileRequest(value); }
  catch (error) {
    return { kind: "protocol-error", requestId: -1, purpose: "editor", sourceVersion: -1, graph: { name: "Slopmissle", nodes: [], edges: [] }, diagnostics: [{ code: "INVALID_COMPILE_REQUEST", message: error instanceof Error ? error.message : String(error) }] };
  }
  const { requestId, source, sourceVersion, purpose = "editor" } = request;
  const graph = parseSlopmissleApplication(source);
  try {
    const application = compile(source);
    const ui = lowerToUi(application);
    return { kind: "compiled", requestId, purpose, sourceVersion, graph, application, ui,
      sourceMap: [...graph.nodes.map((node) => ({ stableId: node.stableId, declarationId: node.id, span: node.sourceSpan, propertyPaths: node.propertyPaths })), ...authoredIdentitySpans(source)],
      semanticCapabilities: semanticOperationKinds, diagnostics: [] };
  } catch (error) {
    const diagnostics = error instanceof CompileError ? error.diagnostics
      : error instanceof UiLoweringError ? error.diagnostics.map((item) => ({ code: "UI_LOWERING", message: item.message, targetId: item.targetId }))
      : [{ code: "COMPILE_FAILED", message: error instanceof Error ? error.message : String(error) }];
    return { kind: "compiled", requestId, purpose, sourceVersion, graph, diagnostics };
  }
}
