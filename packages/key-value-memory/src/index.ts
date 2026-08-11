import type { KeyValueAdapter, KeyValueSetOptions } from "@slopmissle/runtime";

interface Entry { value: string; expiresAt?: number }

export interface MemoryKeyValueAdapterOptions { clock?: () => number }

export function createMemoryKeyValueAdapter(
  options: MemoryKeyValueAdapterOptions = {},
): KeyValueAdapter {
  const clock = options.clock ?? Date.now;
  const entries = new Map<string, Entry>();
  const id = (namespace: string, key: string) => `${namespace}\u0000${key}`;
  const current = (namespace: string, key: string): Entry | undefined => {
    const entryId = id(namespace, key);
    const entry = entries.get(entryId);
    if (entry?.expiresAt !== undefined && entry.expiresAt <= clock()) {
      entries.delete(entryId);
      return undefined;
    }
    return entry;
  };
  const entry = (value: string, setOptions?: KeyValueSetOptions): Entry => ({
    value,
    ...(setOptions?.ttlMs === undefined ? {} : { expiresAt: clock() + setOptions.ttlMs }),
  });
  return {
    async get(namespace, key) { return current(namespace, key)?.value; },
    async set(namespace, key, value, setOptions) {
      entries.set(id(namespace, key), entry(value, setOptions));
    },
    async delete(namespace, key) { entries.delete(id(namespace, key)); },
    async setIfAbsent(namespace, key, value, setOptions) {
      if (current(namespace, key)) return false;
      entries.set(id(namespace, key), entry(value, setOptions));
      return true;
    },
    async compareAndSet(namespace, key, expected, value, setOptions) {
      if (current(namespace, key)?.value !== expected) return false;
      entries.set(id(namespace, key), entry(value, setOptions));
      return true;
    },
    async increment(namespace, key, amount, setOptions) {
      const existing = current(namespace, key);
      const next = Number(existing?.value ?? "0") + amount;
      if (!Number.isSafeInteger(next)) throw new RangeError("Key-value counter is not a safe integer");
      entries.set(id(namespace, key), existing
        ? { ...existing, value: String(next) }
        : entry(String(next), setOptions));
      return next;
    },
    async ttl(namespace, key) {
      const existing = current(namespace, key);
      if (!existing?.expiresAt) return undefined;
      return Math.max(0, existing.expiresAt - clock());
    },
  };
}
