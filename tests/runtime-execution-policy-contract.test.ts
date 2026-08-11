import { describe, expect, it, vi } from "vitest";
import {
  createRuntimeOutboxParticipant,
  createRuntimeOutboxWorker,
  createRuntimeWebhookDispatcher,
  type RuntimeOutboxAdapter,
  type RuntimeOutboxClaim,
  type RuntimeOutboxEvent,
  type RuntimeOutboxWorkStore,
} from "@slopmissle/runtime";

const outbound = {
  id: "webhook.outbound",
  name: "Outbound",
  direction: "sends" as const,
  events: ["Changed"],
  signing: "hmacSha256" as const,
  secretConfigurationKeys: ["WEBHOOK_SECRET"],
  endpointConfigurationKey: "WEBHOOK_ENDPOINT",
  retries: 3,
  backoff: "exponential" as const,
  timeoutSeconds: 2,
  deadLetter: true,
};

function dispatcher(overrides: Record<string, unknown> = {}) {
  return createRuntimeWebhookDispatcher({
    definitions: [outbound],
    transport: { send: vi.fn(async () => ({ status: 204 })) },
    resolveSecrets: () => ["secret"],
    resolveEndpoints: () => ["https://one.test/hook"],
    now: () => 1_000,
    sleep: vi.fn(async () => undefined),
    ...overrides,
  });
}

