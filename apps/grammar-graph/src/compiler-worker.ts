/// <reference lib="webworker" />
import { handleWorkerMessage, type WorkerRequest } from "./compiler-protocol.js";
export type { CompileRequest, EditRequest, WorkerRequest } from "./compiler-protocol.js";

export interface CompilerWorkerPort {
  addEventListener(kind: "message", listener: (event: MessageEvent<WorkerRequest>) => void): void;
  postMessage(value: unknown): void;
}

export function registerCompilerWorker(worker: CompilerWorkerPort): void {
  worker.addEventListener("message", (event) => worker.postMessage(handleWorkerMessage(event.data)));
}
