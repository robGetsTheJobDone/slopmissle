import { describe, expect, it } from "vitest";
import { compileProject, CompileError } from "@slopmissle/dsl";
import { assembleRuntime, createQueryResultCacheRuntime, type QueryCacheManifest } from "@slopmissle/runtime";
import { createMemoryQueryCacheAdapter } from "@slopmissle/cache-memory";
import { createRedisQueryCacheAdapter, type RedisQueryCacheClient } from "@slopmissle/cache-redis";
import { emitApplicationRuntimeComposition, emitTypeScript } from "@slopmissle/typescript";

const cacheSource = `app Cached
entity Restaurant { name: string required }
persistence Primary { stores Restaurant consistency transactional }
outbox Events { using Primary retries 4 backoff exponential }
query Search(search: string, limit: integer) {
  from Restaurant as restaurant
  where restaurant.name contains search
  limit limit
  select name
}
event RestaurantChanged { id: string required }
mutation ChangeRestaurant {
  update Restaurant by id
  input id: string required
  input name: string required
  set name from name
  emit RestaurantChanged { id from id }
}
effect RefreshSearchCache {
  on RestaurantChanged
  handler "refreshSearchCache"
}
queryCache SearchCache {
  query Search
  key search, limit
  ttl 60 seconds
  staleWhileRevalidate 30 seconds
  invalidateOn RestaurantChanged
  stampede singleFlight
}
cacheAdapter LocalCache {
  for SearchCache
  protocol redis
  url "REDIS_URL"
  namespace "cached-local"
}
deployment LocalRuntime {
  environment local
  bindCache LocalCache
}
target Local {
  persistence Primary
  dialect sqlite
  deployment LocalRuntime
}`;

const manifest: QueryCacheManifest = {
  caches: [{
    id: "query-cache.search",
    kind: "queryCache",
    name: "SearchCache",
    queryId: "query.search",
    queryName: "Search",
    keyFields: ["search"],
    ttlSeconds: 1,
    staleWhileRevalidateSeconds: 2,
    stampede: "singleFlight",
    invalidationEvents: ["Changed"],
  }],
};

describe("query-cache runtime primitive", () => {
  it("lowers cache policy and selects a Redis adapter per target", () => {
    const project = compileProject(cacheSource);
    const cache = project.application.nodes.find((node) => node.kind === "queryCache");
    expect(cache).toMatchObject({
      name: "SearchCache",
      keyFields: ["search", "limit"],
      ttlSeconds: 60,
      staleWhileRevalidateSeconds: 30,
      stampede: "singleFlight",
    });
    expect(project.application.edges).toContainEqual({
      kind: "invalidatedBy",
      from: "query-cache.search-cache",
      to: "event.restaurant-changed",
    });
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.cacheAdapters).toEqual([expect.objectContaining({
      cacheName: "SearchCache",
      queryName: "Search",
      protocol: "redis",
      urlConfigurationKey: "REDIS_URL",
      namespace: "cached-local",
    })]);
    expect(assembly.configurationKeys).toEqual(["REDIS_URL"]);
    expect(emitTypeScript(project.application)).toContain("applicationQueryCacheManifest");
    expect(emitApplicationRuntimeComposition(assembly)).toContain("createQueryResultCacheRuntime");
  });

  it("rejects cache keys that can alias different query inputs", () => {
    expect(() => compileProject(cacheSource.replace("key search, limit", "key search")))
      .toThrowError(CompileError);
  });

  it("supports TTL, stale revalidation, event invalidation, and single-flight fills", async () => {
    let clock = 0;
    let loads = 0;
    const runtime = createQueryResultCacheRuntime(
      manifest,
      createMemoryQueryCacheAdapter(),
      { now: () => clock },
    );
    const loader = async () => ({ version: ++loads });
    expect(await runtime.read("Search", { search: "pizza" }, loader)).toEqual({ version: 1 });
    expect(await runtime.read("Search", { search: "pizza" }, loader)).toEqual({ version: 1 });
    clock = 1_500;
    expect(await runtime.read("Search", { search: "pizza" }, loader)).toEqual({ version: 1 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await runtime.read("Search", { search: "pizza" }, loader)).toEqual({ version: 2 });
    await runtime.invalidateEvent("Changed");
    expect(await runtime.read("Search", { search: "pizza" }, loader)).toEqual({ version: 3 });

    let release!: (value: { version: number }) => void;
    const blocked = () => new Promise<{ version: number }>((resolve) => { release = resolve; });
    await runtime.invalidateQuery("Search");
    const first = runtime.read("Search", { search: "pasta" }, blocked);
    const second = runtime.read("Search", { search: "pasta" }, blocked);
    await new Promise((resolve) => setTimeout(resolve, 0));
    release({ version: 4 });
    await expect(Promise.all([first, second])).resolves.toEqual([{ version: 4 }, { version: 4 }]);
  });

  it("uses Redis generations for atomic, race-safe invalidation", async () => {
    const values = new Map<string, string>();
    const client: RedisQueryCacheClient = {
      async get(key) { return values.get(key) ?? null; },
      async incr(key) {
        const next = Number(values.get(key) ?? "0") + 1;
        values.set(key, String(next));
        return next;
      },
      async eval(_script, options) {
        if (options.keys.length === 1) {
          const generation = values.get(options.keys[0]!) ?? "0";
          return [generation, values.get(`${options.arguments[0]}${generation}:${options.arguments[1]}`) ?? null];
        }
        const generation = values.get(options.keys[0]!) ?? "0";
        if (generation !== options.arguments[0]) return 0;
        values.set(options.keys[1]!, options.arguments[1]!);
        return 1;
      },
    };
    const adapter = await createRedisQueryCacheAdapter({
      client,
      namespace: "test-cache",
    });
    expect(await adapter.write({
      cacheId: "search",
      key: "pizza",
      expectedGeneration: 0,
      entry: { value: "1", freshUntil: 100, expiresAt: 200 },
      now: 0,
    })).toBe(true);
    expect((await adapter.read("search", "pizza", 0)).entry?.value).toBe("1");
    await adapter.invalidate("search");
    expect((await adapter.read("search", "pizza", 0)).entry).toBeUndefined();
    expect(await adapter.write({
      cacheId: "search",
      key: "pizza",
      expectedGeneration: 0,
      entry: { value: "stale", freshUntil: 100, expiresAt: 200 },
      now: 0,
    })).toBe(false);
  });

  it("fails open when the disposable cache is unavailable", async () => {
    const errors: unknown[] = [];
    const unavailable = {
      read: async () => { throw new Error("redis unavailable"); },
      write: async () => { throw new Error("redis unavailable"); },
      invalidate: async () => { throw new Error("redis unavailable"); },
    };
    const runtime = createQueryResultCacheRuntime(manifest, unavailable, {
      onError: (error) => errors.push(error),
    });
    await expect(runtime.read("Search", { search: "pizza" }, async () => "source"))
      .resolves.toBe("source");
    await expect(runtime.invalidateEvent("Changed")).resolves.toBeUndefined();
    expect(errors).toHaveLength(2);
  });
});
