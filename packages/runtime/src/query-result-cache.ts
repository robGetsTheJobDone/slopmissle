import type { ApplicationIr, Node } from "@slopmissle/ir";

export type QueryCacheDefinition = Extract<Node, { kind: "queryCache" }>;

export interface QueryCacheManifestEntry extends QueryCacheDefinition {
  queryId: string;
  queryName: string;
  invalidationEvents: readonly string[];
}

export interface QueryCacheManifest {
  caches: readonly QueryCacheManifestEntry[];
}

export interface QueryCacheStoredEntry {
  value: string;
  freshUntil: number;
  expiresAt: number;
}

export interface QueryCacheAdapterRead {
  generation: number;
  entry?: QueryCacheStoredEntry;
}

export interface QueryCacheAdapter {
  read(cacheId: string, key: string, now: number): Promise<QueryCacheAdapterRead>;
  write(input: {
    cacheId: string;
    key: string;
    expectedGeneration: number;
    entry: QueryCacheStoredEntry;
    now: number;
  }): Promise<boolean>;
  invalidate(cacheId: string): Promise<void>;
}

export interface QueryResultCacheRuntime {
  read<TResult>(
    query: string,
    input: Readonly<Record<string, unknown>>,
    loader: () => Promise<TResult>,
    scope?: unknown,
  ): Promise<TResult>;
  invalidateQuery(query: string): Promise<void>;
  invalidateEvent(event: string): Promise<void>;
  invalidateAll(): Promise<void>;
}

export interface QueryResultCacheRuntimeOptions {
  now?: () => number;
  onError?: (error: unknown) => void;
}

function stableJson(value: unknown, ancestors = new WeakSet<object>()): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Cache keys require finite numbers");
    return Object.is(value, -0) ? "-0" : JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    try {
      if (Object.getPrototypeOf(value) !== Array.prototype || ancestors.has(value)) throw new TypeError("Cache keys require plain acyclic arrays");
      if (Object.getOwnPropertySymbols(value).length > 0) throw new TypeError("Cache keys require string-named arrays");
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const length = (descriptors as Record<string, PropertyDescriptor>).length;
      if (!length || !("value" in length) || typeof length.value !== "number" || !Number.isSafeInteger(length.value) || length.value < 0) throw new TypeError("Cache keys require dense arrays");
      const memberCount = length.value;
      if (Object.keys(descriptors).length !== memberCount + 1) {
        throw new TypeError("Cache keys cannot contain extra array properties");
      }
      ancestors.add(value);
      const members: string[] = [];
      for (let index = 0; index < memberCount; index += 1) {
        const descriptor = descriptors[String(index)];
        if (!descriptor || !("value" in descriptor) || !descriptor.enumerable) throw new TypeError("Cache keys require dense data arrays");
        members.push(stableJson(descriptor.value, ancestors));
      }
      ancestors.delete(value);
      return `[${members.join(",")}]`;
    } catch (error) {
      if (error instanceof TypeError && error.message.startsWith("Cache keys")) throw error;
      throw new TypeError("Cache keys require inspectable arrays");
    }
  }
  if (typeof value === "object") {
    try {
      const record = value as Record<string, unknown>;
      const prototype = Object.getPrototypeOf(record);
      if ((prototype !== Object.prototype && prototype !== null) || ancestors.has(record) || Object.getOwnPropertySymbols(record).length > 0) {
        throw new TypeError("Cache keys require plain objects without cycles");
      }
      const descriptors = Object.getOwnPropertyDescriptors(record);
      if (Object.values(descriptors).some((descriptor) => !descriptor.enumerable || !("value" in descriptor))) {
        throw new TypeError("Cache keys require enumerable data properties");
      }
      ancestors.add(record);
      const encoded = Object.keys(descriptors).sort().map((key) => {
        const descriptor = descriptors[key]!;
        if (!("value" in descriptor) || descriptor.value === undefined) throw new TypeError("Cache keys require defined data properties");
        return `${JSON.stringify(key)}:${stableJson(descriptor.value, ancestors)}`;
      });
      ancestors.delete(record);
      return `{${encoded.join(",")}}`;
    } catch (error) {
      if (error instanceof TypeError && error.message.startsWith("Cache keys")) throw error;
      throw new TypeError("Cache keys require inspectable objects");
    }
  }
  throw new TypeError("Cache keys must be JSON-shaped");
}

export function createQueryCacheManifest(application: ApplicationIr): QueryCacheManifest {
  return {
    caches: application.nodes
      .filter((node): node is QueryCacheDefinition => node.kind === "queryCache")
      .map((cache): QueryCacheManifestEntry => {
        const queryEdge = application.edges.find(
          (edge) => edge.kind === "cachesQuery" && edge.from === cache.id,
        );
        const query = application.nodes.find(
          (node) => node.kind === "query" && node.id === queryEdge?.to,
        );
        if (!query) throw new Error(`Query cache ${cache.id} has no query`);
        return {
          ...cache,
          queryId: query.id,
          queryName: query.name,
          invalidationEvents: application.edges
            .filter((edge) => edge.kind === "invalidatedBy" && edge.from === cache.id)
            .flatMap((edge) => {
              const event = application.nodes.find(
                (node) => node.kind === "event" && node.id === edge.to,
              );
              return event ? [event.name] : [];
            }),
        };
      }),
  };
}

