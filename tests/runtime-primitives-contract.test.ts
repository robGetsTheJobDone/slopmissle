import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  AssetRuntimeError,
  assetAnonymousPrincipal,
  createAssetRuntime,
  createKeyValueRuntime,
  createKeyValueRuntimeIdempotencyCoordinator,
  createKeyValueRuntimeRateLimiter,
  createMemoryFeatureFlagProvider,
  createMemoryRuntimeAuditSink,
  createFetchRuntimeWebhookTransport,
  createQueryCacheManifest,
  createQueryResultCacheRuntime,
  createRuntimeAudit,
  createRuntimeFeatureFlagSnapshot,
  createRuntimeWebhookDispatcher,
  createRuntimeWebhookReceiver,
  resolveEnvironmentConfiguration,
  signWebhookRequest,
  verifyWebhookRequest,
  RuntimeConfigurationError,
  RuntimeFeatureFlagError,
  RuntimeAuditSinkError,
  WebhookVerificationError,
  type AuditDefinition,
  type KeyValueAdapter,
  type KeyValueStoreDefinition,
  type QueryCacheManifest,
  type RateLimitDefinition,
  type WebhookDefinition,
} from "@slopmissle/runtime";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";
import { createMemoryQueryCacheAdapter } from "@slopmissle/cache-memory";

const storeDefinition: KeyValueStoreDefinition = {
  id: "key-value-store.runtime", kind: "keyValueStore", name: "Runtime",
  namespaces: ["idempotency", "rate", "replay"], durability: "recoverable",
  operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
};

describe("runtime configuration and feature flag trust boundaries", () => {
  it("rejects duplicate, unsafe, inherited, and mistyped configuration values without exposing raw secrets", () => {
    const descriptor = { id: "config.secret", name: "Secret", environmentKey: "SECRET", valueKind: "string" as const, secret: true, required: true };
    const inherited = Object.create({ SECRET: "inherited-secret" }) as Record<string, string>;
    expect(() => resolveEnvironmentConfiguration([descriptor], inherited)).toThrow("is required");
    expect(() => resolveEnvironmentConfiguration([descriptor, descriptor], { SECRET: "safe" })).toThrow("declared more than once");
    expect(() => resolveEnvironmentConfiguration([{ ...descriptor, environmentKey: "__proto__" }], {})).toThrow("safe non-empty key");
    expect(() => resolveEnvironmentConfiguration([{ ...descriptor, valueKind: "integer", required: false, defaultValue: "1" }], {}))
      .toThrow(RuntimeConfigurationError);
  });

  it("isolates prototype-like flag names, inherited environments, duplicates, and invalid rollouts", async () => {
    const base = {
      id: "feature.safe", name: "__proto__", valueKind: "boolean" as const, defaultValue: false,
      environments: Object.create({ production: true }) as Record<string, boolean>, rolloutPercentage: 100,
      targeting: "global" as const, whenUnavailable: "useDefault" as const,
    };
    const snapshot = await createRuntimeFeatureFlagSnapshot([base], createMemoryFeatureFlagProvider(), { environment: "production" });
    expect(snapshot.get("__proto__")).toBe(false);
    expect(() => snapshot.get("toString")).toThrow("Unknown feature flag");
    await expect(createRuntimeFeatureFlagSnapshot([base, { ...base, id: "feature.other" }], createMemoryFeatureFlagProvider(), { environment: "production" }))
      .rejects.toBeInstanceOf(RuntimeFeatureFlagError);
    await expect(createRuntimeFeatureFlagSnapshot([{ ...base, rolloutPercentage: 101 }], createMemoryFeatureFlagProvider(), { environment: "production" }))
      .rejects.toThrow("invalid rollout");
  });
});

