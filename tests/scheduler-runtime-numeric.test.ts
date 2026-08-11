import { describe, expect, it, vi } from "vitest";
import {
  createInProcessSchedulerAdapter,
  createRuntimeDurableSchedulerAdapter,
  createRuntimeSchedulerParticipant,
  type RuntimeDiagnosticObserver,
  type RuntimeScheduleDefinition,
  type RuntimeScheduleOccurrence,
  type RuntimeSchedulerAdapter,
  type RuntimeSchedulerWorkClaim,
} from "@slopmissle/runtime";

const hour = 3_600_000;
const reference = Date.parse("2026-08-05T12:00:00.000Z");
const schedule = (overrides: Partial<RuntimeScheduleDefinition> = {}): RuntimeScheduleDefinition => ({
  id: "schedule.numeric", name: "Numeric", timing: "interval", expression: "1h", timezone: "UTC",
  missedRuns: "all", overlap: "queue", workflowId: "workflow.numeric", jobs: ["First", "Second"],
  failurePolicy: "halt", ...overrides,
});
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("durable scheduler facade numeric contracts", () => {
  it("covers empty, duplicate, unregister-before-dispatch, lease, and option projections", async () => {
    const claimCalls: string[] = [];
    let releaseClaim!: () => void;
    const claimGate = new Promise<void>((resolve) => { releaseClaim = resolve; });
    const claim: RuntimeSchedulerWorkClaim = {
      scheduleId: schedule().id, dueAt: reference, lease: { durationMs: 300, renew: async () => true },
      begin() { claimCalls.push("begin"); }, complete() { claimCalls.push("complete"); },
      skip() { claimCalls.push("skip"); }, release() { claimCalls.push("release"); },
    };
    const store = {
      upsert: vi.fn(),
      claim: vi.fn(async () => { await claimGate; return [claim]; }),
    };
    const errors: Error[] = [];
    const adapter = createRuntimeDurableSchedulerAdapter(store, {
      name: "numeric", pollIntervalMs: 1, batchSize: 1, maxConcurrency: 1,
      now: () => new Date(reference), onError: (error) => errors.push(error),
    });
    expect(adapter.health()).toEqual({ status: "healthy" });
    await adapter.start();
    await flush();
    expect(store.claim).not.toHaveBeenCalled();
    const registration = await adapter.register(schedule(), async () => undefined);
    await expect(adapter.register(schedule(), async () => undefined)).rejects.toThrow("Duplicate durable scheduler registration");
    await registration.unregister();
    releaseClaim();
    await adapter.drain();
    expect(claimCalls).toEqual(["release"]);
    await adapter.stop();
    expect(errors).toEqual([]);

    const defaults = createRuntimeDurableSchedulerAdapter({ upsert() {}, claim: () => [] }, { name: "defaults" });
    await defaults.start(); await defaults.drain(); await defaults.stop();
    await expect(defaults.register(schedule({ expression: "0s" }), async () => undefined)).rejects.toThrow();
  });

  it.each([
    ["all", "queue", reference - 2 * hour, reference - 2 * hour, reference - hour],
    ["latest", "queue", reference - 3 * hour, reference, reference + hour],
    ["all", "skip", reference, reference, reference + hour],
  ] as const)("completes %s missed runs with %s overlap", async (missedRuns, overlap, dueAt, expectedDue, expectedNext) => {
    const completions: unknown[] = [];
    const begins: unknown[] = [];
    const claim: RuntimeSchedulerWorkClaim = {
      scheduleId: schedule().id, dueAt,
      begin: (id, due) => { begins.push([id, due]); },
      complete: (completion) => { completions.push(completion); }, skip() {}, release() {},
    };
    let returned = false;
    const adapter = createRuntimeDurableSchedulerAdapter({
      upsert() {}, claim() { if (returned) return []; returned = true; return [claim]; },
    }, { name: `durable-${missedRuns}-${overlap}`, now: () => new Date(reference), pollIntervalMs: 1 });
    await adapter.register(schedule({ missedRuns, overlap }), async () => undefined);
    await adapter.start(); await adapter.drain();
    expect(begins).toEqual([[`${schedule().id}:${new Date(expectedDue).toISOString()}`, expectedDue]]);
    expect(completions).toEqual([expect.objectContaining({ occurrenceDueAt: expectedDue, nextRunAt: expectedNext, status: "succeeded" })]);
    await adapter.stop();
  });

  it("records callback failures, stringifies non-errors, and preserves completion before reporting", async () => {
    const calls: string[] = [];
    let returned = false;
    const adapter = createRuntimeDurableSchedulerAdapter({
      upsert() {}, claim() {
        if (returned) return []; returned = true;
        return [{ scheduleId: schedule().id, dueAt: reference, begin() { calls.push("begin"); }, complete(value) { calls.push(`complete:${value.status}:${value.error}`); }, skip() {}, release() {} }];
      },
    }, { name: "failure", now: () => new Date(reference), pollIntervalMs: 1, onError: (error) => calls.push(`error:${error.message}`) });
    await adapter.register(schedule(), async () => { throw "callback failed"; });
    await adapter.start(); await adapter.drain();
    expect(calls).toEqual(["begin", "complete:failed:callback failed", "error:callback failed"]);
    expect(adapter.health()).toMatchObject({ status: "degraded", message: "callback failed" });
    await adapter.stop();
  });
});

