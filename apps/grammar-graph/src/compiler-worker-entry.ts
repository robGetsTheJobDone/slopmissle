/// <reference lib="webworker" />
import { registerCompilerWorker } from "./compiler-worker.js";

registerCompilerWorker(self as unknown as DedicatedWorkerGlobalScope);
