import { randomUUID } from "node:crypto";
import type { Node } from "@slopmissle/ir";
import type {
  RuntimeIdempotencyCoordinator,
  RuntimeInvocationScope,
} from "./index.js";

export type KeyValueStoreDefinition = Extract<Node, { kind: "keyValueStore" }>;
export type RateLimitDefinition = Extract<Node, { kind: "rateLimit" }>;

export interface KeyValueSetOptions { ttlMs?: number }

export interface KeyValueAdapter {
  get(namespace: string, key: string): Promise<string | undefined>;
  set(namespace: string, key: string, value: string, options?: KeyValueSetOptions): Promise<void>;
  delete(namespace: string, key: string): Promise<void>;
  setIfAbsent(namespace: string, key: string, value: string, options?: KeyValueSetOptions): Promise<boolean>;
  compareAndSet(
    namespace: string,
    key: string,
    expected: string,
    value: string,
    options?: KeyValueSetOptions,
  ): Promise<boolean>;
  increment(namespace: string, key: string, amount: number, options?: KeyValueSetOptions): Promise<number>;
  ttl(namespace: string, key: string): Promise<number | undefined>;
}

export interface KeyValueRuntime extends KeyValueAdapter {
  readonly definition: KeyValueStoreDefinition;
}

export function createKeyValueRuntime(
  definition: KeyValueStoreDefinition,
  adapter: KeyValueAdapter,
): KeyValueRuntime {
  const allowed = new Set(definition.namespaces);
  const namespace = (value: string): void => {
    if (!allowed.has(value)) throw new Error(`Undeclared key-value namespace: ${value}`);
  };
  const options = (input?: KeyValueSetOptions): KeyValueSetOptions | undefined => {
    if (input?.ttlMs !== undefined &&
      (!Number.isSafeInteger(input.ttlMs) || input.ttlMs <= 0)) {
      throw new RangeError("Key-value TTL must be a positive integer");
    }
    return input;
  };
  return {
    definition,
    get(name, key) { namespace(name); return adapter.get(name, key); },
    set(name, key, value, input) {
      namespace(name);
      return adapter.set(name, key, value, options(input));
    },
    delete(name, key) { namespace(name); return adapter.delete(name, key); },
    setIfAbsent(name, key, value, input) {
      namespace(name);
      return adapter.setIfAbsent(name, key, value, options(input));
    },
    compareAndSet(name, key, expected, value, input) {
      namespace(name);
      return adapter.compareAndSet(name, key, expected, value, options(input));
    },
    increment(name, key, amount, input) {
      namespace(name);
      if (!Number.isSafeInteger(amount)) throw new RangeError("Key-value increment must be a safe integer");
      return adapter.increment(name, key, amount, options(input));
    },
    ttl(name, key) { namespace(name); return adapter.ttl(name, key); },
  };
}

