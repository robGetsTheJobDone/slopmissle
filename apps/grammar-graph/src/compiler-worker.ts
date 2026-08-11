/// <reference lib="webworker" />
import { handleCompileRequest, type CompileRequest } from "./compiler-protocol.js";
export type { CompileRequest } from "./compiler-protocol.js";

export interface CompilerWorkerPort {
  addEventListener(kind: "message", listener: (event: MessageEvent<CompileRequest>) => void): void;
  postMessage(value: unknown): void;
}

export function registerCompilerWorker(worker: CompilerWorkerPort): void {
  worker.addEventListener("message", (event) => worker.postMessage(handleCompileRequest(event.data)));
}
