import { describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  createMemoryFeatureFlagProvider,
  createKeyValueRuntime,
  createKeyValueRuntimeIdempotencyCoordinator,
  createQueryResultCacheRuntime,
  createAssetRuntime,
  createMemoryRuntimeAuditSink,
  createRuntimeAudit,
  createFetchRuntimeWebhookTransport,
  createRuntimeWebhookDispatcher,
  signWebhookRequest,
  verifyWebhookRequest,
  createRuntimeFeatureFlagSnapshot,
  redactRuntimeConfiguration,
  resolveEnvironmentConfiguration,
  RuntimeConfigurationError,
  RuntimeFeatureFlagError,
  type RuntimeConfigurationDescriptor,
  type RuntimeFeatureFlagDefinition,
  type KeyValueStoreDefinition,
  type QueryCacheManifest,
  type AuditDefinition,
  type WebhookDefinition,
} from "@slopmissle/runtime";
import { createMemoryQueryCacheAdapter } from "@slopmissle/cache-memory";
import { createRedisQueryCacheAdapter, type RedisQueryCacheClient } from "@slopmissle/cache-redis";
import { createRedisFeatureFlagProvider, type RedisFeatureFlagClient } from "@slopmissle/feature-flags-redis";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";
import { createRedisKeyValueAdapter, type RedisKeyValueClient } from "@slopmissle/key-value-redis";

const descriptor = (
  environmentKey: string,
  valueKind: RuntimeConfigurationDescriptor["valueKind"],
  overrides: Partial<RuntimeConfigurationDescriptor> = {},
): RuntimeConfigurationDescriptor => ({
  id: `configuration.${environmentKey}`, name: environmentKey, environmentKey,
  valueKind, secret: false, required: true, ...overrides,
});

