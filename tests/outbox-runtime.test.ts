import { describe, expect, it, vi } from "vitest";
import {
  createRuntimeOutboxParticipant,
  createRuntimeOutboxWorker,
  type RuntimeOutboxClaim,
  type RuntimeOutboxWorkStore,
} from "@slopmissle/runtime";

function memoryOutboxStore(claims: RuntimeOutboxClaim[], calls: string[]): RuntimeOutboxWorkStore {
  let returned = false;
  return {
    async enqueue(_event, _payload, options = {}) { return options.id ?? "memory-event"; },
    claim(events, context) {
      calls.push(`claim:${events.join(",")}:${context.limit}`);
      if (returned) return [];
      returned = true;
      return claims;
    },
    async redrive(id) { calls.push(`redrive:${id}`); return true; },
  };
}

describe("database-neutral outbox worker", () => {
  it("routes a claimed event and delegates durable completion to its store", async () => {
    const calls: string[] = [];
    const claim: RuntimeOutboxClaim = {
      event: { id: "event-1", event: "Changed", payload: { id: 1 }, occurredAt: "2026-08-05T12:00:00.000Z", attempt: 1 },
      begin() { calls.push("begin"); },
      succeed() { calls.push("succeed"); },
      fail() { calls.push("fail"); },
      release() { calls.push("release"); },
    };
    const worker = createRuntimeOutboxWorker(memoryOutboxStore([claim], calls), {
      name: "memory-outbox",
      batchSize: 4,
    });
    await worker.register(["Changed"], async (event) => { calls.push(`deliver:${event.id}`); });
    await worker.start();
    await worker.drain();

    expect(calls).toEqual(["claim:Changed:4", "begin", "deliver:event-1", "succeed"]);
    expect(worker.health()).toEqual({ status: "healthy" });
  });

  it("persists a provider-owned failure without exposing database behavior", async () => {
    const calls: string[] = [];
    const claim: RuntimeOutboxClaim = {
      event: { id: "event-2", event: "Changed", payload: null, occurredAt: "2026-08-05T12:00:00.000Z", attempt: 2 },
      begin() { calls.push("begin"); },
      succeed() { calls.push("succeed"); },
      fail(error) { calls.push(`fail:${error.message}`); },
      release() { calls.push("release"); },
    };
    const worker = createRuntimeOutboxWorker(memoryOutboxStore([claim], calls), { name: "memory-outbox" });
    await worker.register(["Changed"], async () => { throw new Error("secret provider failure"); });
    await worker.start();
    await worker.drain();

    expect(calls).toEqual(["claim:Changed:32", "begin", "fail:Outbox delivery failed"]);
    expect(worker.health()).toEqual({ status: "degraded", message: "Outbox delivery failed" });
  });

  it("rejects ambiguous registrations and rolls participant lifecycle back after failures", async () => {
    const worker = createRuntimeOutboxWorker(memoryOutboxStore([], []), { name: "registrations" });
    await worker.register(["Changed"], async () => undefined);
    expect(() => worker.register(["Changed"], async () => undefined)).toThrow("already has");
    expect(() => worker.register(["", "Other"], async () => undefined)).toThrow("non-empty");
    expect(() => worker.register(["Other", "Other"], async () => undefined)).toThrow("duplicate");

    const startFailure = new Error("start failed");
    const stopFailure = new Error("stop failed");
    const unregister = vi.fn();
    let startFails = true;
    const adapter = {
      enqueue: vi.fn(), register: vi.fn(() => ({ unregister })), start: vi.fn(async () => { if (startFails) throw startFailure; }),
      health: vi.fn(() => ({ status: "healthy" as const })), drain: vi.fn(), stop: vi.fn(async () => { throw stopFailure; }), redrive: vi.fn(),
    };
    const participant = createRuntimeOutboxParticipant([], adapter, {});
    await expect(participant.start()).rejects.toBe(startFailure);
    expect(unregister).toHaveBeenCalledOnce();
    startFails = false;
    await participant.start();
    await expect(participant.stop()).rejects.toBe(stopFailure);
    expect(unregister).toHaveBeenCalledTimes(2);
  });

  it("releases begin failures and never rewrites successful delivery as failed when completion storage fails", async () => {
    const beginFailure = new Error("attempt store unavailable");
    const release = vi.fn(async () => { throw new Error("release unavailable"); });
    const fail = vi.fn();
    const beginClaim: RuntimeOutboxClaim = {
      event: { id: "begin", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 },
      begin: async () => { throw beginFailure; }, succeed: vi.fn(), fail, release,
    };
    const beginWorker = createRuntimeOutboxWorker(memoryOutboxStore([beginClaim], []), { name: "begin-failure" });
    beginWorker.register(["Changed"], vi.fn());
    await beginWorker.start(); await beginWorker.drain();
    expect(release).toHaveBeenCalledOnce();
    expect(fail).not.toHaveBeenCalled();
    expect(beginWorker.health()).toMatchObject({ status: "degraded", message: beginFailure.message });

    const completionFailure = new Error("completion store unavailable");
    const completionFail = vi.fn();
    const completionClaim: RuntimeOutboxClaim = {
      event: { id: "complete", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 },
      begin: vi.fn(), succeed: async () => { throw completionFailure; }, fail: completionFail, release: vi.fn(),
    };
    const completionWorker = createRuntimeOutboxWorker(memoryOutboxStore([completionClaim], []), { name: "completion-failure" });
    completionWorker.register(["Changed"], async () => undefined);
    await completionWorker.start(); await completionWorker.drain();
    expect(completionFail).not.toHaveBeenCalled();
    expect(completionWorker.health()).toMatchObject({ status: "degraded", message: completionFailure.message });
  });
});
