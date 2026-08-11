import { createClient } from "redis";
import type { RuntimeFeatureFlagValue, RuntimeMutableFeatureFlagProvider } from "@slopmissle/runtime";

export interface RedisFeatureFlagClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  del(key: string): Promise<number>;
}

export interface RedisFeatureFlagProvider extends RuntimeMutableFeatureFlagProvider { close(): Promise<void> }

export async function createRedisFeatureFlagProvider(options: {
  url?: string;
  client?: RedisFeatureFlagClient;
  prefix?: string;
  onError?: (error: Error) => void;
  clientFactory?: (url: string) => RedisFeatureFlagClient & {
    on(event: "error", listener: (error: Error) => void): unknown;
    connect(): Promise<unknown>;
    destroy(): unknown;
  };
}): Promise<RedisFeatureFlagProvider> {
  if (!options.url && !options.client) throw new Error("Redis feature-flag URL is required");
  const prefix = options.prefix ?? "slopmissle-features";
  if (!/^[a-zA-Z0-9._-]+$/.test(prefix)) throw new Error("Invalid Redis feature-flag prefix");
  const owned = options.client ? undefined : options.clientFactory?.(options.url!) ?? createClient({ url: options.url! });
  if (owned) {
    owned.on("error", options.onError ?? (() => undefined));
    try { await owned.connect(); } catch (error) {
      try { owned.destroy(); } catch { /* Preserve the connection failure. */ }
      throw error;
    }
  }
  let closed = false;
  const client = (options.client ?? owned) as RedisFeatureFlagClient;
  const key = (flag: string, environment: string) => `${prefix}:${environment}:${flag}`;
  return {
    async get(flag, environment) {
      const encoded = await client.get(key(flag, environment));
      if (encoded === null) return undefined;
      const value: unknown = JSON.parse(encoded);
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") throw new Error(`Invalid feature value for ${flag}`);
      return value;
    },
    async set(flag, environment, value: RuntimeFeatureFlagValue) { await client.set(key(flag, environment), JSON.stringify(value)); },
    async delete(flag, environment) { await client.del(key(flag, environment)); },
    async close() { if (owned && !closed) { closed = true; owned.destroy(); } },
  };
}
