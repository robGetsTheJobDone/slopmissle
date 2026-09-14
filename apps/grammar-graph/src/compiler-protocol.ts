/**
 * Worker protocol between the studio main thread and the compiler worker.
 *
 * The main thread never imports Langium: every parse, compile, lowering, and
 * semantic edit runs here, inside the worker, against the DSL contracts
 * (`buildWorkspaceModel`, `compileProject`, `lowerToUi`, `applySemanticEdits`).
 *
 *   compile  → { kind: "compiled", requestId, purpose, sourceVersion, model, application?, ui?, targets, diagnostics }
 *   edit     → { kind: "edited", requestId, sourceVersion, result } | { ..., error: { code, message } }
 *   invalid  → { kind: "protocol-error", requestId: -1, diagnostics }
 *
 * Responses are correlated by (requestId, sourceVersion, purpose); the main
 * thread drops anything that does not match the request it is waiting for.
 */
import {
  applySemanticEdits,
  buildWorkspaceModel,
  compileProject,
  CompileError,
  parseSemanticEditRequest,
  SemanticEditError,
  type BuildTargetProfile,
  type SemanticEditRequest,
  type SemanticEditResult,
  type WorkspaceModel,
  type WorkspaceTarget,
} from "@slopmissle/dsl";
import type { ApplicationIr } from "@slopmissle/ir";
import { lowerToUi, UiLoweringError, type UiIr } from "@slopmissle/ui";

export type CompilePurpose = "editor" | "proposal" | "ai-validation";
export const compilePurposes: readonly CompilePurpose[] = ["editor", "proposal", "ai-validation"];

export interface CompileDiagnostic { code: string; message: string; line?: number | undefined; column?: number | undefined; targetId?: string | undefined }

export interface CompileRequest { kind: "compile"; requestId: number; source: string; sourceVersion: number; purpose?: CompilePurpose }
export interface EditRequest { kind: "edit"; requestId: number; source: string; sourceVersion: number; operations: unknown[] }
export type WorkerRequest = CompileRequest | EditRequest;

export interface CompileResponse {
  kind: "compiled";
  requestId: number;
  purpose: CompilePurpose;
  sourceVersion: number;
  model: WorkspaceModel;
  application?: ApplicationIr;
  ui?: UiIr;
  targets: BuildTargetProfile[];
  diagnostics: CompileDiagnostic[];
}
export interface EditResponse {
  kind: "edited";
  requestId: number;
  sourceVersion: number;
  result?: SemanticEditResult;
  error?: { code: string; message: string };
}
export interface ProtocolErrorResponse { kind: "protocol-error"; requestId: number; diagnostics: CompileDiagnostic[] }
export type WorkerResponse = CompileResponse | EditResponse | ProtocolErrorResponse;

export function matchesCompileResponse(response: WorkerResponse, expected: { requestId: number; sourceVersion: number; purpose: CompilePurpose }): response is CompileResponse {
  return response.kind === "compiled" && response.requestId === expected.requestId && response.sourceVersion === expected.sourceVersion && response.purpose === expected.purpose;
}

function plainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function requireVersion(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error(`${label} must be a non-negative safe integer`);
  return value as number;
}

function requireEnvelope(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!plainRecord(value)) throw new Error("Worker request must be a plain object");
  const permitted = new Set(allowed);
  if (Object.keys(value).some((key) => !permitted.has(key))) throw new Error("Worker request contains unknown fields");
  return value;
}

export function parseCompileRequest(value: unknown): CompileRequest {
  const record = requireEnvelope(value, ["kind", "requestId", "source", "sourceVersion", "purpose"]);
  if (record.kind !== "compile") throw new Error("Compile request kind must be compile");
  const requestId = requireVersion(record.requestId, "Compile requestId");
  if (typeof record.source !== "string") throw new Error("Compile source must be a string");
  const sourceVersion = requireVersion(record.sourceVersion, "Compile sourceVersion");
  if (record.purpose !== undefined && !compilePurposes.includes(record.purpose as CompilePurpose)) throw new Error("Compile purpose is invalid");
  return { kind: "compile", requestId, source: record.source, sourceVersion, ...(record.purpose === undefined ? {} : { purpose: record.purpose as CompilePurpose }) };
}