export function createQueryResultCacheRuntime(
  input: ApplicationIr | QueryCacheManifest,
  adapter: QueryCacheAdapter,
  options: QueryResultCacheRuntimeOptions = {},
): QueryResultCacheRuntime {
  const manifest = "caches" in input ? input : createQueryCacheManifest(input);
  const byQuery = new Map<string, QueryCacheManifestEntry>();
  for (const cache of manifest.caches) {
    if (!Number.isSafeInteger(cache.ttlSeconds) || cache.ttlSeconds <= 0 ||
      (cache.staleWhileRevalidateSeconds !== undefined && (!Number.isSafeInteger(cache.staleWhileRevalidateSeconds) || cache.staleWhileRevalidateSeconds < 0)) ||
      new Set(cache.keyFields).size !== cache.keyFields.length) {
      throw new Error(`Query cache ${cache.name} has invalid TTL or key fields`);
    }
    for (const identifier of [cache.queryId, cache.queryName]) {
      const existing = byQuery.get(identifier);
      if (existing && existing.id !== cache.id) throw new Error(`Ambiguous query cache identifier ${identifier}`);
    }
    byQuery.set(cache.queryId, cache);
    byQuery.set(cache.queryName, cache);
  }
  const now = options.now ?? Date.now;
  const report = (error: unknown): void => {
    try { options.onError?.(error); } catch { /* cache diagnostics cannot break application work */ }
  };
  const pending = new Map<string, Promise<unknown>>();
  const cacheKey = (
    cache: QueryCacheManifestEntry,
    queryInput: Readonly<Record<string, unknown>>,
    scope: unknown,
  ): string => {
    let prototype: object | null;
    try { prototype = Object.getPrototypeOf(queryInput); } catch { throw new TypeError("Cache inputs require inspectable plain objects"); }
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Cache inputs require plain objects");
    const parameters = Object.fromEntries(cache.keyFields.map((field) => {
      let descriptor: PropertyDescriptor | undefined;
      try { descriptor = Object.getOwnPropertyDescriptor(queryInput, field); } catch { throw new TypeError("Cache inputs require inspectable data properties"); }
      if (descriptor !== undefined && (!("value" in descriptor) || !descriptor.enumerable)) {
        throw new TypeError("Cache inputs require enumerable data properties");
      }
      if (descriptor !== undefined && descriptor.value === undefined) {
        throw new TypeError("Cache keys cannot contain undefined data properties");
      }
      return [field, descriptor === undefined ? { "__slopmissleCacheParameter": "missing" } : descriptor.value];
    }));
    return stableJson({ parameters, scope: scope ?? null });
  };
  const fill = async <TResult>(
    cache: QueryCacheManifestEntry,
    key: string,
    generation: number,
    loader: () => Promise<TResult>,
  ): Promise<TResult> => {
    const pendingKey = `${cache.id}:${key}`;
    if (cache.stampede === "singleFlight") {
      const existing = pending.get(pendingKey);
      if (existing) return existing as Promise<TResult>;
    }
    const operation = Promise.resolve().then(loader).then(async (value) => {
      const writtenAt = now();
      try {
        const encoded = JSON.stringify(value);
        if (encoded === undefined) throw new TypeError("Cache values must be JSON-serializable");
        await adapter.write({
          cacheId: cache.id,
          key,
          expectedGeneration: generation,
          entry: {
            value: encoded,
            freshUntil: writtenAt + cache.ttlSeconds * 1_000,
            expiresAt: writtenAt +
              (cache.ttlSeconds + (cache.staleWhileRevalidateSeconds ?? 0)) * 1_000,
          },
          now: writtenAt,
        });
      } catch (error) {
        report(error);
      }
      return value;
    }).finally(() => {
      if (pending.get(pendingKey) === operation) pending.delete(pendingKey);
    });
    if (cache.stampede === "singleFlight") pending.set(pendingKey, operation);
    return operation;
  };
  return {
    async read<TResult>(
      query: string,
      queryInput: Readonly<Record<string, unknown>>,
      loader: () => Promise<TResult>,
      scope?: unknown,
    ) {
      const cache = byQuery.get(query);
      if (!cache) return loader();
      const key = cacheKey(cache, queryInput, scope);
      const readAt = now();
      let cached: QueryCacheAdapterRead;
      try {
        cached = await adapter.read(cache.id, key, readAt);
      } catch (error) {
        report(error);
        return loader();
      }
      if (cached.entry && (!Number.isFinite(cached.entry.freshUntil) || !Number.isFinite(cached.entry.expiresAt) || cached.entry.freshUntil > cached.entry.expiresAt)) {
        report(new TypeError("Cache adapter returned invalid expiry metadata"));
        return fill(cache, key, cached.generation, loader);
      }
      if (cached.entry && cached.entry.expiresAt > readAt) {
        let value: TResult;
        try {
          value = JSON.parse(cached.entry.value) as TResult;
        } catch (error) {
          report(error);
          return fill(cache, key, cached.generation, loader);
        }
        if (cached.entry.freshUntil > readAt) return value;
        void fill(cache, key, cached.generation, loader).catch(() => undefined);
        return value;
      }
      return fill(cache, key, cached.generation, loader);
    },
    async invalidateQuery(query: string) {
      const cache = byQuery.get(query);
      if (cache) {
        try { await adapter.invalidate(cache.id); } catch (error) { report(error); }
      }
    },
    async invalidateEvent(event: string) {
      await Promise.all(manifest.caches
        .filter((cache) => cache.invalidationEvents.includes(event))
        .map(async (cache) => {
          try { await adapter.invalidate(cache.id); } catch (error) { report(error); }
        }));
    },
    async invalidateAll() {
      await Promise.all(manifest.caches.map(async (cache) => {
        try { await adapter.invalidate(cache.id); } catch (error) { report(error); }
      }));
    },
  };
}