describe("key-value idempotency and rate-limit boundaries", () => {
  it("validates TTLs, increments, coordinator timing, and corrupt stored records before work", async () => {
    const adapter = createMemoryKeyValueAdapter();
    const store = createKeyValueRuntime(storeDefinition, adapter);
    expect(() => store.set("idempotency", "x", "x", { ttlMs: 0 })).toThrow("positive integer");
    expect(() => store.increment("rate", "x", 0.5)).toThrow("safe integer");
    expect(() => createKeyValueRuntimeIdempotencyCoordinator(store, { pollMs: 0 })).toThrow("positive safe integer");
    await store.set("idempotency", "action:Create:key", "not-json");
    const work = vi.fn();
    await expect(createKeyValueRuntimeIdempotencyCoordinator(store).execute({ kind: "action", name: "Create" }, "key", work))
      .rejects.toThrow("not valid JSON");
    expect(work).not.toHaveBeenCalled();
  });

  it("validates per-call retention before I/O and never returns a result whose completion CAS lost", async () => {
    const memory = createMemoryKeyValueAdapter();
    let calls = 0;
    const adapter: KeyValueAdapter = {
      ...memory,
      get: (...arguments_) => { calls++; return memory.get(...arguments_); },
      compareAndSet: async (namespace, key, expected, value, options) => {
        if (value.includes('"state":"completed"')) {
          await memory.set(namespace, key, JSON.stringify({ state: "completed", value: JSON.stringify("winner") }), options);
          return false;
        }
        return memory.compareAndSet(namespace, key, expected, value, options);
      },
    };
    const coordinator = createKeyValueRuntimeIdempotencyCoordinator(createKeyValueRuntime(storeDefinition, adapter));
    const work = vi.fn(async () => "uncommitted");
    await expect(coordinator.execute({ kind: "action", name: "Create" }, "cas", work)).resolves.toBe("winner");
    expect(work).toHaveBeenCalledOnce();
    const before = calls;
    await expect(coordinator.execute({ kind: "action", name: "Create" }, "invalid", work, { retentionMs: 0 }))
      .rejects.toThrow("positive safe integer");
    expect(calls).toBe(before);
  });

  it("enforces rate bounds and exact fixed-window reset behavior", async () => {
    let clock = 9_999;
    const store = createKeyValueRuntime(storeDefinition, createMemoryKeyValueAdapter({ clock: () => clock }));
    const limiter = createKeyValueRuntimeRateLimiter(store, () => clock);
    const limit: RateLimitDefinition = { id: "rate.x", kind: "rateLimit", name: "X", namespace: "rate", key: "global", permits: 1, windowSeconds: 10, burst: 0, unavailable: "deny" };
    expect((await limiter.consume(limit, "subject")).resetAt).toBe(10_000);
    expect((await limiter.consume(limit, "subject")).retryAfterMs).toBe(1);
    clock = 10_000;
    await expect(limiter.consume(limit, "subject")).resolves.toMatchObject({ allowed: true, retryAfterMs: 0, resetAt: 20_000 });
    await expect(limiter.consume({ ...limit, windowSeconds: 0 }, "subject")).rejects.toThrow("invalid bounds");
    await expect(limiter.consume(limit, "")).rejects.toThrow("must not be empty");
  });
});

const cacheManifest: QueryCacheManifest = { caches: [{
  id: "cache.search", kind: "queryCache", name: "SearchCache", queryId: "query.search", queryName: "Search",
  keyFields: ["term"], ttlSeconds: 1, stampede: "singleFlight", invalidationEvents: ["Changed"],
}] };