export interface KeyValueIdempotencyOptions {
  namespace?: string;
  retentionMs?: number;
  pendingMs?: number;
  pollMs?: number;
  clock?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

type IdempotencyRecord =
  | { state: "pending"; token: string; startedAt: number }
  | { state: "completed"; value: string | null };

export function createKeyValueRuntimeIdempotencyCoordinator(
  store: KeyValueRuntime,
  options: KeyValueIdempotencyOptions = {},
): RuntimeIdempotencyCoordinator {
  const namespace = options.namespace ?? "idempotency";
  const retentionMs = options.retentionMs ?? 24 * 60 * 60 * 1_000;
  const pendingMs = options.pendingMs ?? 5 * 60 * 1_000;
  const pollMs = options.pollMs ?? 25;
  for (const [name, value] of [["retentionMs", retentionMs], ["pendingMs", pendingMs], ["pollMs", pollMs]] as const) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(`Idempotency ${name} must be a positive safe integer`);
  }
  const clock = options.clock ?? Date.now;
  const sleep = options.sleep ?? ((milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)));
  const local = new Map<string, Promise<unknown>>();
  const parse = (value: string): IdempotencyRecord => {
    let parsed: unknown;
    try { parsed = JSON.parse(value); } catch { throw new Error("Stored idempotency record is not valid JSON"); }
    if (!parsed || typeof parsed !== "object") throw new Error("Stored idempotency record is invalid");
    const candidate = parsed as Partial<IdempotencyRecord>;
    if (candidate.state === "completed" && (candidate.value === null || typeof candidate.value === "string")) return candidate as IdempotencyRecord;
    if (candidate.state === "pending" && typeof candidate.token === "string" && Number.isFinite(candidate.startedAt)) return candidate as IdempotencyRecord;
    throw new Error("Stored idempotency record is invalid");
  };
  const result = <TResult>(record: Extract<IdempotencyRecord, { state: "completed" }>): TResult =>
    record.value === null ? undefined as TResult : JSON.parse(record.value) as TResult;
  const execute = async <TResult>(
    scope: RuntimeInvocationScope,
    key: string,
    work: () => Promise<TResult>,
    executionOptions?: { retentionMs?: number },
  ): Promise<TResult> => {
    const effectiveRetentionMs = executionOptions?.retentionMs ?? retentionMs;
    if (!Number.isSafeInteger(effectiveRetentionMs) || effectiveRetentionMs <= 0) {
      throw new RangeError("Idempotency retentionMs must be a positive safe integer");
    }
    const storeKey = `${scope.kind}:${scope.name}:${key}`;
    const existingLocal = local.get(storeKey);
    if (existingLocal) return existingLocal as Promise<TResult>;
    const operation = (async () => {
      while (true) {
        const existing = await store.get(namespace, storeKey);
        if (existing) {
          const record = parse(existing);
          if (record.state === "completed") return result<TResult>(record);
          await sleep(pollMs);
          continue;
        }
        const claim: IdempotencyRecord = {
          state: "pending",
          token: randomUUID(),
          startedAt: clock(),
        };
        const encodedClaim = JSON.stringify(claim);
        if (!await store.setIfAbsent(
          namespace,
          storeKey,
          encodedClaim,
          { ttlMs: pendingMs },
        )) continue;
        try {
          const value = await work();
          const encodedValue = value === undefined ? null : JSON.stringify(value);
          if (encodedValue === undefined) throw new TypeError("Idempotency results must be JSON-serializable");
          const completed = JSON.stringify({
            state: "completed",
            value: encodedValue,
          } satisfies IdempotencyRecord);
          const committed = await store.compareAndSet(
            namespace,
            storeKey,
            encodedClaim,
            completed,
            { ttlMs: effectiveRetentionMs },
          );
          if (committed) return value;
          // The lease expired or was replaced while work was running. Never
          // report an uncommitted result as the idempotent outcome.
          continue;
        } catch (error) {
          const failed = JSON.stringify({ state: "pending", token: claim.token, startedAt: -1 } satisfies IdempotencyRecord);
          if (await store.compareAndSet(namespace, storeKey, encodedClaim, failed, { ttlMs: 1_000 })) {
            await store.delete(namespace, storeKey);
          }
          throw error;
        }
      }
    })().finally(() => {
      if (local.get(storeKey) === operation) local.delete(storeKey);
    });
    local.set(storeKey, operation);
    return operation;
  };
  return { execute };
}

export interface RuntimeRateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterMs: number;
  resetAt: number;
}

export class RuntimeRateLimitError extends Error {
  readonly code = "rate_limited";
  constructor(readonly decision: RuntimeRateLimitDecision) {
    super(`Rate limit exceeded; retry after ${decision.retryAfterMs}ms`);
    this.name = "RuntimeRateLimitError";
  }
}

export interface RuntimeRateLimiter {
  consume(limit: RateLimitDefinition, subject: string): Promise<RuntimeRateLimitDecision>;
  enforce(limit: RateLimitDefinition, subject: string): Promise<RuntimeRateLimitDecision>;
}

export function createKeyValueRuntimeRateLimiter(
  store: KeyValueRuntime,
  clock: () => number = Date.now,
): RuntimeRateLimiter {
  const consume = async (
    limit: RateLimitDefinition,
    subject: string,
  ): Promise<RuntimeRateLimitDecision> => {
    if (!subject) throw new RangeError("Rate-limit subject must not be empty");
    if (!Number.isSafeInteger(limit.windowSeconds) || limit.windowSeconds <= 0 ||
      !Number.isSafeInteger(limit.permits) || limit.permits <= 0 ||
      !Number.isSafeInteger(limit.burst) || limit.burst < 0) {
      throw new RangeError(`Rate-limit ${limit.name} has invalid bounds`);
    }
    const now = clock();
    const windowMs = limit.windowSeconds * 1_000;
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const resetAt = windowStart + windowMs;
    const capacity = limit.permits + limit.burst;
    try {
      const count = await store.increment(
        limit.namespace,
        `${limit.id}:${subject}:${windowStart}`,
        1,
        { ttlMs: resetAt - now + 1_000 },
      );
      return {
        allowed: count <= capacity,
        limit: capacity,
        remaining: Math.max(0, capacity - count),
        retryAfterMs: count <= capacity ? 0 : resetAt - now,
        resetAt,
      };
    } catch (error) {
      if (limit.unavailable === "allow") return {
        allowed: true,
        limit: capacity,
        remaining: capacity,
        retryAfterMs: 0,
        resetAt,
      };
      throw error;
    }
  };
  return {
    consume,
    async enforce(limit, subject) {
      const decision = await consume(limit, subject);
      if (!decision.allowed) throw new RuntimeRateLimitError(decision);
      return decision;
    },
  };
}
