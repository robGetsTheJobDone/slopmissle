import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import {
  assembleRuntime,
  createKeyValueRuntime,
  createKeyValueRuntimeIdempotencyCoordinator,
  createKeyValueRuntimeRateLimiter,
  RuntimeRateLimitError,
  type KeyValueStoreDefinition,
  type RateLimitDefinition,
} from "@slopmissle/runtime";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";
import { createRedisKeyValueAdapter, type RedisKeyValueClient } from "@slopmissle/key-value-redis";

const definition: KeyValueStoreDefinition = {
  id: "key-value-store.runtime-state",
  kind: "keyValueStore",
  name: "RuntimeState",
  namespaces: ["idempotency", "rateLimits"],
  durability: "recoverable",
  operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
};

describe("key-value, idempotency, and rate-limit primitives", () => {
  it("lowers key-value requirements and selects their Redis adapter", () => {
    const project = compileProject(`app Stateful
entity Item { name: string required }
persistence Primary { stores Item consistency transactional }
query ListItems { from Item select name }
keyValueStore RuntimeState {
  namespace idempotency
  namespace rateLimits
  durability recoverable
}
keyValueAdapter LocalState {
  for RuntimeState
  protocol redis
  url "REDIS_URL"
  prefix "stateful-local"
}
rateLimit ItemListLimit {
  on ListItems
  store RuntimeState.rateLimits
  key global
  permits 10 per 1 minutes
  burst 2
  whenUnavailable deny
}
idempotencyPolicy ItemListIdempotency {
  on ListItems
  store RuntimeState.idempotency
  requirement optional
  retention 12 hours
}
deployment LocalRuntime {
  environment local
  bindKeyValue LocalState
}
target Local {
  persistence Primary
  dialect sqlite
  deployment LocalRuntime
}`);
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.keyValueAdapters).toEqual([expect.objectContaining({
      storeName: "RuntimeState",
      protocol: "redis",
      urlConfigurationKey: "REDIS_URL",
      prefix: "stateful-local",
    })]);
    expect(assembly.rateLimits).toEqual([expect.objectContaining({
      targetName: "ListItems",
      namespace: "rateLimits",
      permits: 10,
      windowSeconds: 60,
      burst: 2,
    })]);
    expect(assembly.idempotencyPolicies).toEqual([expect.objectContaining({
      targetName: "ListItems",
      namespace: "idempotency",
      requirement: "optional",
      retentionSeconds: 43_200,
    })]);
  });

  it("provides atomic values, CAS, counters, namespace checks, and TTL", async () => {
    let clock = 1_000;
    const store = createKeyValueRuntime(
      definition,
      createMemoryKeyValueAdapter({ clock: () => clock }),
    );
    expect(await store.setIfAbsent("idempotency", "request", "pending", { ttlMs: 100 })).toBe(true);
    expect(await store.setIfAbsent("idempotency", "request", "other")).toBe(false);
    expect(await store.compareAndSet("idempotency", "request", "other", "done")).toBe(false);
    expect(await store.compareAndSet("idempotency", "request", "pending", "done", { ttlMs: 200 })).toBe(true);
    expect(await store.get("idempotency", "request")).toBe("done");
    expect(await store.increment("rateLimits", "window", 1, { ttlMs: 500 })).toBe(1);
    expect(await store.increment("rateLimits", "window", 2, { ttlMs: 5_000 })).toBe(3);
    expect(await store.ttl("rateLimits", "window")).toBe(500);
    clock = 1_501;
    expect(await store.get("rateLimits", "window")).toBeUndefined();
    expect(() => store.get("missing", "key")).toThrow("Undeclared key-value namespace");
  });

  it("deduplicates work and replays successful results across coordinators", async () => {
    const store = createKeyValueRuntime(definition, createMemoryKeyValueAdapter());
    const firstCoordinator = createKeyValueRuntimeIdempotencyCoordinator(store, { pollMs: 1 });
    const secondCoordinator = createKeyValueRuntimeIdempotencyCoordinator(store, { pollMs: 1 });
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const work = async () => {
      calls += 1;
      await gate;
      return { id: "result-1" };
    };
    const first = firstCoordinator.execute({ kind: "action", name: "Create" }, "request-1", work);
    const second = secondCoordinator.execute({ kind: "action", name: "Create" }, "request-1", work);
    await new Promise((resolve) => setTimeout(resolve, 5));
    release();
    await expect(Promise.all([first, second])).resolves.toEqual([
      { id: "result-1" },
      { id: "result-1" },
    ]);
    expect(calls).toBe(1);
    await expect(secondCoordinator.execute(
      { kind: "action", name: "Create" },
      "request-1",
      async () => ({ id: "wrong" }),
    )).resolves.toEqual({ id: "result-1" });
  });

  it("enforces fixed-window limits, bursts, reset metadata, and outage policy", async () => {
    let clock = 10_000;
    const store = createKeyValueRuntime(
      definition,
      createMemoryKeyValueAdapter({ clock: () => clock }),
    );
    const limiter = createKeyValueRuntimeRateLimiter(store, () => clock);
    const limit: RateLimitDefinition = {
      id: "rate-limit.search",
      kind: "rateLimit",
      name: "SearchLimit",
      namespace: "rateLimits",
      key: "principal",
      permits: 2,
      windowSeconds: 10,
      burst: 1,
      unavailable: "deny",
    };
    await limiter.enforce(limit, "user-1");
    await limiter.enforce(limit, "user-1");
    await limiter.enforce(limit, "user-1");
    await expect(limiter.enforce(limit, "user-1")).rejects.toMatchObject({
      code: "rate_limited",
      decision: { retryAfterMs: 10_000, remaining: 0 },
    });
    clock = 20_000;
    await expect(limiter.enforce(limit, "user-1")).resolves.toMatchObject({ allowed: true });

    const unavailable = createKeyValueRuntime(definition, {
      ...createMemoryKeyValueAdapter(),
      increment: async () => { throw new Error("redis unavailable"); },
    });
    const failOpen = createKeyValueRuntimeRateLimiter(unavailable);
    await expect(failOpen.enforce({ ...limit, unavailable: "allow" }, "user-1"))
      .resolves.toMatchObject({ allowed: true });
    await expect(failOpen.enforce(limit, "user-1")).rejects.not.toBeInstanceOf(RuntimeRateLimitError);
  });

  it("maps atomic key-value operations onto Redis primitives", async () => {
    const values = new Map<string, string>();
    const client: RedisKeyValueClient = {
      async get(key) { return values.get(key) ?? null; },
      async set(key, value, options) {
        if (options?.NX && values.has(key)) return null;
        values.set(key, value);
        return "OK";
      },
      async del(key) { return values.delete(key) ? 1 : 0; },
      async pTTL(key) { return values.has(key) ? 1_000 : -2; },
      async eval(_script, options) {
        const key = options.keys[0]!;
        if (options.arguments.length === 3) {
          if (values.get(key) !== options.arguments[0]) return 0;
          values.set(key, options.arguments[1]!);
          return 1;
        }
        const next = Number(values.get(key) ?? "0") + Number(options.arguments[0]);
        values.set(key, String(next));
        return next;
      },
    };
    const adapter = await createRedisKeyValueAdapter({ client, prefix: "test-state" });
    expect(await adapter.setIfAbsent("idempotency", "one", "pending", { ttlMs: 100 })).toBe(true);
    expect(await adapter.setIfAbsent("idempotency", "one", "other")).toBe(false);
    expect(await adapter.compareAndSet("idempotency", "one", "pending", "done")).toBe(true);
    expect(await adapter.get("idempotency", "one")).toBe("done");
    expect(await adapter.increment("rateLimits", "window", 2, { ttlMs: 100 })).toBe(2);
    expect(await adapter.increment("rateLimits", "window", 1)).toBe(3);
  });
});