describe("query result cache isolation and degradation", () => {
  it("does not read inherited key fields and isolates throwing diagnostics", async () => {
    const adapter = createMemoryQueryCacheAdapter();
    const runtime = createQueryResultCacheRuntime(cacheManifest, adapter, { onError: () => { throw new Error("diagnostics failed"); } });
    const inherited = Object.create({ term: "secret" }) as Record<string, unknown>;
    await expect(runtime.read("Search", inherited, async () => "missing")).rejects.toThrow("plain objects");
    expect(await runtime.read("Search", { term: "secret" }, async () => "own")).toBe("own");

    const unavailable = createQueryResultCacheRuntime(cacheManifest, {
      read: async () => { throw new Error("cache offline"); }, write: vi.fn(), invalidate: async () => { throw new Error("cache offline"); },
    }, { onError: () => { throw new Error("diagnostics failed"); } });
    await expect(unavailable.read("Search", { term: "x" }, async () => "source")).resolves.toBe("source");
    await expect(unavailable.invalidateAll()).resolves.toBeUndefined();
  });

  it("rejects ambiguous manifests and never writes undefined or malformed expiry entries", async () => {
    expect(() => createQueryResultCacheRuntime({ caches: [cacheManifest.caches[0]!, { ...cacheManifest.caches[0]!, id: "cache.other", queryId: "query.other" }] }, createMemoryQueryCacheAdapter()))
      .toThrow("Ambiguous query cache identifier Search");
    const errors: unknown[] = [];
    const write = vi.fn(async () => true);
    const runtime = createQueryResultCacheRuntime(cacheManifest, {
      read: async () => ({ generation: 0, entry: { value: "1", freshUntil: 20, expiresAt: 10 } }), write, invalidate: vi.fn(),
    }, { now: () => 0, onError: (error) => errors.push(error) });
    await expect(runtime.read("Search", { term: "x" }, async () => undefined)).resolves.toBeUndefined();
    expect(write).not.toHaveBeenCalled();
    expect(errors).toHaveLength(2);
    expect(() => createQueryResultCacheRuntime({ caches: [{ ...cacheManifest.caches[0]!, ttlSeconds: 0 }] }, createMemoryQueryCacheAdapter()))
      .toThrow("invalid TTL");
    expect(() => createQueryResultCacheRuntime({ caches: [{ ...cacheManifest.caches[0]!, keyFields: ["term", "term"] }] }, createMemoryQueryCacheAdapter()))
      .toThrow("invalid TTL or key fields");
  });

  it("canonicalizes key ordering while separating numeric edge cases and rejecting non-JSON keys", async () => {
    const keys: string[] = [];
    const runtime = createQueryResultCacheRuntime(cacheManifest, {
      read: async (_cache, key) => { keys.push(key); return { generation: 0 }; },
      write: async () => true, invalidate: vi.fn(),
    });
    await runtime.read("Search", { term: { b: 2, a: 1 } }, async () => 1);
    await runtime.read("Search", { term: { a: 1, b: 2 } }, async () => 2);
    expect(keys[0]).toBe(keys[1]);
    await runtime.read("Search", { term: -0 }, async () => 3);
    await runtime.read("Search", { term: 0 }, async () => 4);
    expect(keys[2]).not.toBe(keys[3]);
    await expect(runtime.read("Search", { term: Number.NaN }, async () => 5)).rejects.toThrow("finite numbers");
    await expect(runtime.read("Search", { term: undefined }, async () => 5)).rejects.toThrow("undefined");
    await expect(runtime.read("Search", { term: new Date() }, async () => 5)).rejects.toThrow("plain objects");
  });

  it("derives cache manifests and rejects dangling query bindings", () => {
    const cache = cacheManifest.caches[0]!;
    const application = {
      nodes: [cache, { id: cache.queryId, kind: "query", name: cache.queryName }, { id: "event.changed", kind: "event", name: "Changed" }],
      edges: [
        { kind: "cachesQuery", from: cache.id, to: cache.queryId },
        { kind: "invalidatedBy", from: cache.id, to: "event.changed" },
      ],
    };
    expect(createQueryCacheManifest(application as never)).toMatchObject({ caches: [{ queryName: "Search", invalidationEvents: ["Changed"] }] });
    expect(() => createQueryCacheManifest({ ...application, nodes: [cache], edges: [] } as never)).toThrow("has no query");
  });
});

