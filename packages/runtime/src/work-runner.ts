export interface RuntimeWorkLease {
  readonly durationMs: number;
  renew(until: number): boolean | Promise<boolean>;
}

export interface RuntimeClaimedWork {
  readonly id: string;
  readonly lease?: RuntimeWorkLease;
  execute(signal: AbortSignal): void | Promise<void>;
}

export interface RuntimeWorkClaimContext {
  readonly worker: string;
  readonly limit: number;
  readonly now: number;
  readonly signal: AbortSignal;
}

export interface RuntimeWorkSource {
  claim(context: RuntimeWorkClaimContext): readonly RuntimeClaimedWork[] | Promise<readonly RuntimeClaimedWork[]>;
}

export interface RuntimeWorkRunnerOptions {
  name: string;
  source: RuntimeWorkSource;
  pollIntervalMs?: number;
  batchSize?: number;
  maxConcurrency?: number;
  now?: () => number;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  setHeartbeat?: (callback: () => void, delayMs: number) => unknown;
  clearHeartbeat?: (timer: unknown) => void;
  onError?: (error: Error, context: RuntimeWorkErrorContext) => void;
}

export interface RuntimeWorkErrorContext {
  readonly stage: "claim" | "execute" | "heartbeat";
  readonly workId?: string;
}

export interface RuntimeWorkRunnerSnapshot {
  readonly phase: "idle" | "running" | "draining" | "stopping" | "stopped";
  readonly inFlight: number;
  readonly lastError?: string;
}

export interface RuntimeWorkRunner {
  readonly name: string;
  readonly snapshot: RuntimeWorkRunnerSnapshot;
  start(): Promise<void>;
  wake(): void;
  health(): { status: "healthy" | "degraded"; message?: string };
  drain(): Promise<void>;
  stop(): Promise<void>;
}

