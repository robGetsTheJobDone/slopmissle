/**
 * Main-thread client for the compiler worker. Correlates responses by
 * (requestId, sourceVersion, purpose) and rejects anything stale or malformed.
 */
import type { SemanticEditRequest, SemanticEditResult } from "@slopmissle/dsl";
import { matchesCompileResponse, type CompilePurpose, type CompileResponse, type WorkerRequest, type WorkerResponse } from "./compiler-protocol.js";

export interface WorkerLike {
  postMessage(value: WorkerRequest): void;
  addEventListener(kind: "message", listener: (event: MessageEvent) => void): void;
  terminate(): void;
}

export class SemanticEditClientError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "SemanticEditClientError";
  }
}

export interface CompilerClient {
  compile(source: string, sourceVersion: number, purpose: CompilePurpose): Promise<CompileResponse>;
  edit(source: string, sourceVersion: number, operations: SemanticEditRequest[]): Promise<SemanticEditResult>;
  /** Number of requests still waiting for a worker response. */
  readonly pending: number;
  dispose(): void;
}

export function createCompilerClient(worker: WorkerLike, onProtocolError?: (message: string) => void): CompilerClient {
  let nextRequestId = 0;
  const waiting = new Map<number, (response: WorkerResponse) => void>();
  worker.addEventListener("message", (event) => {
    const response = event.data as WorkerResponse | null;
    if (!response || typeof response !== "object") return;
    if (response.kind === "protocol-error") { onProtocolError?.(response.diagnostics.map((item) => item.message).join(" · ")); return; }
    const resolve = waiting.get(response.requestId);
    if (resolve) { waiting.delete(response.requestId); resolve(response); }
  });
  return {
    get pending() { return waiting.size; },
    compile(source, sourceVersion, purpose) {
      const requestId = ++nextRequestId;
      return new Promise((resolve, reject) => {
        waiting.set(requestId, (response) => {
          if (matchesCompileResponse(response, { requestId, sourceVersion, purpose })) resolve(response);
          else reject(new Error(`Stale compiler response for request ${requestId}`));
        });
        worker.postMessage({ kind: "compile", requestId, source, sourceVersion, purpose });
      });
    },
    edit(source, sourceVersion, operations) {
      const requestId = ++nextRequestId;
      return new Promise((resolve, reject) => {
        waiting.set(requestId, (response) => {
          if (response.kind !== "edited" || response.sourceVersion !== sourceVersion) { reject(new Error(`Stale edit response for request ${requestId}`)); return; }
          if (response.error) { reject(new SemanticEditClientError(response.error.code, response.error.message)); return; }
          if (!response.result) { reject(new SemanticEditClientError("EDIT_FAILED", "The worker returned no edit result.")); return; }
          resolve(response.result);
        });
        worker.postMessage({ kind: "edit", requestId, source, sourceVersion, operations });
      });
    },
    dispose() {
      waiting.clear();
      worker.terminate();
    },
  };
}
