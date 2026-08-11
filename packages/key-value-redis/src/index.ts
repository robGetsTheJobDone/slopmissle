import { createHash } from "node:crypto";
import { createClient } from "redis";
import type { KeyValueAdapter, KeyValueSetOptions } from "@slopmissle/runtime";

export interface RedisKeyValueClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { PX?: number; NX?: boolean }): Promise<string | null>;
  del(key: string): Promise<number>;
  pTTL(key: string): Promise<number>;
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

export interface RedisKeyValueAdapter extends KeyValueAdapter {
  close(): Promise<void>;
}

export interface RedisKeyValueAdapterOptions {
  url?: string;
  prefix?: string;
  client?: RedisKeyValueClient;
  onError?: (error: Error) => void;
  clientFactory?: (url: string) => RedisKeyValueClient & {
    on(event: "error", listener: (error: Error) => void): unknown;
    connect(): Promise<unknown>;
    destroy(): unknown;
  };
}

const compareAndSetScript = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[3] == '0' then
  redis.call('SET', KEYS[1], ARGV[2])
else
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
end
return 1
`;

const incrementScript = `
local existed = redis.call('EXISTS', KEYS[1])
local value = redis.call('INCRBY', KEYS[1], ARGV[1])
if existed == 0 and ARGV[2] ~= '0' then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return value
`;

export async function createRedisKeyValueAdapter(
  options: RedisKeyValueAdapterOptions,
): Promise<RedisKeyValueAdapter> {
  if (!options.client && !options.url) throw new Error("Redis URL is required");
  const prefix = options.prefix ?? "slopmissle-kv";
  if (!/^[a-zA-Z0-9._-]+$/.test(prefix)) throw new Error("Invalid Redis key-value prefix");
  const owned = options.client ? undefined : options.clientFactory?.(options.url!) ?? createClient({ url: options.url! });
  if (owned) {
    owned.on("error", options.onError ?? (() => undefined));
    try { await owned.connect(); } catch (error) {
      try { owned.destroy(); } catch { /* Preserve the connection failure. */ }
      throw error;
    }
  }
  let closed = false;
  const client = (options.client ?? owned) as RedisKeyValueClient;
  const redisKey = (namespace: string, key: string) =>
    `${prefix}:${namespace}:${createHash("sha256").update(`${namespace}\u0000${key}`).digest("hex")}`;
  const redisOptions = (setOptions?: KeyValueSetOptions) =>
    setOptions?.ttlMs === undefined ? undefined : { PX: setOptions.ttlMs };
  return {
    async get(namespace, key) {
      return await client.get(redisKey(namespace, key)) ?? undefined;
    },
    async set(namespace, key, value, setOptions) {
      await client.set(redisKey(namespace, key), value, redisOptions(setOptions));
    },
    async delete(namespace, key) {
      await client.del(redisKey(namespace, key));
    },
    async setIfAbsent(namespace, key, value, setOptions) {
      return await client.set(redisKey(namespace, key), value, {
        ...redisOptions(setOptions),
        NX: true,
      }) === "OK";
    },
    async compareAndSet(namespace, key, expected, value, setOptions) {
      return Number(await client.eval(compareAndSetScript, {
        keys: [redisKey(namespace, key)],
        arguments: [expected, value, String(setOptions?.ttlMs ?? 0)],
      })) === 1;
    },
    async increment(namespace, key, amount, setOptions) {
      return Number(await client.eval(incrementScript, {
        keys: [redisKey(namespace, key)],
        arguments: [String(amount), String(setOptions?.ttlMs ?? 0)],
      }));
    },
    async ttl(namespace, key) {
      const value = await client.pTTL(redisKey(namespace, key));
      return value >= 0 ? value : undefined;
    },
    async close() {
      if (owned && !closed) { closed = true; owned.destroy(); }
    },
  };
}