export class RuntimeWorkLeaseLostError extends Error {
  constructor(readonly workId: string) {
    super(`Runtime work lease was lost: ${workId}`);
    this.name = "RuntimeWorkLeaseLostError";
  }
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

function normalizeError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

export interface RuntimeClaimedWorkExecutionOptions {
  now?: () => number;
  signal?: AbortSignal;
  setHeartbeat?: (callback: () => void, delayMs: number) => unknown;
  clearHeartbeat?: (timer: unknown) => void;
  onHeartbeatError?: (error: Error) => void;
}

export async function executeRuntimeClaimedWork(
  work: RuntimeClaimedWork,
  options: RuntimeClaimedWorkExecutionOptions = {},
): Promise<void> {
  if (!work.id) throw new Error("Runtime claimed work id is required");
  const now = options.now ?? Date.now;
  const setHeartbeat = options.setHeartbeat ?? ((callback, delayMs) => setInterval(callback, delayMs));
  const clearHeartbeat = options.clearHeartbeat ?? ((timer) => clearInterval(timer as ReturnType<typeof setInterval>));
  const controller = new AbortController();
  const abort = (): void => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  let heartbeat: unknown;
  let lostLease: RuntimeWorkLeaseLostError | undefined;
  let renewalChain = Promise.resolve();
  if (work.lease) {
    const durationMs = positiveInteger(work.lease.durationMs, `Lease duration for ${work.id}`);
    const intervalMs = Math.max(100, Math.floor(durationMs / 3));
    heartbeat = setHeartbeat(() => {
      renewalChain = renewalChain.then(() => Promise.resolve(work.lease!.renew(now() + durationMs))).then((owned) => {
        if (owned || controller.signal.aborted) return;
        lostLease = new RuntimeWorkLeaseLostError(work.id);
        controller.abort(lostLease);
      }, (error: unknown) => {
        try { options.onHeartbeatError?.(normalizeError(error)); } catch { /* Diagnostics cannot retain a lost lease. */ }
        if (!controller.signal.aborted) {
          lostLease = new RuntimeWorkLeaseLostError(work.id);
          controller.abort(lostLease);
        }
      });
    }, intervalMs);
    (heartbeat as { unref?: () => void })?.unref?.();
  }
  let executionError: unknown;
  try { await work.execute(controller.signal); } catch (error) { executionError = error; }
  finally {
    if (heartbeat !== undefined) clearHeartbeat(heartbeat);
    options.signal?.removeEventListener("abort", abort);
    await renewalChain;
  }
  if (executionError !== undefined) throw executionError;
  if (lostLease) throw lostLease;
}

export function createRuntimeWorkRunner(options: RuntimeWorkRunnerOptions): RuntimeWorkRunner {
  if (!options.name) throw new Error("Runtime work runner name is required");
  const pollIntervalMs = positiveInteger(options.pollIntervalMs ?? 1_000, "pollIntervalMs");
  const batchSize = positiveInteger(options.batchSize ?? 32, "batchSize");
  const maxConcurrency = positiveInteger(options.maxConcurrency ?? batchSize, "maxConcurrency");
  const now = options.now ?? Date.now;
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const setHeartbeat = options.setHeartbeat ?? ((callback, delayMs) => setInterval(callback, delayMs));
  const clearHeartbeat = options.clearHeartbeat ?? ((timer) => clearInterval(timer as ReturnType<typeof setInterval>));
  let phase: RuntimeWorkRunnerSnapshot["phase"] = "idle";
  let lastError: string | undefined;
  let pollTimer: unknown;
  let polling: Promise<void> | undefined;
  let claimController: AbortController | undefined;
  const inFlight = new Map<string, { task: Promise<void>; controller: AbortController }>();

  const report = (error: unknown, context: RuntimeWorkErrorContext): void => {
    const normalized = normalizeError(error);
    lastError = normalized.message;
    try { options.onError?.(normalized, context); } catch { /* Diagnostics cannot stop the runner. */ }
  };
  const snapshot = (): RuntimeWorkRunnerSnapshot => ({
    phase,
    inFlight: inFlight.size,
    ...(lastError === undefined ? {} : { lastError }),
  });
  const execute = (work: RuntimeClaimedWork): void => {
    if (!work.id) {
      report(new Error("Runtime claimed work id is required"), { stage: "execute" });
      return;
    }
    if (inFlight.has(work.id)) {
      report(new Error(`Runtime work source returned an in-flight claim twice: ${work.id}`), { stage: "claim", workId: work.id });
      return;
    }
    const controller = new AbortController();
    const task = Promise.resolve()
      .then(() => executeRuntimeClaimedWork(work, {
        now,
        signal: controller.signal,
        setHeartbeat,
        clearHeartbeat,
        onHeartbeatError: (error) => report(error, { stage: "heartbeat", workId: work.id }),
      }))
      .catch((error: unknown) => report(error, {
        stage: error instanceof RuntimeWorkLeaseLostError ? "heartbeat" : "execute",
        workId: work.id,
      }))
      .finally(() => {
        inFlight.delete(work.id);
      });
    inFlight.set(work.id, { task, controller });
  };
  const pollOnce = async (): Promise<void> => {
    if (phase !== "running") return;
    const capacity = maxConcurrency - inFlight.size;
    if (capacity <= 0) return;
    const limit = Math.min(batchSize, capacity);
    const controller = new AbortController();
    claimController = controller;
    let claims: readonly RuntimeClaimedWork[];
    try {
      claims = await options.source.claim({ worker: options.name, limit, now: now(), signal: controller.signal });
    } finally {
      if (claimController === controller) claimController = undefined;
    }
    if (claims.length > limit) {
      throw new Error(`Runtime work source returned ${claims.length} claims for limit ${limit}`);
    }
    const ids = new Set<string>();
    for (const work of claims) {
      if (ids.has(work.id)) {
        report(new Error(`Runtime work source returned duplicate claim: ${work.id}`), { stage: "claim", workId: work.id });
        continue;
      }
      ids.add(work.id);
      execute(work);
    }
  };
  const schedule = (): void => {
    if (phase !== "running" || pollTimer !== undefined) return;
    pollTimer = setTimer(() => {
      pollTimer = undefined;
      polling = pollOnce()
        .catch((error: unknown) => report(error, { stage: "claim" }))
        .finally(() => {
          polling = undefined;
          schedule();
        });
    }, pollIntervalMs);
  };
  const cancelPollTimer = (): void => {
    if (pollTimer !== undefined) clearTimer(pollTimer);
    pollTimer = undefined;
  };
  const settle = async (abort: boolean): Promise<void> => {
    cancelPollTimer();
    if (abort) claimController?.abort(new Error(`Runtime work runner stopped: ${options.name}`));
    await polling;
    if (abort) {
      for (const { controller } of inFlight.values()) controller.abort(new Error(`Runtime work runner stopped: ${options.name}`));
    }
    await Promise.allSettled([...inFlight.values()].map(({ task }) => task));
    phase = "stopped";
  };

  return {
    name: options.name,
    get snapshot() { return snapshot(); },
    async start() {
      if (phase === "running") return;
      if (phase === "draining" || phase === "stopping") throw new Error(`Cannot start runtime work runner while ${phase}`);
      phase = "running";
      lastError = undefined;
      try { await pollOnce(); } catch (error) { report(error, { stage: "claim" }); }
      schedule();
    },
    wake() {
      if (phase !== "running") return;
      cancelPollTimer();
      if (polling) return;
      polling = pollOnce()
        .catch((error: unknown) => report(error, { stage: "claim" }))
        .finally(() => { polling = undefined; schedule(); });
    },
    health: () => lastError
      ? { status: "degraded", message: lastError }
      : { status: "healthy" },
    async drain() {
      if (phase === "stopped" || phase === "idle") { phase = "stopped"; return; }
      phase = "draining";
      await settle(false);
    },
    async stop() {
      if (phase === "stopped" || phase === "idle") { phase = "stopped"; return; }
      phase = "stopping";
      await settle(true);
    },
  };
}
