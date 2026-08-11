import type {
  QueryCacheAdapter,
  QueryCacheStoredEntry,
} from "@slopmissle/runtime";

interface CacheNamespace {
  generation: number;
  entries: Map<string, QueryCacheStoredEntry>;
}

export function createMemoryQueryCacheAdapter(): QueryCacheAdapter {
  const namespaces = new Map<string, CacheNamespace>();
  const namespace = (cacheId: string): CacheNamespace => {
    let value = namespaces.get(cacheId);
    if (!value) {
      value = { generation: 0, entries: new Map() };
      namespaces.set(cacheId, value);
    }
    return value;
  };
  return {
    async read(cacheId, key, now) {
      const current = namespace(cacheId);
      const entry = current.entries.get(key);
      if (entry && entry.expiresAt <= now) current.entries.delete(key);
      return {
        generation: current.generation,
        ...(entry && entry.expiresAt > now ? { entry } : {}),
      };
    },
    async write({ cacheId, key, expectedGeneration, entry, now }) {
      const current = namespace(cacheId);
      if (current.generation !== expectedGeneration || entry.expiresAt <= now) return false;
      current.entries.set(key, entry);
      return true;
    },
    async invalidate(cacheId) {
      const current = namespace(cacheId);
      current.generation += 1;
      current.entries.clear();
    },
  };
}