describe("in-process scheduler numeric contracts", () => {
  it("captures synchronous callbacks and hostile observers, degrades, reschedules, and clears timers", async () => {
    const timers: Array<{ callback: () => void; delay: number; cleared: boolean }> = [];
    let current = reference;
    const adapter = createInProcessSchedulerAdapter({
      now: () => new Date(current),
      setTimer(callback, delay) { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
      clearTimer(timer) { (timer as (typeof timers)[number]).cleared = true; },
      onError() { throw new Error("observer failed"); },
    });
    const registration = await adapter.register(schedule(), () => { throw new Error("sync failure"); });
    expect(() => adapter.register(schedule(), async () => undefined)).toThrow("Duplicate scheduler registration");
    await adapter.start(); await adapter.start();
    expect(timers[0]?.delay).toBe(hour);
    timers[0]!.callback();
    await flush(); await flush();
    expect(adapter.health()).toEqual({ status: "degraded", message: "sync failure" });
    expect(timers).toHaveLength(2);
    await registration.unregister();
    expect(timers[1]?.cleared).toBe(true);
    await adapter.drain(); await adapter.stop();

    const defaults = createInProcessSchedulerAdapter();
    expect(defaults.health()).toEqual({ status: "healthy" });
    let resolveDefault!: () => void;
    const defaultFired = new Promise<void>((resolve) => { resolveDefault = resolve; });
    await defaults.register(schedule({ id: "default", expression: "1ms" }), async () => { resolveDefault(); });
    await defaults.start(); await defaultFired; await flush(); await defaults.drain(); await defaults.stop();
    expect(() => defaults.register(schedule({ expression: "0s" }), async () => undefined)).toThrow();
  });

  it.each(["skip", "latest", "all"] as const)("applies the %s missed-run policy", async (missedRuns) => {
    const timers: Array<() => void> = [];
    const occurrences: RuntimeScheduleOccurrence[] = [];
    let current = reference;
    const adapter = createInProcessSchedulerAdapter({ now: () => new Date(current), setTimer(callback) { timers.push(callback); return callback; }, clearTimer() {} });
    const registration = await adapter.register(schedule({ missedRuns }), async (occurrence) => { occurrences.push(occurrence); });
    await adapter.start();
    current += 3 * hour;
    timers[0]!();
    await flush(); await flush();
    if (missedRuns === "skip") expect(occurrences).toEqual([]);
    else expect(occurrences[0]?.firedAt).toBe(new Date(missedRuns === "latest" ? current : reference + hour).toISOString());
    await registration.unregister();
    timers.at(-1)?.();
    await adapter.stop();
  });

  it("registers while running and waits for rejected in-flight work during stop", async () => {
    const timers: Array<() => void> = [];
    let reject!: (reason: unknown) => void;
    const pending = new Promise<void>((_resolve, rejectPromise) => { reject = rejectPromise; });
    const adapter = createInProcessSchedulerAdapter({ now: () => new Date(reference), setTimer(callback) { timers.push(callback); return callback; }, clearTimer() {} });
    await adapter.start();
    const registration = await adapter.register(schedule(), () => pending);
    timers[0]!(); await flush();
    const stopped = adapter.stop();
    reject(new Error("late"));
    await expect(stopped).resolves.toBeUndefined();
    await registration.unregister();
  });
});

describe("runtime scheduler participant numeric contracts", () => {
  const baseAdapter = (overrides: Partial<RuntimeSchedulerAdapter> = {}): RuntimeSchedulerAdapter => ({
    register: () => ({ unregister() {} }), start() {}, health: () => ({ status: "healthy" }), drain() {}, stop() {}, ...overrides,
  });

  it("validates identities and jobs", () => {
    expect(() => createRuntimeSchedulerParticipant([schedule(), schedule()], baseAdapter(), { dispatch() {} })).toThrow("Duplicate runtime schedule id");
    expect(() => createRuntimeSchedulerParticipant([schedule(), schedule({ id: "other" })], baseAdapter(), { dispatch() {} })).toThrow("Duplicate runtime schedule name");
    expect(() => createRuntimeSchedulerParticipant([schedule({ jobs: [] })], baseAdapter(), { dispatch() {} })).toThrow("has no workflow jobs");
  });

  it("cleans partial registrations in reverse, preserves start failure, and exposes health", async () => {
    const calls: string[] = [];
    let registration = 0;
    let cleanupFailures = 0;
    const primary = new Error("register failed");
    const adapter = baseAdapter({
      register(definition) {
        if (++registration === 3) throw primary;
        return { unregister() {
          calls.push(`unregister:${definition.id}`);
          if (definition.id === "two" && cleanupFailures++ === 0) throw new Error("cleanup failed");
        } };
      },
      health: () => ({ status: "degraded", message: "offline" }),
    });
    const participant = createRuntimeSchedulerParticipant([
      schedule({ id: "one", name: "One" }), schedule({ id: "two", name: "Two" }), schedule({ id: "three", name: "Three" }),
    ], adapter, { dispatch() {} });
    expect(participant.health()).toEqual({ status: "degraded", message: "offline" });
    await expect(participant.start()).rejects.toBe(primary);
    expect(calls).toEqual(["unregister:two", "unregister:one"]);
    await expect(participant.start()).resolves.toBeUndefined();
    expect(calls).toEqual(["unregister:two", "unregister:one", "unregister:two"]);
    await participant.stop();
    expect(calls.slice(-3)).toEqual(["unregister:three", "unregister:two", "unregister:one"]);
  });

  it("retains a transient unregister failure across stop and permits a clean restart only after retry", async () => {
    let active = 0;
    let registrations = 0;
    let unregisters = 0;
    const transient = new Error("transient unregister");
    const adapter = baseAdapter({
      register() {
        registrations++;
        active++;
        let closed = false;
        return { unregister() {
          unregisters++;
          if (unregisters === 1) throw transient;
          if (!closed) { closed = true; active--; }
        } };
      },
    });
    const participant = createRuntimeSchedulerParticipant([schedule()], adapter, { dispatch() {} });
    await participant.start();
    expect(active).toBe(1);
    await expect(participant.stop()).rejects.toBe(transient);
    expect(active).toBe(1);
    await expect(participant.stop()).resolves.toBeUndefined();
    expect(active).toBe(0);
    await participant.start();
    expect({ active, registrations, unregisters }).toEqual({ active: 1, registrations: 2, unregisters: 2 });
    await participant.stop();
    expect({ active, registrations, unregisters }).toEqual({ active: 0, registrations: 2, unregisters: 3 });
  });

  it("validates occurrences, supports diagnostics continue/halt, drains work, and applies stop precedence", async () => {
    const callbacks = new Map<string, (occurrence: RuntimeScheduleOccurrence) => Promise<void>>();
    const unregisterFailures: unknown[] = [];
    const stopFailure = new Error("stop failed");
    const adapter = baseAdapter({
      register(definition, fire) { callbacks.set(definition.id, fire); return { unregister() { callbacks.delete(definition.id); const failure = unregisterFailures.shift(); if (failure) throw failure; } }; },
      stop() { throw stopFailure; },
    });
    const events: unknown[] = [];
    const diagnostics: RuntimeDiagnosticObserver = {
      event(value) { events.push(value); },
      async asyncSpan(_span, work) { return await work(); },
      syncSpan(_span, work) { return work(); },
    };
    let resolveDispatch!: () => void;
    const blocked = new Promise<void>((resolve) => { resolveDispatch = resolve; });
    const dispatch = vi.fn(async (job: string) => { if (job === "First") { await blocked; throw new Error("job failed"); } });
    const participant = createRuntimeSchedulerParticipant([schedule({ failurePolicy: "continue" })], adapter, { dispatch }, diagnostics);
    await participant.start();
    await expect(callbacks.get(schedule().id)!({ occurrenceId: "", firedAt: "bad" })).rejects.toThrow("invalid occurrence");
    const firing = callbacks.get(schedule().id)!({ occurrenceId: "tick", firedAt: new Date(reference).toISOString() });
    const draining = participant.drain();
    resolveDispatch();
    await expect(firing).resolves.toBeUndefined();
    await draining;
    expect(dispatch.mock.calls.map(([job]) => job)).toEqual(["First", "Second"]);
    expect(events).toHaveLength(1);
    await expect(callbacks.get(schedule().id)?.({ occurrenceId: "late", firedAt: new Date(reference).toISOString() })).resolves.toBeUndefined();
    unregisterFailures.push(new Error("unregister failed"));
    await expect(participant.stop()).rejects.toBe(stopFailure);
    expect(callbacks.size).toBe(0);
  });

  it("returns unregister failure when stop succeeds and runs without diagnostics", async () => {
    let callback!: (occurrence: RuntimeScheduleOccurrence) => Promise<void>;
    const unregisterFailure = new Error("unregister only");
    const adapter = baseAdapter({ register(_schedule, fire) { callback = fire; return { unregister() { throw unregisterFailure; } }; } });
    const participant = createRuntimeSchedulerParticipant([schedule({ jobs: ["Only"] })], adapter, { dispatch() {} });
    await participant.start();
    await callback({ occurrenceId: "tick", firedAt: new Date(reference).toISOString() });
    await expect(participant.stop()).rejects.toBe(unregisterFailure);
  });
});