describe("runtime retry and event execution policies", () => {
  it.each([
    [199, false, false], [200, true, false], [299, true, false], [300, false, false],
    [408, false, true], [429, false, true], [499, false, false], [500, false, true],
  ] as const)("classifies webhook status %i exactly", async (status, delivered, retryable) => {
    const result = await dispatcher({
      definitions: [{ ...outbound, retries: 0, deadLetter: false }],
      transport: { send: async () => ({ status }) },
    }).dispatch("Outbound", "Changed", { id: 1 });
    expect(result).toMatchObject({ delivered, deadLettered: false, attempts: [{ attempt: 1, endpoint: "https://one.test/hook", startedAt: 1_000, status, retryable }] });
  });

  it("rotates endpoints, applies exact exponential backoff, signs once, and dead-letters exhaustion", async () => {
    const sleeps: number[] = [];
    const requests: unknown[] = [];
    const deadLetter = vi.fn();
    const result = await dispatcher({
      transport: { send: async (request: unknown) => { requests.push(request); return { status: 503 }; } },
      resolveEndpoints: () => ["https://one.test/hook", "http://two.test/hook", "https://three.test/hook"],
      sleep: async (milliseconds: number) => { sleeps.push(milliseconds); },
      deadLetter,
    }).dispatch("Outbound", "Changed", { id: 1 });
    expect(result).toMatchObject({
      delivered: false,
      deadLettered: true,
      attempts: [
        { attempt: 1, endpoint: "https://one.test/hook", retryable: true },
        { attempt: 2, endpoint: "http://two.test/hook", retryable: true },
        { attempt: 3, endpoint: "https://three.test/hook", retryable: true },
        { attempt: 4, endpoint: "https://one.test/hook", retryable: true },
      ],
    });
    expect(sleeps).toEqual([1_000, 2_000, 4_000]);
    expect(requests).toHaveLength(4);
    expect(requests.map((request) => (request as { body: string }).body)).toEqual(Array(4).fill((requests[0] as { body: string }).body));
    expect(JSON.parse((requests[0] as { body: string }).body)).toMatchObject({ timestamp: 1, deliveryId: result.deliveryId, event: "Changed", payload: { id: 1 } });
    expect(requests.every((request) => (request as { timeoutMs: number }).timeoutMs === 2_000)).toBe(true);
    expect(deadLetter).toHaveBeenCalledOnce();
    expect(deadLetter).toHaveBeenCalledWith({ definition: outbound, event: "Changed", payload: { id: 1 }, result });
  });

  it("uses fixed delay, stops after success or permanent failure, and normalizes thrown values", async () => {
    const sleeps: number[] = [];
    const statuses = [new Error("offline"), "socket", 429, 201];
    const result = await dispatcher({
      definitions: [{ ...outbound, backoff: "fixed", deadLetter: false }],
      transport: { send: async () => { const next = statuses.shift(); if (typeof next === "number") return { status: next }; throw next; } },
      sleep: async (milliseconds: number) => { sleeps.push(milliseconds); },
    }).dispatch("Outbound", "Changed", null);
    expect(result).toMatchObject({ delivered: true, deadLettered: false, attempts: [
      { attempt: 1, retryable: true, error: "offline" },
      { attempt: 2, retryable: true, error: "socket" },
      { attempt: 3, status: 429, retryable: true },
      { attempt: 4, status: 201, retryable: false },
    ] });
    expect(sleeps).toEqual([1_000, 1_000, 1_000]);

    const noDeadLetter = vi.fn();
    const permanent = await dispatcher({ definitions: [{ ...outbound, deadLetter: false }], transport: { send: async () => ({ status: 409 }) }, deadLetter: noDeadLetter }).dispatch("Outbound", "Changed", {});
    expect(permanent.attempts).toHaveLength(1);
    expect(noDeadLetter).not.toHaveBeenCalled();
  });

  it("selects the named definition and uses the default timer-backed sleep", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      let settled = false;
      const requests: Array<{ body: string }> = [];
      const pending = dispatcher({
        definitions: [{ ...outbound, name: "Other" }, { ...outbound, retries: 1, backoff: "fixed" }],
        transport: { send: async (request: { body: string }) => { requests.push(request); return { status: ++calls === 1 ? 500 : 200 }; } },
        sleep: undefined,
      }).dispatch("Outbound", "Changed", {});
      void pending.then(() => { settled = true; });
      await Promise.resolve(); await Promise.resolve();
      expect(calls).toBe(1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(pending).resolves.toMatchObject({ delivered: true, attempts: [{ status: 500 }, { status: 200 }] });
      expect(JSON.parse(requests[0]!.body).webhook).toBe("Outbound");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [{ direction: "receives" }, "Unknown or incomplete"],
    [{ endpointConfigurationKey: undefined }, "Unknown or incomplete"],
    [{ retries: undefined }, "Unknown or incomplete"],
    [{ backoff: undefined }, "Unknown or incomplete"],
    [{ timeoutSeconds: undefined }, "Unknown or incomplete"],
    [{ retries: -1 }, "invalid retry or timeout bounds"],
    [{ retries: 1.5 }, "invalid retry or timeout bounds"],
    [{ retries: 23 }, "invalid retry or timeout bounds"],
    [{ timeoutSeconds: 0 }, "Unknown or incomplete"],
    [{ timeoutSeconds: -1 }, "invalid retry or timeout bounds"],
    [{ timeoutSeconds: 1.5 }, "invalid retry or timeout bounds"],
    [{ timeoutSeconds: Math.floor(Number.MAX_SAFE_INTEGER / 1_000) + 1 }, "invalid retry or timeout bounds"],
  ] as const)("rejects malformed outbound policy %#", async (change, message) => {
    await expect(dispatcher({ definitions: [{ ...outbound, ...change }] }).dispatch("Outbound", "Changed", {})).rejects.toThrow(message);
  });

  it.each([
    [() => [] as string[], () => ["https://one.test"], "No signing secret"],
    [() => ["secret"], () => [] as string[], "No endpoint"],
    [() => ["secret"], () => ["not a url"], "Invalid endpoint"],
    [() => ["secret"], () => ["ftp://one.test"], "Invalid endpoint"],
    [() => ["secret"], () => ["https://user:pass@one.test"], "Invalid endpoint"],
  ] as const)("validates webhook delivery dependencies %#", async (resolveSecrets, resolveEndpoints, message) => {
    await expect(dispatcher({ resolveSecrets, resolveEndpoints }).dispatch("Outbound", "Changed", {})).rejects.toThrow(message);
  });

  it("does not require a dead-letter callback when dead-letter recording is enabled", async () => {
    await expect(dispatcher({ transport: { send: async () => ({ status: 500 }) }, deadLetter: undefined }).dispatch("Outbound", "Changed", {}))
      .resolves.toMatchObject({ delivered: false, deadLettered: true, attempts: [{ attempt: 1 }, { attempt: 2 }, { attempt: 3 }, { attempt: 4 }] });
  });

  it("accepts only the largest retry and timeout values whose derived milliseconds remain safe", async () => {
    const sleeps: number[] = [];
    const requests: Array<{ timeoutMs: number }> = [];
    const send = vi.fn(async (request: { timeoutMs: number }) => { requests.push(request); return { status: 500 }; });
    const result = await dispatcher({
      definitions: [{ ...outbound, retries: 22, backoff: "exponential", timeoutSeconds: Math.floor(Number.MAX_SAFE_INTEGER / 1_000) }],
      transport: { send }, sleep: async (milliseconds: number) => { sleeps.push(milliseconds); },
    }).dispatch("Outbound", "Changed", {});
    expect(result.attempts).toHaveLength(23);
    expect(send).toHaveBeenCalledTimes(23);
    expect(sleeps).toHaveLength(22);
    expect(sleeps.at(-1)).toBe(2_097_152_000);
    expect(requests[0]!.timeoutMs).toBe(9_007_199_254_740_000);
  });

  it("routes every outbox consumer in declaration order and preserves lifecycle failure precedence", async () => {
    let deliver: ((event: RuntimeOutboxEvent) => Promise<void>) | undefined;
    const calls: string[] = [];
    const startFailure = new Error("adapter start failed");
    const unregisterFailure = new Error("unregister failed");
    let failStart = false;
    let failUnregister = false;
    const adapter: RuntimeOutboxAdapter = {
      enqueue: async () => "id",
      register: vi.fn(async (_events, handler) => { deliver = handler; return { unregister: async () => { calls.push("unregister"); if (failUnregister) throw unregisterFailure; } }; }),
      start: async () => { calls.push("start"); if (failStart) throw startFailure; },
      health: () => ({ status: "healthy" }), drain: async () => { calls.push("drain"); },
      stop: async () => { calls.push("stop"); }, redrive: async () => true,
    };
    const consumers = {
      workflow: async (name: string) => { calls.push(`workflow:${name}`); },
      subscription: async (name: string) => { calls.push(`subscription:${name}`); },
      webhook: async (name: string) => { calls.push(`webhook:${name}`); },
      searchIndex: async (name: string) => { calls.push(`search:${name}`); },
    };
    const participant = createRuntimeOutboxParticipant([{ name: "Changed", workflows: ["w1", "w2"], subscriptions: ["s1"], webhooks: ["h1"], searchIndexes: ["i1"] }], adapter, consumers);
    expect(participant.name).toBe("outbox");
    await participant.start();
    expect(adapter.register).toHaveBeenCalledWith(["Changed"], expect.any(Function));
    await deliver!({ id: "event", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 });
    await participant.drain();
    await participant.stop();
    expect(calls).toEqual(["start", "workflow:w1", "workflow:w2", "subscription:s1", "webhook:h1", "search:i1", "drain", "stop", "unregister"]);

    failStart = true; failUnregister = true;
    const failing = createRuntimeOutboxParticipant([], adapter, {});
    await expect(failing.start()).rejects.toBe(startFailure);
    failStart = false; failUnregister = false;
    await failing.start();
    expect(adapter.register).toHaveBeenCalledTimes(3);
  });

  it("delegates outbox writer, redrive, option, registration, and claim contracts exactly", async () => {
    const calls: unknown[] = [];
    const store: RuntimeOutboxWorkStore = {
      enqueue: async (event, payload, options) => { calls.push(["enqueue", event, payload, options]); return "event-id"; },
      redrive: async (id) => { calls.push(["redrive", id]); return id === "event-id"; },
      claim: async (events, context) => { calls.push(["claim", events, { worker: context.worker, limit: context.limit, now: context.now, aborted: context.signal.aborted }]); return []; },
    };
    const errors: string[] = [];
    const worker = createRuntimeOutboxWorker(store, { name: "exact-worker", batchSize: 3, maxConcurrency: 2, now: () => 777, pollIntervalMs: 99, onError: (error) => errors.push(error.message) });
    expect(await worker.enqueue("Changed", { id: 1 }, { id: "event-id", maxAttempts: 4 })).toBe("event-id");
    expect(await worker.redrive("event-id")).toBe(true);
    const first = await worker.register(["Changed", "Other"], async () => undefined);
    const second = await worker.register(["Third"], async () => undefined);
    await worker.start(); await worker.drain();
    expect(calls).toEqual([
      ["enqueue", "Changed", { id: 1 }, { id: "event-id", maxAttempts: 4 }],
      ["redrive", "event-id"],
      ["claim", ["Changed", "Other", "Third"], { worker: "exact-worker", limit: 2, now: 777, aborted: false }],
    ]);
    expect(errors).toEqual([]);
    await first.unregister(); await second.unregister();
    expect(() => worker.register(["Changed"], async () => undefined)).not.toThrow();
    expect(() => worker.register([], async () => undefined)).toThrow("non-empty");
    expect(() => worker.register(["Changed", "Fourth"], async () => undefined)).toThrow("already has");
  });

  it("never claims without registrations and reports claim failures through the supplied hook", async () => {
    const claim = vi.fn(async () => { throw new Error("claim unavailable"); });
    const store: RuntimeOutboxWorkStore = { enqueue: async () => "id", redrive: async () => false, claim };
    const noRegistration = createRuntimeOutboxWorker(store, { name: "empty" });
    await noRegistration.start(); await noRegistration.drain();
    expect(claim).not.toHaveBeenCalled();
    expect(noRegistration.health()).toEqual({ status: "healthy" });

    const errors: string[] = [];
    const failing = createRuntimeOutboxWorker(store, { name: "failing", onError: (error) => errors.push(error.message) });
    failing.register(["Changed"], async () => undefined);
    await failing.start(); await failing.drain();
    expect(claim).toHaveBeenCalledOnce();
    expect(errors).toEqual(["claim unavailable"]);
  });

  it("forwards leases and releases instead of succeeding when stop aborts after delivery", async () => {
    vi.useFakeTimers();
    try {
      const calls: string[] = [];
      let finishDelivery!: () => void;
      const delivered = new Promise<void>((resolve) => { finishDelivery = resolve; });
      const claim: RuntimeOutboxClaim = {
        event: { id: "leased", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 },
        lease: { durationMs: 300, renew: async (until) => { calls.push(`renew:${until}`); return true; } },
        begin: async () => { calls.push("begin"); }, succeed: async () => { calls.push("succeed"); },
        fail: async () => { calls.push("fail"); }, release: async () => { calls.push("release"); },
      };
      let returned = false;
      const store: RuntimeOutboxWorkStore = {
        enqueue: async () => "id", redrive: async () => false,
        claim: async () => { if (returned) return []; returned = true; return [claim]; },
      };
      const worker = createRuntimeOutboxWorker(store, { name: "leased", now: () => 1_000 });
      worker.register(["Changed"], async () => delivered);
      await worker.start();
      await vi.advanceTimersByTimeAsync(100);
      expect(calls).toContain("renew:1300");
      const stopping = worker.stop();
      finishDelivery();
      await stopping;
      expect(calls).toEqual(["begin", "renew:1300", "release"]);
    } finally { vi.useRealTimers(); }
  });

  it("honors the exact polling interval", async () => {
    vi.useFakeTimers();
    try {
      let claims = 0;
      const store: RuntimeOutboxWorkStore = { enqueue: async () => "id", redrive: async () => false, claim: async () => { claims++; return []; } };
      const worker = createRuntimeOutboxWorker(store, { name: "polling", pollIntervalMs: 99 });
      worker.register(["Changed"], async () => undefined);
      await worker.start();
      expect(claims).toBe(1);
      await vi.advanceTimersByTimeAsync(98); expect(claims).toBe(1);
      await vi.advanceTimersByTimeAsync(1); expect(claims).toBe(2);
      await worker.drain();
    } finally { vi.useRealTimers(); }
  });

  it("releases claims without an active matching handler", async () => {
    const calls: string[] = [];
    const claim: RuntimeOutboxClaim = {
      event: { id: "unexpected", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 },
      begin: async () => { calls.push("begin"); }, succeed: async () => { calls.push("succeed"); },
      fail: async () => { calls.push("fail"); }, release: async () => { calls.push("release"); },
    };
    let returned = false;
    const store: RuntimeOutboxWorkStore = {
      enqueue: async () => "id", redrive: async () => false,
      claim: async () => { if (returned) return []; returned = true; return [claim]; },
    };
    const worker = createRuntimeOutboxWorker(store, { name: "unmatched" });
    worker.register(["Other"], async () => { calls.push("deliver"); });
    await worker.start(); await worker.drain();
    expect(calls).toEqual(["release"]);
  });

  it.each([
    ["unknown", { name: "Missing", workflows: [], subscriptions: [], webhooks: [], searchIndexes: [] }, {}, "Unknown outbox event route"],
    ["workflow", { name: "Changed", workflows: ["work"], subscriptions: [], webhooks: [], searchIndexes: [] }, {}, "Missing outbox workflow consumer: work"],
    ["subscription", { name: "Changed", workflows: [], subscriptions: ["sub"], webhooks: [], searchIndexes: [] }, {}, "Missing outbox subscription consumer: sub"],
    ["webhook", { name: "Changed", workflows: [], subscriptions: [], webhooks: ["hook"], searchIndexes: [] }, {}, "Missing outbox webhook consumer: hook"],
    ["search", { name: "Changed", workflows: [], subscriptions: [], webhooks: [], searchIndexes: ["index"] }, {}, "Missing outbox search-index consumer: index"],
  ] as const)("fails closed for %s event routing", async (_label, route, consumers, message) => {
    let deliver: ((event: RuntimeOutboxEvent) => Promise<void>) | undefined;
    const adapter = {
      enqueue: vi.fn(), register: vi.fn((_events: readonly string[], handler: typeof deliver) => { deliver = handler; return { unregister: vi.fn() }; }),
      start: vi.fn(), health: vi.fn(() => ({ status: "healthy" as const })), drain: vi.fn(), stop: vi.fn(), redrive: vi.fn(),
    };
    const participant = createRuntimeOutboxParticipant(route.name === "Missing" ? [] : [route], adapter, consumers);
    await participant.start();
    await expect(deliver!({ id: "event", event: "Changed", payload: {}, occurredAt: new Date(0).toISOString(), attempt: 1 })).rejects.toThrow(message);
  });

  it("makes participant lifecycle idempotent and preserves stop before unregister failures", async () => {
    const stopFailure = new Error("stop primary");
    const unregisterFailure = new Error("unregister secondary");
    let failUnregister = true;
    const unregister = vi.fn(async () => { if (failUnregister) throw unregisterFailure; });
    const adapter = {
      enqueue: vi.fn(), register: vi.fn(async () => ({ unregister })), start: vi.fn(),
      health: vi.fn(() => ({ status: "degraded" as const, message: "health" })), drain: vi.fn(),
      stop: vi.fn(async () => { throw stopFailure; }), redrive: vi.fn(),
    };
    const participant = createRuntimeOutboxParticipant([], adapter, {});
    await participant.start(); await participant.start();
    expect(adapter.register).toHaveBeenCalledOnce(); expect(adapter.start).toHaveBeenCalledOnce();
    expect(participant.health()).toEqual({ status: "degraded", message: "health" });
    await participant.drain(); expect(adapter.drain).toHaveBeenCalledOnce();
    await expect(participant.stop()).rejects.toBe(stopFailure);
    expect(unregister).toHaveBeenCalledOnce();
    await expect(participant.start()).resolves.toBeUndefined();
    expect(adapter.register).toHaveBeenCalledOnce();
    await expect(participant.stop()).rejects.toBe(stopFailure);
    expect(unregister).toHaveBeenCalledTimes(2);

    const cleanupOnly = { ...adapter, stop: vi.fn(async () => undefined) };
    const cleanupParticipant = createRuntimeOutboxParticipant([], cleanupOnly, {});
    await cleanupParticipant.start();
    await expect(cleanupParticipant.stop()).rejects.toBe(unregisterFailure);
    failUnregister = false;
    await cleanupParticipant.stop();
    expect(unregister).toHaveBeenCalledTimes(4);

    const neverStarted = createRuntimeOutboxParticipant([], cleanupOnly, {});
    await expect(neverStarted.stop()).resolves.toBeUndefined();
  });
});