describe("webhook encoding and signature parsing", () => {
  const outbound: WebhookDefinition = { id: "out", name: "Out", direction: "sends", events: ["Changed"], signing: "hmacSha256", secretConfigurationKeys: ["SECRET"] };
  const inbound: WebhookDefinition = { id: "in", name: "In", direction: "receives", events: ["Changed"], signing: "hmacSha256", secretConfigurationKeys: ["SECRET"], replayWindowSeconds: 60, replayNamespace: "replay" };
  it("rejects empty secrets, cyclic payloads, duplicate signature components, and non-object envelopes", async () => {
    expect(() => signWebhookRequest(outbound, "Changed", {}, "")).toThrow("No signing secret");
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => signWebhookRequest(outbound, "Changed", cyclic, "secret")).toThrow(WebhookVerificationError);
    const now = 1_000_000;
    const signed = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", {}, "secret", { now, deliveryId: "one" });
    const malformed = { ...signed, headers: { ...signed.headers, "slopmissle-webhook-signature": `${signed.headers["slopmissle-webhook-signature"]},s=duplicate` } };
    const store = createKeyValueRuntime(storeDefinition, createMemoryKeyValueAdapter());
    await expect(verifyWebhookRequest(inbound, malformed, ["secret"], store, now)).rejects.toMatchObject({ code: "malformed_signature" });
    const raw = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", {}, "secret", { now, deliveryId: "two" });
    const nonObject = { ...raw, body: "null" };
    await expect(verifyWebhookRequest(inbound, nonObject, ["secret"], store, now)).rejects.toMatchObject({ code: "signature_mismatch" });
  });

  it("binds the signed envelope to the receiver and retains future-dated replay markers through expiry", async () => {
    const now = 1_000_000;
    const memory = createMemoryKeyValueAdapter({ clock: () => now });
    const ttls: number[] = [];
    const adapter: KeyValueAdapter = {
      ...memory,
      setIfAbsent: (namespace, key, value, options) => {
        if (options?.ttlMs !== undefined) ttls.push(options.ttlMs);
        return memory.setIfAbsent(namespace, key, value, options);
      },
      compareAndSet: (namespace, key, expected, value, options) => {
        if (options?.ttlMs !== undefined) ttls.push(options.ttlMs);
        return memory.compareAndSet(namespace, key, expected, value, options);
      },
    };
    const store = createKeyValueRuntime(storeDefinition, adapter);
    const wrong = signWebhookRequest(outbound, "Changed", {}, "secret", { now, deliveryId: "wrong-hook" });
    await expect(verifyWebhookRequest(inbound, wrong, ["secret"], store, now)).rejects.toMatchObject({ code: "invalid_payload" });

    const future = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", {}, "secret", { now: now + 60_000, deliveryId: "future" });
    await expect(verifyWebhookRequest(inbound, future, ["secret"], store, now)).resolves.toMatchObject({ webhook: "In" });
    expect(Math.max(...ttls)).toBeGreaterThanOrEqual(120_000);
    await expect(verifyWebhookRequest(inbound, future, ["secret"], store, now)).rejects.toMatchObject({ code: "replayed_delivery" });
  });

  it("leases concurrent delivery and releases the reservation when emission fails", async () => {
    const now = 1_000_000;
    const store = createKeyValueRuntime(storeDefinition, createMemoryKeyValueAdapter({ clock: () => now }));
    const signed = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", { value: 1 }, "secret", { now, deliveryId: "retryable" });
    let rejectFirst: ((reason: unknown) => void) | undefined;
    const firstEmission = new Promise<void>((_resolve, reject) => { rejectFirst = reject; });
    const emit = vi.fn()
      .mockImplementationOnce(() => firstEmission)
      .mockResolvedValueOnce(undefined);
    const receiver = createRuntimeWebhookReceiver({
      definitions: [inbound], resolveSecrets: () => ["secret"], resolveReplayStore: () => store, emit, now: () => now,
    });
    const first = receiver.receive("In", signed);
    await vi.waitFor(() => expect(emit).toHaveBeenCalledOnce());
    await expect(receiver.receive("In", signed)).rejects.toMatchObject({ code: "replayed_delivery" });
    rejectFirst?.(new Error("emit failed"));
    await expect(first).rejects.toThrow("emit failed");
    await expect(receiver.receive("In", signed)).resolves.toMatchObject({ deliveryId: "retryable" });
    expect(emit).toHaveBeenCalledTimes(2);
  });

  it("renews replay ownership while a slow emission remains in flight", async () => {
    let now = 1_000_000;
    const store = createKeyValueRuntime(storeDefinition, createMemoryKeyValueAdapter({ clock: () => now }));
    const signed = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", {}, "secret", { now, deliveryId: "slow" });
    const emission = new Promise<void>((resolve) => { (globalThis as typeof globalThis & { finishWebhook?: () => void }).finishWebhook = resolve; });
    let heartbeat: (() => void) | undefined;
    const receiver = createRuntimeWebhookReceiver({
      definitions: [inbound], resolveSecrets: () => ["secret"], resolveReplayStore: () => store,
      emit: () => emission, now: () => now,
      setHeartbeat: (callback) => { heartbeat = callback; return "timer"; }, clearHeartbeat: vi.fn(),
    });
    const first = receiver.receive("In", signed);
    await vi.waitFor(() => expect(heartbeat).toBeTypeOf("function"));
    now += 29_000;
    heartbeat?.();
    const replayKey = createHash("sha256").update("in:slow", "utf8").digest("hex");
    await vi.waitFor(async () => expect(await store.ttl("replay", replayKey)).toBeGreaterThan(29_000));
    now += 29_000;
    await expect(verifyWebhookRequest(inbound, signed, ["secret"], store, now)).rejects.toMatchObject({ code: "replayed_delivery" });
    (globalThis as typeof globalThis & { finishWebhook?: () => void }).finishWebhook?.();
    await expect(first).resolves.toMatchObject({ deliveryId: "slow" });
    delete (globalThis as typeof globalThis & { finishWebhook?: () => void }).finishWebhook;
  });

  it("fails closed after losing a replay heartbeat and preserves emission errors over release cleanup", async () => {
    const now = Date.now();
    const signed = signWebhookRequest(
      { ...inbound, direction: "sends" },
      "Changed",
      { value: 1 },
      "secret",
      { now, deliveryId: "lost-heartbeat" },
    );
    const memory = createMemoryKeyValueAdapter({ clock: () => now });
    let renewalAttempts = 0;
    const lostAdapter: KeyValueAdapter = {
      ...memory,
      compareAndSet: async (namespace, key, expected, value, options) => {
        if (typeof expected === "string" && expected.startsWith("pending:") && value === expected) {
          renewalAttempts += 1;
          return false;
        }
        return memory.compareAndSet(namespace, key, expected, value, options);
      },
    };
    let heartbeat: (() => void) | undefined;
    let finish!: () => void;
    const emission = new Promise<void>((resolve) => { finish = resolve; });
    const lostReceiver = createRuntimeWebhookReceiver({
      definitions: [inbound], resolveSecrets: () => ["secret"],
      resolveReplayStore: () => createKeyValueRuntime(storeDefinition, lostAdapter),
      emit: () => emission, now: () => now,
      setHeartbeat: (callback) => { heartbeat = callback; return "timer"; }, clearHeartbeat: vi.fn(),
    });
    const receiving = lostReceiver.receive("In", signed);
    await vi.waitFor(() => expect(heartbeat).toBeTypeOf("function"));
    heartbeat?.();
    await vi.waitFor(() => expect(renewalAttempts).toBe(1));
    finish();
    await expect(receiving).rejects.toMatchObject({ code: "replayed_delivery" });

    const cleanupMemory = createMemoryKeyValueAdapter({ clock: () => now });
    const cleanupAdapter: KeyValueAdapter = {
      ...cleanupMemory,
      compareAndSet: (namespace, key, expected, value, options) => {
        if (typeof value === "string" && value.startsWith("released:")) throw new Error("release cleanup failed");
        return cleanupMemory.compareAndSet(namespace, key, expected, value, options);
      },
    };
    const primary = new Error("emission failed");
    const cleanupReceiver = createRuntimeWebhookReceiver({
      definitions: [inbound], resolveSecrets: () => ["secret"],
      resolveReplayStore: () => createKeyValueRuntime(storeDefinition, cleanupAdapter),
      emit: async () => { throw primary; },
    });
    await expect(cleanupReceiver.receive("In", {
      ...signed,
      headers: {
        ...signed.headers,
        "slopmissle-webhook-signature": signWebhookRequest(
          { ...inbound, direction: "sends" }, "Changed", { value: 1 }, "secret",
          { now, deliveryId: "release-cleanup" },
        ).headers["slopmissle-webhook-signature"],
        "slopmissle-webhook-delivery": "release-cleanup",
      },
      body: signWebhookRequest(
        { ...inbound, direction: "sends" }, "Changed", { value: 1 }, "secret",
        { now, deliveryId: "release-cleanup" },
      ).body,
    })).rejects.toBe(primary);
  });

  it.each([
    ["missing", {}, "malformed_signature"],
    ["version", { "slopmissle-webhook-signature": "v=2,t=1000,s=x", "slopmissle-webhook-event": "Changed", "slopmissle-webhook-delivery": "one" }, "unsupported_signature_version"],
    ["timestamp", { "slopmissle-webhook-signature": "v=1,t=nope,s=x", "slopmissle-webhook-event": "Changed", "slopmissle-webhook-delivery": "one" }, "malformed_signature"],
    ["event", { "slopmissle-webhook-signature": "v=1,t=1000,s=x", "slopmissle-webhook-event": "Other", "slopmissle-webhook-delivery": "one" }, "unexpected_event"],
  ] as const)("classifies %s signature failures", async (_name, headers, code) => {
    const store = createKeyValueRuntime(storeDefinition, createMemoryKeyValueAdapter());
    await expect(verifyWebhookRequest(inbound, { body: "{}", headers }, ["secret"], store, 1_000_000)).rejects.toMatchObject({ code });
  });

  it("uses the fetch transport contract and records exception/nonretry/dead-letter attempts", async () => {
    let fetched: { endpoint: string; init: RequestInit | undefined } | undefined;
    const transport = createFetchRuntimeWebhookTransport(async (endpoint, init) => {
      fetched = { endpoint: String(endpoint), init };
      return new Response(null, { status: 202 });
    });
    await expect(transport.send({ endpoint: "https://hooks.test", body: "{}", headers: { x: "y" }, timeoutMs: 100 }))
      .resolves.toEqual({ status: 202 });
    expect(fetched).toMatchObject({ endpoint: "https://hooks.test", init: { method: "POST", redirect: "error" } });

    const deadLetter = vi.fn();
    const sleeps: number[] = [];
    let calls = 0;
    const dispatcher = createRuntimeWebhookDispatcher({
      definitions: [{ ...outbound, endpointConfigurationKey: "ENDPOINT", retries: 3, backoff: "fixed", timeoutSeconds: 1, deadLetter: true }],
      transport: { send: async () => { calls++; if (calls === 1) throw "offline"; return { status: 400 }; } },
      resolveSecrets: () => ["secret"], resolveEndpoints: () => ["https://hooks.test"],
      deadLetter, sleep: async (milliseconds) => { sleeps.push(milliseconds); }, now: () => 1_000_000,
    });
    const result = await dispatcher.dispatch("Out", "Changed", {});
    expect(result).toMatchObject({ delivered: false, deadLettered: true, attempts: [{ retryable: true, error: "offline" }, { status: 400, retryable: false }] });
    expect(sleeps).toEqual([1_000]);
    expect(deadLetter).toHaveBeenCalledOnce();
    await expect(createRuntimeWebhookDispatcher({ definitions: [], transport, resolveSecrets: () => [], resolveEndpoints: () => [] }).dispatch("Missing", "Changed", {}))
      .rejects.toThrow("Unknown or incomplete");
    const invalid = createRuntimeWebhookDispatcher({
      definitions: [{ ...outbound, endpointConfigurationKey: "ENDPOINT", retries: -1, backoff: "fixed", timeoutSeconds: 1 }],
      transport, resolveSecrets: () => ["secret"], resolveEndpoints: () => ["https://hooks.test"],
    });
    await expect(invalid.dispatch("Out", "Changed", {})).rejects.toThrow("invalid retry or timeout bounds");
    await expect(transport.send({ endpoint: "https://hooks.test", body: "{}", headers: {}, timeoutMs: 0 })).rejects.toThrow("positive safe integer");
  });

  it("rejects unknown receiver names before resolving secrets or stores", async () => {
    const resolveSecrets = vi.fn();
    const receiver = createRuntimeWebhookReceiver({ definitions: [], resolveSecrets, resolveReplayStore: vi.fn(), emit: vi.fn() });
    await expect(receiver.receive("Missing", { body: "{}", headers: {} })).rejects.toThrow("Unknown inbound webhook");
    expect(resolveSecrets).not.toHaveBeenCalled();
  });
});