describe("runtime primitive numeric boundary closure", () => {
  it("parses every configuration kind, default, optional, and redaction path", () => {
    const descriptors = [
      descriptor("TEXT", "string"), descriptor("URL", "url"), descriptor("BOOL", "boolean"),
      descriptor("INT", "integer"), descriptor("DURATION", "duration"),
      descriptor("DEFAULT", "string", { required: false, defaultValue: "fallback" }),
      descriptor("OPTIONAL", "string", { required: false }),
      descriptor("SECRET", "string", { secret: true }),
    ];
    const resolved = resolveEnvironmentConfiguration(descriptors, {
      TEXT: "text", URL: "https://example.test/x", BOOL: "false", INT: "-2", DURATION: "15m", SECRET: "secret",
    });
    expect(resolved).toEqual({ TEXT: "text", URL: "https://example.test/x", BOOL: false, INT: -2, DURATION: 900_000, DEFAULT: "fallback", SECRET: "secret" });
    expect(redactRuntimeConfiguration(descriptors, resolved)).toEqual({ ...resolved, SECRET: "[REDACTED]" });
    expect(redactRuntimeConfiguration(descriptors, { SECRET: undefined })).toEqual({ SECRET: undefined });
  });

  it.each([
    [descriptor("TEXT", "string"), ""],
    [descriptor("URL", "url"), "relative"],
    [descriptor("BOOL", "boolean"), "yes"],
    [descriptor("INT", "integer"), "1.5"],
    [descriptor("INT", "integer"), "9007199254740992"],
    [descriptor("DURATION", "duration"), "never"],
  ] as const)("rejects invalid configuration %#", (definition, raw) => {
    expect(() => resolveEnvironmentConfiguration([definition], { [definition.environmentKey]: raw })).toThrow(RuntimeConfigurationError);
  });

  it.each([
    [descriptor("B", "boolean", { required: false, defaultValue: "true" as never })],
    [descriptor("I", "integer", { required: false, defaultValue: 1.5 })],
    [descriptor("D", "duration", { required: false, defaultValue: 0 })],
    [descriptor("S", "string", { required: false, defaultValue: "" })],
    [descriptor("U", "url", { required: false, defaultValue: "relative" })],
  ] as const)("rejects invalid configuration default %#", (definition) => {
    expect(() => resolveEnvironmentConfiguration([definition], {})).toThrow(RuntimeConfigurationError);
  });

  it("exercises mutable feature values, targeting, rollout, fallbacks, and lookup failures", async () => {
    const provider = createMemoryFeatureFlagProvider({ "prod:Enabled": true });
    await provider.set("Label", "prod", "override");
    expect(await provider.get("Label", "prod")).toBe("override");
    await provider.delete("Label", "prod");
    expect(await provider.get("Label", "prod")).toBeUndefined();
    const definitions: RuntimeFeatureFlagDefinition[] = [
      { id: "flag.enabled", name: "Enabled", valueKind: "boolean", defaultValue: false, environments: {}, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
      { id: "flag.count", name: "Count", valueKind: "integer", defaultValue: 1, environments: { prod: 2 }, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
      { id: "flag.label", name: "Label", valueKind: "string", defaultValue: "default", environments: {}, rolloutPercentage: 100, targeting: "global", whenUnavailable: "useDefault" },
      { id: "flag.rollout", name: "Rollout", valueKind: "boolean", defaultValue: true, environments: {}, rolloutPercentage: 0, targeting: "principal", whenUnavailable: "useDefault" },
    ];
    const snapshot = await createRuntimeFeatureFlagSnapshot(definitions, provider, { environment: "prod", principalId: "p" });
    expect(snapshot.values).toEqual({ Enabled: true, Count: 2, Label: "default", Rollout: false });
    expect(snapshot.get<boolean>("Enabled")).toBe(true);
    expect(() => snapshot.get("missing")).toThrow("Unknown feature flag");
    await expect(createRuntimeFeatureFlagSnapshot([{ ...definitions[3]!, targeting: "tenant" }], provider, { environment: "prod" }))
      .rejects.toThrow("tenant targeting context");
    await expect(createRuntimeFeatureFlagSnapshot([{ ...definitions[1]!, defaultValue: 1.2, environments: {} }], provider, { environment: "prod" }))
      .rejects.toThrow("invalid integer value");
    await expect(createRuntimeFeatureFlagSnapshot([{ ...definitions[0]!, name: "", id: "" }], provider, { environment: "prod" }))
      .rejects.toBeInstanceOf(RuntimeFeatureFlagError);
  });

  it("covers memory cache and key-value expiry/CAS/counter alternatives", async () => {
    let now = 10;
    const cache = createMemoryQueryCacheAdapter();
    expect(await cache.read("c", "k", now)).toEqual({ generation: 0 });
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 1, entry: { value: "1", freshUntil: 15, expiresAt: 20 }, now })).toBe(false);
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 0, entry: { value: "1", freshUntil: 15, expiresAt: 10 }, now })).toBe(false);
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 0, entry: { value: "1", freshUntil: 15, expiresAt: 20 }, now })).toBe(true);
    expect(await cache.read("c", "k", 20)).toEqual({ generation: 0 });
    await cache.invalidate("c");
    expect(await cache.read("c", "k", now)).toEqual({ generation: 1 });

    const kv = createMemoryKeyValueAdapter({ clock: () => now });
    await kv.set("n", "k", "1", { ttlMs: 5 });
    expect(await kv.ttl("n", "k")).toBe(5);
    expect(await kv.setIfAbsent("n", "k", "x")).toBe(false);
    expect(await kv.compareAndSet("n", "k", "bad", "x")).toBe(false);
    expect(await kv.increment("n", "k", 2)).toBe(3);
    now = 15;
    expect(await kv.get("n", "k")).toBeUndefined();
    expect(await kv.increment("n", "new", 2, { ttlMs: 4 })).toBe(2);
    expect(await kv.compareAndSet("n", "new", "2", "3")).toBe(true);
    await kv.delete("n", "new");
    expect(await kv.ttl("n", "new")).toBeUndefined();
    await kv.set("n", "huge", String(Number.MAX_SAFE_INTEGER));
    await expect(kv.increment("n", "huge", 1)).rejects.toThrow("safe integer");
  });

  it("covers injected Redis cache, feature, and key-value result shapes", async () => {
    const cacheEval = vi.fn()
      .mockResolvedValueOnce(["2", null])
      .mockResolvedValueOnce(["2", JSON.stringify({ value: "fresh", freshUntil: 20, expiresAt: 30 })])
      .mockResolvedValueOnce(["2", JSON.stringify({ value: "old", freshUntil: 5, expiresAt: 9 })])
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    const cacheClient = { get: vi.fn(), incr: vi.fn(async () => 3), eval: cacheEval } satisfies RedisQueryCacheClient;
    const cache = await createRedisQueryCacheAdapter({ client: cacheClient, namespace: "test" });
    expect(await cache.read("c", "k", 10)).toEqual({ generation: 2 });
    expect(await cache.read("c", "k", 10)).toMatchObject({ generation: 2, entry: { value: "fresh" } });
    expect(await cache.read("c", "k", 10)).toEqual({ generation: 2 });
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 2, entry: { value: "1", freshUntil: 15, expiresAt: 10 }, now: 10 })).toBe(false);
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 2, entry: { value: "1", freshUntil: 15, expiresAt: 20 }, now: 10 })).toBe(true);
    expect(await cache.write({ cacheId: "c", key: "k", expectedGeneration: 2, entry: { value: "1", freshUntil: 15, expiresAt: 20 }, now: 10 })).toBe(false);
    await cache.invalidate("c"); await cache.close();
    await expect(createRedisQueryCacheAdapter({})).rejects.toThrow("URL");
    await expect(createRedisQueryCacheAdapter({ client: cacheClient, namespace: "bad prefix" })).rejects.toThrow("namespace");

    const featureClient = { get: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("true").mockResolvedValueOnce("{}"), set: vi.fn(), del: vi.fn() } satisfies RedisFeatureFlagClient;
    const features = await createRedisFeatureFlagProvider({ client: featureClient, prefix: "test" });
    expect(await features.get("f", "e")).toBeUndefined();
    expect(await features.get("f", "e")).toBe(true);
    await expect(features.get("f", "e")).rejects.toThrow("Invalid feature value");
    await features.set("f", "e", 1); await features.delete("f", "e"); await features.close();
    await expect(createRedisFeatureFlagProvider({})).rejects.toThrow("URL");
    await expect(createRedisFeatureFlagProvider({ client: featureClient, prefix: "bad prefix" })).rejects.toThrow("prefix");

    const redisClient = {
      get: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("v"), set: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce("OK").mockResolvedValueOnce(null),
      del: vi.fn(), pTTL: vi.fn().mockResolvedValueOnce(5).mockResolvedValueOnce(-1), eval: vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValueOnce(4),
    } satisfies RedisKeyValueClient;
    const redis = await createRedisKeyValueAdapter({ client: redisClient, prefix: "test" });
    expect(await redis.get("n", "k")).toBeUndefined(); expect(await redis.get("n", "k")).toBe("v");
    await redis.set("n", "k", "v"); await redis.delete("n", "k");
    expect(await redis.setIfAbsent("n", "k", "v", { ttlMs: 1 })).toBe(true);
    expect(await redis.setIfAbsent("n", "k", "v")).toBe(false);
    expect(await redis.compareAndSet("n", "k", "v", "x", { ttlMs: 1 })).toBe(true);
    expect(await redis.compareAndSet("n", "k", "v", "x")).toBe(false);
    expect(await redis.increment("n", "k", 2)).toBe(4);
    expect(await redis.ttl("n", "k")).toBe(5); expect(await redis.ttl("n", "k")).toBeUndefined();
    await redis.close();
    await expect(createRedisKeyValueAdapter({})).rejects.toThrow("URL");
    await expect(createRedisKeyValueAdapter({ client: redisClient, prefix: "bad prefix" })).rejects.toThrow("prefix");
  });

  it("cleans failed idempotency claims and rejects every malformed stored state", async () => {
    const definition = {
      id: "store", kind: "keyValueStore", name: "Store", namespaces: ["idempotency"], durability: "recoverable",
      operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
    } as KeyValueStoreDefinition;
    const adapter = createMemoryKeyValueAdapter();
    const runtime = createKeyValueRuntime(definition, adapter);
    const coordinator = createKeyValueRuntimeIdempotencyCoordinator(runtime, { sleep: async () => undefined });
    const failure = new Error("work failed");
    await expect(coordinator.execute({ kind: "action", name: "A" }, "failed", async () => { throw failure; })).rejects.toBe(failure);
    await expect(coordinator.execute({ kind: "action", name: "A" }, "failed", async () => "retried")).resolves.toBe("retried");
    for (const [key, value] of [["bad-json", "{"], ["scalar", "1"], ["state", JSON.stringify({ state: "other" })]] as const) {
      await adapter.set("idempotency", `action:A:${key}`, value);
      await expect(coordinator.execute({ kind: "action", name: "A" }, key, async () => "no" )).rejects.toThrow("Stored idempotency record");
    }
    const undefinedResult = createKeyValueRuntimeIdempotencyCoordinator(runtime);
    await expect(undefinedResult.execute({ kind: "action", name: "A" }, "undefined", async () => undefined)).resolves.toBeUndefined();
  });

  it("fails query caches open across corrupt entries, invalid keys, and invalidation outages", async () => {
    const manifest: QueryCacheManifest = { caches: [{
      id: "cache", kind: "queryCache", name: "Cache", queryId: "query.q", queryName: "Q",
      ttlSeconds: 10, staleWhileRevalidateSeconds: 0, keyFields: ["id"], stampede: "singleFlight", invalidationEvents: ["Changed"],
    }] };
    const errors: unknown[] = [];
    const adapter = {
      read: vi.fn(async () => ({ generation: 0, entry: { value: "{", freshUntil: 20, expiresAt: 30 } })),
      write: vi.fn(async () => true), invalidate: vi.fn(async () => { throw new Error("offline"); }),
    };
    const cache = createQueryResultCacheRuntime(manifest, adapter, { now: () => 10, onError: (error) => errors.push(error) });
    await expect(cache.read("Missing", {}, async () => "uncached")).resolves.toBe("uncached");
    await expect(cache.read("Q", { id: "x" }, async () => "filled")).resolves.toBe("filled");
    expect(errors).toHaveLength(1);
    await expect(cache.read("Q", { id: Symbol("bad") }, async () => "no")).rejects.toThrow("JSON-shaped");
    await cache.invalidateQuery("Missing");
    await cache.invalidateQuery("Q");
    await cache.invalidateEvent("Changed");
    await cache.invalidateAll();
    expect(errors).toHaveLength(4);
  });

  it("covers asset manifest ambiguity, capability, custom authorization, and validation alternatives", async () => {
    const definition = { id: "asset.a", kind: "asset", name: "A", access: "authenticated", ownership: "none", maximumBytes: 2, mediaTypes: ["image/png"], scan: "none", retentionSeconds: 60 } as const;
    const store = { id: "store", kind: "blobStore", name: "Store", capabilities: ["directUpload"] };
    const getMetadata = vi.fn(async (): Promise<unknown> => undefined);
    const adapter = {
      capabilities: new Set<string>(), beginUpload: vi.fn(), completeUpload: vi.fn(), abortUpload: vi.fn(),
      getMetadata, createDownloadGrant: vi.fn(), recordScan: vi.fn(), delete: vi.fn(),
    };
    expect(() => createAssetRuntime({ definitions: [definition, definition], stores: [store], bindings: [] } as never, adapter as never)).toThrow("Duplicate asset reference");
    expect(() => createAssetRuntime({ definitions: [definition], stores: [store, store], bindings: [] } as never, adapter as never)).toThrow("Duplicate blob store");
    expect(() => createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: "missing", assetId: definition.id }] } as never, adapter as never)).toThrow("Invalid asset storage binding");
    const runtime = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [{ storeId: store.id, assetId: definition.id }] } as never, adapter as never, { authorize: async () => true });
    for (const input of [
      { filename: "a", contentType: "image/png", size: 3 },
      { filename: "a", contentType: "text/plain", size: 1 },
      { filename: " ", contentType: "image/png", size: 1 },
      { filename: "a", contentType: "image/png", size: 1, checksum: "bad" },
      { filename: "a", contentType: "image/png", size: 1, expiresInSeconds: 0 },
    ]) await expect(runtime.beginUpload("A", { id: "u", roles: [] }, input)).rejects.toMatchObject({ code: "invalid_asset_input" });
    await expect(runtime.beginUpload("missing", { id: "u", roles: [] }, { filename: "a", contentType: "image/png", size: 1 })).rejects.toMatchObject({ code: "asset_not_found" });
    await expect(runtime.beginUpload("A", { id: "u", roles: [] }, { filename: "a", contentType: "image/png", size: 1 })).rejects.toMatchObject({ code: "unsupported_asset_capability" });
    adapter.capabilities.add("directUpload");
    getMetadata.mockResolvedValueOnce({ id: "file", assetId: definition.id, assetName: "A", blobStoreId: store.id, storageKey: "k", filename: "a", contentType: "image/png", declaredSize: 1, integrity: "pending", state: "uploading", scanRequired: false, ownerId: null, createdAt: 0 });
    await expect(runtime.completeUpload("file", { id: "u", roles: [] }, "bad")).rejects.toMatchObject({ code: "invalid_asset_input" });
    const unbound = createAssetRuntime({ definitions: [definition], stores: [store], bindings: [] } as never, adapter as never, { authorize: async () => true });
    await expect(unbound.beginUpload("A", { id: "u", roles: [] }, { filename: "a", contentType: "image/png", size: 1 })).rejects.toMatchObject({ code: "asset_not_found" });
    await expect(runtime.readProxyDownload("")).rejects.toMatchObject({ code: "unsupported_asset_capability" });
    await expect(runtime.recordScan("missing", "yes" as never, { id: "system", roles: ["system"] })).rejects.toMatchObject({ code: "invalid_asset_input" });
  });

  it("fails asset principals and cache keys closed without invoking accessors", async () => {
    let reads = 0;
    const roles: string[] = [];
    Object.defineProperty(roles, "0", { enumerable: true, configurable: true, get() { reads++; return "system"; } });
    Object.defineProperty(roles, "length", { value: 1 });
    const definition = { id: "asset.a", kind: "asset", name: "A", access: "public", ownership: "none", maximumBytes: 1, mediaTypes: ["image/png"], scan: "required", retentionSeconds: 60 } as const;
    const metadata = { id: "f", assetId: definition.id, assetName: "A", blobStoreId: "s", storageKey: "k", filename: "a", contentType: "image/png", declaredSize: 1, integrity: "verified", state: "quarantined", scanRequired: true, ownerId: null, createdAt: 0 };
    const recordScan = vi.fn(async () => metadata);
    const runtime = createAssetRuntime({ definitions: [definition], stores: [{ id: "s", kind: "blobStore", name: "S", capabilities: [] }], bindings: [{ storeId: "s", assetId: definition.id }] } as never, {
      capabilities: new Set(), getMetadata: async () => metadata, recordScan,
    } as never);
    await expect(runtime.recordScan("f", true, { id: null, roles } as never)).rejects.toMatchObject({ code: "asset_access_denied" });
    expect(reads).toBe(0);
    expect(recordScan).not.toHaveBeenCalled();

    const throwingPrincipal = new Proxy({ id: null, roles: [] }, {
      getOwnPropertyDescriptor() { throw new Error("principal trap"); },
    });
    const sparseRoles = new Array<string>(1);
    const hiddenRoles: string[] = [];
    Object.defineProperty(hiddenRoles, "0", { value: "system", enumerable: false });
    Object.defineProperty(hiddenRoles, "length", { value: 1 });
    const extraRoles = ["system"]; Object.defineProperty(extraRoles, "extra", { value: "system", enumerable: true });
    const symbolRoles = ["system"]; Object.defineProperty(symbolRoles, Symbol("hidden"), { value: "system" });
    class DerivedRoles extends Array<string> {}
    for (const principal of [
      null, [], Object.create(null), {}, { id: "", roles: [] }, { id: null },
      { id: null, roles: sparseRoles }, { id: null, roles: hiddenRoles }, { id: null, roles: extraRoles },
      { id: null, roles: symbolRoles }, { id: null, roles: new DerivedRoles("system") }, throwingPrincipal,
    ]) {
      await expect(runtime.recordScan("f", true, principal as never)).rejects.toMatchObject({ code: "asset_access_denied" });
    }

    const manifest: QueryCacheManifest = { caches: [{ id: "c", kind: "queryCache", name: "C", queryId: "q", queryName: "Q", ttlSeconds: 1, staleWhileRevalidateSeconds: 0, keyFields: ["id"], stampede: "none", invalidationEvents: [] }] };
    const adapter = { read: vi.fn(), write: vi.fn(), invalidate: vi.fn() };
    const cache = createQueryResultCacheRuntime(manifest, adapter as never);
    const hostile: Record<string, unknown> = {};
    Object.defineProperty(hostile, "id", { enumerable: true, get() { reads++; return "forged"; } });
    await expect(cache.read("Q", hostile, async () => "loaded")).rejects.toThrow("data properties");
    const hostileArray: unknown[] = [];
    Object.defineProperty(hostileArray, "0", { enumerable: true, get() { reads++; return "forged"; } });
    Object.defineProperty(hostileArray, "length", { value: 1 });
    await expect(cache.read("Q", { id: hostileArray }, async () => "loaded")).rejects.toThrow("data arrays");

    const cyclicArray: unknown[] = []; cyclicArray.push(cyclicArray);
    const symbolArray: unknown[] = [1]; Object.defineProperty(symbolArray, Symbol("hidden"), { value: 1 });
    const extraArray: unknown[] = [1]; Object.defineProperty(extraArray, "extra", { value: 1, enumerable: true });
    const aliasedIndexArray: unknown[] = [1]; Object.defineProperty(aliasedIndexArray, "00", { value: "different", enumerable: true });
    const sparseArray = new Array(1);
    const hiddenArray: unknown[] = [1]; Object.defineProperty(hiddenArray, "0", { value: 1, enumerable: false });
    class DerivedArray extends Array<unknown> {}
    const cyclicObject: Record<string, unknown> = {}; cyclicObject.self = cyclicObject;
    const symbolObject: Record<string, unknown> = {}; Object.defineProperty(symbolObject, Symbol("hidden"), { value: 1 });
    const hiddenObject: Record<string, unknown> = {}; Object.defineProperty(hiddenObject, "hidden", { value: 1, enumerable: false });
    const trappedArray = new Proxy([1], { getPrototypeOf() { throw new Error("array trap"); } });
    const trappedObject = new Proxy({}, { ownKeys() { throw new Error("object trap"); } });
    for (const value of [cyclicArray, symbolArray, extraArray, aliasedIndexArray, sparseArray, hiddenArray, new DerivedArray(1),
      cyclicObject, symbolObject, hiddenObject, trappedArray, trappedObject]) {
      await expect(cache.read("Q", { id: value }, async () => "loaded")).rejects.toThrow("Cache keys");
    }
    const trappedInput = new Proxy({}, { getPrototypeOf() { throw new Error("input trap"); } });
    await expect(cache.read("Q", trappedInput, async () => "loaded")).rejects.toThrow("inspectable plain objects");
    const trappedDescriptor = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error("descriptor trap"); } });
    await expect(cache.read("Q", trappedDescriptor, async () => "loaded")).rejects.toThrow("inspectable data properties");
    expect(reads).toBe(0);
    expect(adapter.read).not.toHaveBeenCalled();

    const safeAdapter = { read: vi.fn(async () => ({ generation: 0 })), write: vi.fn(async () => true), invalidate: vi.fn() };
    const safeCache = createQueryResultCacheRuntime(manifest, safeAdapter);
    const nullPrototypeInput = Object.assign(Object.create(null) as Record<string, unknown>, { id: [1, { ok: true }, null] });
    await expect(safeCache.read("Q", nullPrototypeInput, async () => "loaded", [])).resolves.toBe("loaded");
    expect(safeAdapter.read).toHaveBeenCalledOnce();
  });

  it("captures every audit value class and validates invocation and policy identities", async () => {
    const definition: AuditDefinition = { id: "audit", name: "Audit", actor: "principal", subjectInput: "id", retentionSeconds: 1, redactInputs: [], captureInput: true, captureResult: true, unavailable: "deny", mutations: ["Write"] };
    const sink = createMemoryRuntimeAuditSink();
    const audit = createRuntimeAudit({ definitions: [definition], sink, clock: () => 0, id: () => "id" });
    const circular: unknown[] = []; circular.push(circular);
    await audit.execute({ policy: "Audit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {
      finite: 1, infinite: Infinity, bigint: 1n, date: new Date(0), circular, callable: () => undefined, custom: new (class Named {})(),
    } }, () => undefined, () => undefined);
    expect(sink.records()[0]?.input).toMatchObject({ finite: 1, infinite: "Infinity", bigint: "1", date: "1970-01-01T00:00:00.000Z", circular: ["[Circular]"] });
    await expect(audit.execute({ policy: "Missing", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => undefined, () => undefined)).rejects.toThrow("Unknown audit policy");
    await expect(audit.execute({ policy: "Audit", action: "Other", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => undefined, () => undefined)).rejects.toThrow("does not record");
    await expect(audit.execute({ policy: "Audit", action: "Write", actorId: "", subjectType: "R", subjectId: "", input: {} }, () => undefined, () => undefined)).rejects.toThrow("actor and subject");
    expect(() => createRuntimeAudit({ definitions: [definition, definition], sink })).toThrow("Duplicate or empty");

    const unnamed = Object.assign(new Error("denied"), { name: "", code: "" });
    await expect(audit.execute({ policy: "Audit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => { throw unnamed; }, () => undefined)).rejects.toBe(unnamed);
    await expect(audit.execute({ policy: "Audit", action: "Write", actorId: "u", subjectType: "R", subjectId: "r", input: {} }, () => { throw "denied"; }, () => undefined)).rejects.toBe("denied");
  });

  it("rejects webhook signing and outbound configuration alternatives before I/O", async () => {
    const outbound: WebhookDefinition = {
      id: "webhook.out", name: "Out", direction: "sends", events: ["Changed"], signing: "hmacSha256",
      secretConfigurationKeys: ["SECRET"], endpointConfigurationKey: "ENDPOINT", retries: 0, backoff: "fixed", timeoutSeconds: 1,
    };
    const inbound: WebhookDefinition = { id: outbound.id, name: outbound.name, direction: "receives", events: outbound.events, signing: "hmacSha256", secretConfigurationKeys: outbound.secretConfigurationKeys, replayWindowSeconds: 60, replayNamespace: "replay" };
    expect(() => signWebhookRequest(inbound, "Changed", {}, "secret")).toThrow("not outbound");
    expect(() => signWebhookRequest(outbound, "Other", {}, "secret")).toThrow("Unexpected event");
    expect(() => signWebhookRequest(outbound, "Changed", {}, "")).toThrow("No signing secret");
    expect(() => signWebhookRequest(outbound, "Changed", {}, "secret", { now: -1 })).toThrow("nonnegative finite");
    expect(() => signWebhookRequest(outbound, "Changed", {}, "secret", { now: 0, deliveryId: "" })).toThrow("must not be empty");
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => signWebhookRequest(outbound, "Changed", cyclic, "secret", { now: 0, deliveryId: "d" })).toThrow("not JSON-serializable");

    const dispatch = (secrets: string[], endpoints: string[], transport = { send: vi.fn(async () => ({ status: 200 })) }) =>
      createRuntimeWebhookDispatcher({ definitions: [outbound], transport, resolveSecrets: () => secrets, resolveEndpoints: () => endpoints, now: () => 0 });
    await expect(dispatch([], ["https://hooks.test"]).dispatch("Out", "Changed", {})).rejects.toThrow("No signing secret");
    await expect(dispatch(["secret"], []).dispatch("Out", "Changed", {})).rejects.toThrow("No endpoint");
    await expect(dispatch(["secret"], ["not a url"]).dispatch("Out", "Changed", {})).rejects.toThrow("Invalid endpoint");
    await expect(dispatch(["secret"], ["ftp://hooks.test"]).dispatch("Out", "Changed", {})).rejects.toThrow("Invalid endpoint");
    await expect(dispatch(["secret"], ["https://u:p@hooks.test"]).dispatch("Out", "Changed", {})).rejects.toThrow("Invalid endpoint");
    const result = await dispatch(["secret"], ["https://hooks.test"], { send: vi.fn(async () => { throw "offline"; }) }).dispatch("Out", "Changed", {});
    expect(result.attempts[0]).toMatchObject({ error: "offline" });
    const platformFetch = globalThis.fetch;
    try {
      globalThis.fetch = undefined as never;
      expect(() => createFetchRuntimeWebhookTransport()).toThrow("fetch implementation");
    } finally {
      globalThis.fetch = platformFetch;
    }

    const signed = signWebhookRequest(outbound, "Changed", {}, "secret", { now: 0, deliveryId: "d" });
    const replayAdapter = createMemoryKeyValueAdapter();
    const replay = createKeyValueRuntime({ id: "s", kind: "keyValueStore", name: "S", namespaces: ["replay"], durability: "recoverable", operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"] } as never, replayAdapter);
    await expect(verifyWebhookRequest(outbound, signed, ["secret"], replay, 0)).rejects.toThrow("not inbound");
    await expect(verifyWebhookRequest({ ...inbound, replayWindowSeconds: 0 }, signed, ["secret"], replay, 0)).rejects.toThrow("valid replay policy");
    await expect(verifyWebhookRequest(inbound, signed, ["secret"], replay, -1)).rejects.toThrow("nonnegative finite epoch");
    for (const signature of ["v=1,t=0,s=x,extra=y", "v=1,t=0,s=x,s=y", "broken"]) {
      await expect(verifyWebhookRequest(inbound, { ...signed, headers: { ...signed.headers, "slopmissle-webhook-signature": signature } }, ["secret"], replay, 0))
        .rejects.toMatchObject({ code: "malformed_signature" });
    }

    const signedRequest = (body: string, timestamp: number) => ({
      body,
      headers: {
        "slopmissle-webhook-event": "Changed", "slopmissle-webhook-delivery": "d",
        "slopmissle-webhook-signature": `v=1,t=${timestamp},s=${createHmac("sha256", "secret").update(`v1.${timestamp}.d.Changed.${body}`).digest("hex")}`,
      },
    });
    await expect(verifyWebhookRequest(inbound, signedRequest("{", 0), ["secret"], replay, 0)).rejects.toMatchObject({ code: "invalid_payload" });
    await expect(verifyWebhookRequest(inbound, { ...signed, headers: { ...signed.headers, "slopmissle-webhook-signature": "v=1,t=0,s=x,z=y" } }, ["secret"], replay, 0))
      .rejects.toMatchObject({ code: "malformed_signature" });
    const unsafeTimestamp = Number.MAX_SAFE_INTEGER - 30;
    await expect(verifyWebhookRequest(inbound, signedRequest(JSON.stringify({ webhook: "Out", event: "Changed", deliveryId: "d", timestamp: unsafeTimestamp, payload: {} }), unsafeTimestamp), ["secret"], replay, unsafeTimestamp * 1_000))
      .rejects.toMatchObject({ code: "malformed_signature" });
    const lostStore = {
      setIfAbsent: async () => true, compareAndSet: async () => false, delete: async () => undefined,
    };
    await expect(verifyWebhookRequest(inbound, signed, ["secret"], lostStore as never, 0)).rejects.toMatchObject({ code: "replayed_delivery" });

    const retrying = createRuntimeWebhookDispatcher({
      definitions: [{ ...outbound, retries: 1 }],
      transport: { send: vi.fn().mockResolvedValueOnce({ status: 500 }).mockResolvedValueOnce({ status: 200 }) },
      resolveSecrets: () => ["secret"], resolveEndpoints: () => ["https://hooks.test"], now: () => 0,
    });
    await expect(retrying.dispatch("Out", "Changed", {})).resolves.toMatchObject({ delivered: true, attempts: [{ status: 500 }, { status: 200 }] });
  });
});
