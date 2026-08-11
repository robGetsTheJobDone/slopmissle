import { createHash } from "node:crypto";
import { createClient } from "redis";
import type { QueryCacheAdapter, QueryCacheStoredEntry } from "@slopmissle/runtime";

export interface RedisQueryCacheClient {
  get(key: string): Promise<string | null>;
  incr(key: string): Promise<number>;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
}

export interface RedisQueryCacheAdapter extends QueryCacheAdapter {
  close(): Promise<void>;
}

export interface RedisQueryCacheAdapterOptions {
  url?: string;
  namespace?: string;
  client?: RedisQueryCacheClient;
  onError?: (error: Error) => void;
  clientFactory?: (url: string) => RedisQueryCacheClient & {
    on(event: "error", listener: (error: Error) => void): unknown;
    connect(): Promise<unknown>;
    destroy(): unknown;
  };
}

const conditionalWrite = `
local generation = redis.call('GET', KEYS[1])
if not generation then generation = '0' end
if generation ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
return 1
`;

const atomicRead = `
local generation = redis.call('GET', KEYS[1])
if not generation then generation = '0' end
local value = redis.call('GET', ARGV[1] .. generation .. ':' .. ARGV[2])
return { generation, value or false }
`;

export async function createRedisQueryCacheAdapter(
  options: RedisQueryCacheAdapterOptions,
): Promise<RedisQueryCacheAdapter> {
  if (!options.client && !options.url) throw new Error("Redis URL is required");
  const prefix = options.namespace ?? "slopmissle";
  if (!/^[a-zA-Z0-9._-]+$/.test(prefix)) throw new Error("Invalid Redis cache namespace");
  const owned = options.client ? undefined : options.clientFactory?.(options.url!) ?? createClient({ url: options.url! });
  if (owned) {
    owned.on("error", options.onError ?? (() => undefined));
    try { await owned.connect(); } catch (error) {
      try { owned.destroy(); } catch { /* Preserve the connection failure. */ }
      throw error;
    }
  }
  let closed = false;
  const client = (options.client ?? owned) as RedisQueryCacheClient;
  const generationKey = (cacheId: string) => `${prefix}:generation:${cacheId}`;
  const keyDigest = (key: string) => createHash("sha256").update(key).digest("hex");
  const entryPrefix = (cacheId: string) => `${prefix}:entry:${cacheId}:`;
  const entryKey = (cacheId: string, generation: number, key: string) =>
    `${entryPrefix(cacheId)}${generation}:${keyDigest(key)}`;
  return {
    async read(cacheId, key, now) {
      const result = await client.eval(atomicRead, {
        keys: [generationKey(cacheId)],
        arguments: [entryPrefix(cacheId), keyDigest(key)],
      });
      const [rawGeneration, rawEntry] = result as [string, string | null];
      const generation = Number(rawGeneration);
      const encoded = rawEntry || null;
      if (!encoded) return { generation };
      const entry = JSON.parse(encoded) as QueryCacheStoredEntry;
      return entry.expiresAt > now ? { generation, entry } : { generation };
    },
    async write({ cacheId, key, expectedGeneration, entry, now }) {
      const lifetime = entry.expiresAt - now;
      if (lifetime <= 0) return false;
      const result = await client.eval(conditionalWrite, {
        keys: [
          generationKey(cacheId),
          entryKey(cacheId, expectedGeneration, key),
        ],
        arguments: [
          String(expectedGeneration),
          JSON.stringify(entry),
          String(lifetime),
        ],
      });
      return Number(result) === 1;
    },
    async invalidate(cacheId) {
      await client.incr(generationKey(cacheId));
    },
    async close() {
      if (owned && !closed) { closed = true; owned.destroy(); }
    },
  };
}