describe("audit and asset defensive normalization", () => {
  it("captures cycles and accessors without invoking them or leaking redacted inputs", async () => {
    const sink = createMemoryRuntimeAuditSink();
    const audit = createRuntimeAudit({ definitions: [{
      id: "audit.write", name: "WriteAudit", actor: "principal", subjectInput: "id", retentionSeconds: 60,
      redactInputs: ["secret"], captureInput: true, captureResult: true, unavailable: "deny", mutations: ["Write"],
    } satisfies AuditDefinition], sink, clock: () => 0, id: () => "audit-1" });
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    let getterCalls = 0;
    Object.defineProperty(cyclic, "getter", { enumerable: true, get() { getterCalls++; return "secret"; } });
    const input: Record<string, unknown> = { secret: cyclic, safe: cyclic };
    Object.defineProperty(input, "topGetter", { enumerable: true, get() { getterCalls++; return "top-secret"; } });
    await audit.execute({ policy: "WriteAudit", action: "Write", actorId: "u", subjectType: "Record", subjectId: "r", input }, () => undefined, () => cyclic);
    expect(getterCalls).toBe(0);
    expect(sink.records()[0]).toMatchObject({ input: { secret: "[REDACTED]", safe: { self: "[Circular]", getter: "[Accessor]" }, topGetter: "[Accessor]" }, result: { self: "[Circular]" } });
    expect(Object.isFrozen(sink.records()[0])).toBe(true);

    let constructorReads = 0;
    const prototype = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(prototype, "constructor", { get() { constructorReads++; throw new Error("getter invoked"); } });
    const unusual = Object.create(prototype) as Record<string, unknown>;
    await audit.execute({ policy: "WriteAudit", action: "Write", actorId: "u", subjectType: "Record", subjectId: "r2", input: { unusual } }, () => undefined, () => undefined);
    expect(constructorReads).toBe(0);
    expect(sink.records()[1]).toMatchObject({ input: { unusual: "[Unsupported object]" } });
  });

  it("preserves authorization/operation failure precedence and applies sink outage policy", async () => {
    const definition: AuditDefinition = {
      id: "audit.write", name: "WriteAudit", actor: "principal", subjectInput: "id", retentionSeconds: 60,
      redactInputs: [], captureInput: false, captureResult: false, unavailable: "deny", mutations: ["Write"],
    };
    const sinkFailure = new Error("sink offline");
    const audit = createRuntimeAudit({ definitions: [definition], sink: { atomicity: "transactional", append: async () => { throw sinkFailure; } }, clock: () => 0, id: () => "audit-1" });
    const denied = Object.assign(new Error("denied"), { code: "DENIED" });
    await expect(audit.execute({ policy: "WriteAudit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => { throw denied; }, vi.fn()))
      .rejects.toMatchObject({ name: "RuntimeAuditSinkError", reason: sinkFailure, operationFailure: denied });
    const operation = new Error("mutation failed");
    await expect(audit.execute({ policy: "WriteAudit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => undefined, () => { throw operation; }))
      .rejects.toBeInstanceOf(RuntimeAuditSinkError);

    const failOpen = createRuntimeAudit({ definitions: [{ ...definition, unavailable: "allow" }], sink: { atomicity: "transactional", append: () => { throw sinkFailure; } } });
    await expect(failOpen.execute({ policy: "WriteAudit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => undefined, () => "ok"))
      .resolves.toBe("ok");
    expect(() => createRuntimeAudit({ definitions: [], sink: { atomicity: "eventual" as never, append: vi.fn() } })).toThrow("transactionally enlisted");
    expect(() => createRuntimeAudit({ definitions: [{ ...definition, retentionSeconds: 0 }], sink: createMemoryRuntimeAuditSink() })).toThrow("invalid retention");
  });

  it("validates asset manifest lifetimes and proxy inputs before adapter calls", async () => {
    const definition = { id: "asset.avatar", kind: "asset", name: "Avatar", access: "public", ownership: "none", maximumBytes: 4, mediaTypes: ["image/png"], scan: "none", retentionSeconds: 60 } as const;
    const store = { id: "blob.local", kind: "blobStore", name: "Local", capabilities: ["proxyUpload", "proxyDownload"] } as never;
    const writeProxyUpload = vi.fn();
    const adapter = {
      capabilities: new Set(["proxyUpload", "proxyDownload"]), beginUpload: vi.fn(), writeProxyUpload,
      completeUpload: vi.fn(), abortUpload: vi.fn(), getMetadata: vi.fn(), createDownloadGrant: vi.fn(), readProxyDownload: vi.fn(), recordScan: vi.fn(), delete: vi.fn(),
    };
    expect(() => createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "blob.local", assetId: definition.id }] } as never, adapter as never, { defaultGrantLifetimeSeconds: 0 }))
      .toThrow(AssetRuntimeError);
    const runtime = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "blob.local", assetId: definition.id }] } as never, adapter as never);
    await expect(runtime.writeProxyUpload("", new Uint8Array(), { contentType: "" })).rejects.toMatchObject({ code: "invalid_asset_input" });
    await expect(runtime.writeProxyUpload("token", new Uint8Array(), { contentType: "IMAGE/PNG", checksum: "bad" })).rejects.toMatchObject({ code: "invalid_asset_input" });
    expect(writeProxyUpload).not.toHaveBeenCalled();
    expect(() => createAssetRuntime({ definitions: [definition], stores: [store], bindings: [
      { storeId: "blob.local", assetId: definition.id }, { storeId: "blob.local", assetId: definition.id },
    ] } as never, adapter as never)).toThrow("Duplicate asset storage binding");
  });

  it("enforces owner/system policy, exact expiry, lifecycle state, and every adapter operation", async () => {
    let clock = 100;
    const definition = { id: "asset.avatar", kind: "asset", name: "Avatar", access: "owner", ownership: "uploader", maximumBytes: 4, mediaTypes: ["image/png"], scan: "required", retentionSeconds: 60 } as const;
    const store = { id: "blob.local", kind: "blobStore", name: "Local", capabilities: [] } as never;
    const metadata = {
      id: "file-1", assetId: definition.id, assetName: definition.name, blobStoreId: "blob.local", storageKey: "file-1",
      filename: "face.png", contentType: "image/png", declaredSize: 4, integrity: "verified", state: "ready",
      scanRequired: true, ownerId: "owner", createdAt: 0,
    } as const;
    const adapter = {
      capabilities: new Set(),
      beginUpload: vi.fn(async () => ({ metadata, grant: { kind: "upload", transfer: "proxy", assetId: "file-1", token: "t", expiresAt: 200, headers: {} } })),
      writeProxyUpload: vi.fn(async () => metadata), completeUpload: vi.fn(async () => metadata), abortUpload: vi.fn(async () => undefined),
      getMetadata: vi.fn(async () => metadata), createDownloadGrant: vi.fn(async () => ({ kind: "download", transfer: "proxy", assetId: "file-1", token: "t", expiresAt: 200 })),
      readProxyDownload: vi.fn(async () => ({ metadata, bytes: new Uint8Array([1]) })), recordScan: vi.fn(async () => metadata), delete: vi.fn(async () => metadata),
    };
    const runtime = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "blob.local", assetId: definition.id }] } as never, adapter as never, { now: () => clock });
    await expect(runtime.beginUpload("Avatar", assetAnonymousPrincipal(), { filename: "face.png", contentType: "image/png", size: 4 })).rejects.toMatchObject({ status: 401 });
    await expect(runtime.beginUpload("Avatar", { id: "owner", roles: [] }, { filename: "face.png", contentType: "IMAGE/PNG", size: 4 })).resolves.toHaveProperty("metadata");
    expect(adapter.beginUpload).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "owner", upload: expect.objectContaining({ contentType: "image/png" }), now: 100 }));
    await expect(runtime.completeUpload("file-1", { id: "owner", roles: [] })).resolves.toBe(metadata);
    await expect(runtime.abortUpload("file-1", { id: "owner", roles: [] })).resolves.toBeUndefined();
    await expect(runtime.metadata("file-1", { id: "owner", roles: [] })).resolves.toBe(metadata);
    await expect(runtime.beginDownload("file-1", { id: "owner", roles: [] }, 1)).resolves.toHaveProperty("kind", "download");
    await expect(runtime.readProxyDownload("t")).resolves.toHaveProperty("bytes");
    await expect(runtime.recordScan("file-1", true, { id: "system", roles: ["system"] })).resolves.toBe(metadata);
    await expect(runtime.delete("file-1", { id: "owner", roles: [] })).resolves.toBe(metadata);

    adapter.getMetadata.mockResolvedValueOnce({ ...metadata, expiresAt: 100 } as never);
    await expect(runtime.metadata("file-1", { id: "owner", roles: [] })).rejects.toMatchObject({ code: "asset_not_found" });
    expect(adapter.delete).toHaveBeenCalledWith("file-1", 100);
    clock = 101;
    adapter.getMetadata.mockResolvedValueOnce({ ...metadata, state: "quarantined" } as never);
    await expect(runtime.beginDownload("file-1", { id: "owner", roles: [] })).rejects.toMatchObject({ code: "asset_not_ready" });
    await expect(runtime.beginDownload("file-1", { id: "owner", roles: [] }, 0)).rejects.toMatchObject({ code: "invalid_asset_input" });
  });
});
