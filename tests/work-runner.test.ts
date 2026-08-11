import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRuntimeLifecycleController,
  createRuntimeWorkRunner,
  executeRuntimeClaimedWork,
  RuntimeWorkLeaseLostError,
  type RuntimeClaimedWork,
  type RuntimeWorkErrorContext,
} from "@slopmissle/runtime";

function deferred<T = void>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

afterEach(() => vi.useRealTimers());

describe("RuntimeWorkRunner", () => {
  it("enforces capacity, owns polling, and drains claimed work without aborting it", async () => {
    vi.useFakeTimers();
    const first = deferred();
    const second = deferred();
    const executions: string[] = [];
    const limits: number[] = [];
    let claim = 0;
    const runner = createRuntimeWorkRunner({
      name: "portable-worker",
      pollIntervalMs: 100,
      batchSize: 4,
      maxConcurrency: 1,
      source: {
        claim(context) {
          limits.push(context.limit);
          claim += 1;
          if (claim === 1) return [{ id: "one", async execute() { executions.push("one"); await first.promise; } }];
          if (claim === 2) return [{ id: "two", async execute() { executions.push("two"); await second.promise; } }];
          return [];
        },
      },
    });

    await runner.start();
    await flush();
    expect(runner.snapshot).toMatchObject({ phase: "running", inFlight: 1 });
    expect(executions).toEqual(["one"]);
    expect(limits).toEqual([1]);

    await vi.advanceTimersByTimeAsync(100);
    expect(limits).toEqual([1]);
    first.resolve();
    await flush();
    await vi.advanceTimersByTimeAsync(100);
    await flush();
    expect(executions).toEqual(["one", "two"]);

    let drained = false;
    const draining = runner.drain().then(() => { drained = true; });
    await flush();
    expect(drained).toBe(false);
    expect(runner.snapshot.phase).toBe("draining");
    second.resolve();
    await draining;
    expect(runner.snapshot).toMatchObject({ phase: "stopped", inFlight: 0 });
  });

  it("renews leases and aborts execution when ownership is lost", async () => {
    vi.useFakeTimers();
    const errors: Array<{ error: Error; context: RuntimeWorkErrorContext }> = [];
    const observed = deferred<unknown>();
    let renewals = 0;
    const work: RuntimeClaimedWork = {
      id: "leased-one",
      lease: {
        durationMs: 300,
        renew() { renewals += 1; return false; },
      },
      execute(signal) {
        return new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => { observed.resolve(signal.reason); resolve(); }, { once: true });
        });
      },
    };
    let returned = false;
    const runner = createRuntimeWorkRunner({
      name: "lease-worker",
      pollIntervalMs: 1_000,
      source: { claim() { if (returned) return []; returned = true; return [work]; } },
      onError(error, context) { errors.push({ error, context }); },
    });

    await runner.start();
    await flush();
    await vi.advanceTimersByTimeAsync(100);
    const reason = await observed.promise;
    expect(renewals).toBe(1);
    expect(reason).toBeInstanceOf(RuntimeWorkLeaseLostError);
    expect(errors).toEqual([expect.objectContaining({ context: { stage: "heartbeat", workId: "leased-one" } })]);
    expect(runner.health()).toMatchObject({ status: "degraded" });
    await runner.drain();
  });

  it("treats renewal exceptions as lost ownership even when diagnostics throw", async () => {
    let heartbeat: (() => void) | undefined;
    let observed: unknown;
    const execution = executeRuntimeClaimedWork({
      id: "uncertain-lease",
      lease: { durationMs: 300, renew: async () => { throw new Error("database unavailable"); } },
      execute: (signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => {
        observed = signal.reason;
        resolve();
      }, { once: true })),
    }, {
      setHeartbeat: (callback) => { heartbeat = callback; return "heartbeat"; },
      clearHeartbeat: vi.fn(),
      onHeartbeatError: () => { throw new Error("diagnostic failed"); },
    });
    await flush();
    heartbeat?.();
    await expect(execution).rejects.toBeInstanceOf(RuntimeWorkLeaseLostError);
    expect(observed).toBeInstanceOf(RuntimeWorkLeaseLostError);
  });

  it("observes a lost lease from a renewal that settles after execution returns", async () => {
    const renewal = deferred<boolean>();
    let heartbeat: (() => void) | undefined;
    const execution = executeRuntimeClaimedWork({
      id: "late-renewal",
      lease: { durationMs: 300, renew: () => renewal.promise },
      execute: async () => { heartbeat?.(); },
    }, {
      setHeartbeat: (callback) => { heartbeat = callback; return "heartbeat"; },
      clearHeartbeat: vi.fn(),
    });
    await flush();
    renewal.resolve(false);
    await expect(execution).rejects.toBeInstanceOf(RuntimeWorkLeaseLostError);
  });

  it("aborts in-flight work on stop and remains database agnostic", async () => {
    const stopped = deferred<unknown>();
    const runner = createRuntimeWorkRunner({
      name: "synchronous-source",
      source: {
        claim: () => [{
          id: "local-item",
          execute(signal) {
            return new Promise<void>((resolve) => {
              signal.addEventListener("abort", () => { stopped.resolve(signal.reason); resolve(); }, { once: true });
            });
          },
        }],
      },
    });
    await runner.start();
    await flush();
    const stopping = runner.stop();
    expect(await stopped.promise).toBeInstanceOf(Error);
    await stopping;
    expect(runner.snapshot.phase).toBe("stopped");
  });

  it("reports claim failures and can be restarted cleanly", async () => {
    vi.useFakeTimers();
    let fail = true;
    const runner = createRuntimeWorkRunner({
      name: "recovering-worker",
      pollIntervalMs: 50,
      source: { claim() { if (fail) throw new Error("temporary source failure"); return []; } },
    });
    await runner.start();
    expect(runner.health()).toEqual({ status: "degraded", message: "temporary source failure" });
    fail = false;
    await runner.drain();
    await runner.start();
    expect(runner.health()).toEqual({ status: "healthy" });
    await runner.stop();
  });

  it("registers process, outbox, and scheduler runners through one lifecycle contract", async () => {
    const participants = ["process", "outbox", "scheduler"].map((name) => createRuntimeWorkRunner({
      name,
      source: { claim: () => [] },
    }));
    const lifecycle = createRuntimeLifecycleController("portable", participants);
    await lifecycle.start();
    const readiness = await lifecycle.readiness();
    expect(readiness.ready).toBe(true);
    expect(readiness.checks.map((check) => check.participant)).toEqual(["process", "outbox", "scheduler"]);
    await lifecycle.drain();
    await lifecycle.shutdown();
    expect(lifecycle.phase).toBe("stopped");
  });
});