export function parseEditRequest(value: unknown): EditRequest {
  const record = requireEnvelope(value, ["kind", "requestId", "source", "sourceVersion", "operations"]);
  if (record.kind !== "edit") throw new Error("Edit request kind must be edit");
  const requestId = requireVersion(record.requestId, "Edit requestId");
  if (typeof record.source !== "string") throw new Error("Edit source must be a string");
  const sourceVersion = requireVersion(record.sourceVersion, "Edit sourceVersion");
  if (!Array.isArray(record.operations) || record.operations.length === 0) throw new Error("Edit operations must be a non-empty array");
  return { kind: "edit", requestId, source: record.source, sourceVersion, operations: record.operations };
}

function protocolError(error: unknown): ProtocolErrorResponse {
  return { kind: "protocol-error", requestId: -1, diagnostics: [{ code: "INVALID_COMPILE_REQUEST", message: error instanceof Error ? error.message : String(error) }] };
}

function compileDiagnostics(error: unknown): CompileDiagnostic[] {
  if (error instanceof CompileError) return error.diagnostics.map(({ code, message, line, column }) => ({ code, message, line, column }));
  if (error instanceof UiLoweringError) return error.diagnostics.map((item) => ({ code: "UI_LOWERING", message: item.message, targetId: item.targetId }));
  return [{ code: "COMPILE_FAILED", message: error instanceof Error ? error.message : String(error) }];
}

/** Narrow a workspace target to the compiler's build-target profile, dropping absent optionals entirely. */
function buildTargetProfile(target: WorkspaceTarget): BuildTargetProfile {
  const { name, persistenceId, dialect, deploymentId, renderer, host, template, designSystemId } = target;
  return {
    name,
    persistenceId,
    dialect,
    ...(deploymentId === undefined ? {} : { deploymentId }),
    ...(renderer === undefined ? {} : { renderer }),
    ...(host === undefined ? {} : { host }),
    ...(template === undefined ? {} : { template }),
    ...(designSystemId === undefined ? {} : { designSystemId }),
  };
}

export function handleCompileRequest(value: unknown): CompileResponse | ProtocolErrorResponse {
  let request: CompileRequest;
  try { request = parseCompileRequest(value); } catch (error) { return protocolError(error); }
  const { requestId, source, sourceVersion, purpose = "editor" } = request;
  const model = buildWorkspaceModel(source);
  const base = { kind: "compiled" as const, requestId, purpose, sourceVersion, model };
  try {
    const compiled = compileProject(source);
    const ui = lowerToUi(compiled.application);
    return { ...base, application: compiled.application, ui, targets: compiled.targets, diagnostics: [] };
  } catch (error) {
    return { ...base, targets: model.targets.map(buildTargetProfile), diagnostics: compileDiagnostics(error) };
  }
}

/** Validate every operation against the request's source version, then apply the batch atomically. */
export function handleEditRequest(value: unknown): EditResponse | ProtocolErrorResponse {
  let request: EditRequest;
  try { request = parseEditRequest(value); } catch (error) { return protocolError(error); }
  const { requestId, source, sourceVersion } = request;
  try {
    const operations: SemanticEditRequest[] = request.operations.map((operation) => parseSemanticEditRequest(operation));
    const ids = new Set(operations.map((operation) => operation.operationId));
    if (ids.size !== operations.length) throw new SemanticEditError("INVALID_OPERATION", "Operation IDs must be unique within a proposal.");
    const stale = operations.find((operation) => operation.expectedSourceVersion !== sourceVersion);
    if (stale) throw new SemanticEditError("STALE_VERSION", `Operation ${stale.operationId} targets source version ${stale.expectedSourceVersion}, but the proposal targets version ${sourceVersion}.`);
    return { kind: "edited", requestId, sourceVersion, result: applySemanticEdits(source, operations) };
  } catch (error) {
    const code = error instanceof SemanticEditError ? error.code : "EDIT_FAILED";
    return { kind: "edited", requestId, sourceVersion, error: { code, message: error instanceof Error ? error.message : String(error) } };
  }
}

export function handleWorkerMessage(value: unknown): WorkerResponse {
  let isEdit = false;
  try { isEdit = plainRecord(value) && value.kind === "edit"; } catch (error) { return protocolError(error); }
  return isEdit ? handleEditRequest(value) : handleCompileRequest(value);
}
