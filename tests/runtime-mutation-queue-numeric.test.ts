import { describe, expect, it, vi } from "vitest";
import {
  createRuntimeCollectionMutationQueue,
  createRuntimeMutableConnectivitySource,
  createRuntimePaginatedCollection,
  loadRuntimeCollectionMutationCheckpoint,
  RuntimeCollectionMutationQueueError,
  type RuntimeCollectionMutationQueueOptions,
  type RuntimeCollectionMutationRetryRequest,
} from "@slopmissle/runtime";

type Command = { id: string; partition?: string; value?: number };
type Item = Command;

const page = (items: readonly Item[] = []) => ({
  items,
  pageInfo: { offset: 0, limit: 100, hasMore: false },
});

const rejectionOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return { rejected: false, reason: undefined };
  } catch (reason) {
    return { rejected: true, reason };
  }
};

async function harness(
  overrides: Partial<RuntimeCollectionMutationQueueOptions<Item, Command, Command, { server: number }>> = {},
  initial: readonly Item[] = [],
) {
  const collection = createRuntimePaginatedCollection<Item>({
    id: "mutation-numeric",
    pageSize: 100,
    load: async () => page(initial),
  });
  await collection.loadInitial();
  const connectivity = createRuntimeMutableConnectivitySource("offline");
  const values = new Map<string, string>();
  let failWrite: unknown;
  let failWriteAt: number | undefined;
  let failWriteAtReason: unknown;
  let failRemove: unknown;
  let writes = 0;
  const persistence = {
    read: async (key: string) => values.get(key),
    write: async (key: string, value: string) => {
      writes += 1;
      if (failWrite !== undefined || failWriteAt === writes) {
        const reason = failWriteAt === writes ? failWriteAtReason : failWrite;
        failWrite = undefined;
        failWriteAt = undefined;
        failWriteAtReason = undefined;
        throw reason;
      }
      values.set(key, value);
    },
    remove: async (key: string) => {
      if (failRemove !== undefined) {
        const reason = failRemove;
        failRemove = undefined;
        throw reason;
      }
      values.delete(key);
    },
  };
  let nextId = 0;
  let now = 100;
  const options: RuntimeCollectionMutationQueueOptions<Item, Command, Command, { server: number }> = {
    collection,
    connectivity,
    persistence,
    codec: { encode: (value) => ({ ...value }), decode: (value) => value as Command },
    policy: {
      apply: (items, command) => [...items, command],
      commit: (items, command, result) => items.map((item) => item.id === command.id ? result : item),
      rollback: (items, command) => items.filter((item) => item.id !== command.id),
    },
    execute: async (command) => command,
    id: () => `m${++nextId}`,
    clock: () => now,
    autoReplay: false,
    ...overrides,
  };
  const queue = createRuntimeCollectionMutationQueue(options);
  return {
    queue, collection, connectivity, persistence, values,
    setNow(value: number) { now = value; },
    failNextWrite(reason: unknown) { failWrite = reason; },
    failWriteOn(call: number, reason: unknown) { failWriteAt = call; failWriteAtReason = reason; },
    writeCount() { return writes; },
    failNextRemove(reason: unknown) { failRemove = reason; },
  };
}

describe("runtime mutation queue numeric closure", () => {
  it("round-trips complete checkpoints and rejects corrupt roots, entries, dead letters, and codecs", async () => {
    const values = new Map<string, string>();
    const port = {
      read: async (key: string) => values.get(key),
      write: async (key: string, value: string) => { values.set(key, value); },
      remove: async (key: string) => { values.delete(key); },
    };
    const key = "slopmissle.collection.mutations.v1:mutation-numeric";
    expect(await loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: (x) => x as Command })).toBeUndefined();
    values.set(key, JSON.stringify({
      schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1,
      entries: [
        { id: "a", command: { id: "a", partition: "p" }, enqueuedAt: 1, attempts: 2, resolution: "overwrite", retryAt: 5, compactedCount: 2, partition: "p" },
        { id: "b", command: { id: "b", partition: "p" }, enqueuedAt: 2, attempts: 0, resolution: "merge", dependsOn: ["a"], partition: "p" },
      ],
      deadLetters: [{ entry: { id: "d", command: { id: "d" }, enqueuedAt: 1, attempts: 3, compactedCount: 2 }, reason: "dependency-failed", failedAt: 9, message: "Dependency a failed" }],
    }));
    await expect(loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: (x) => ({ ...(x as Command) }) }))
      .resolves.toMatchObject({ entries: [{ id: "a", retryAt: 5 }, { id: "b", dependsOn: ["a"] }], deadLetters: [{ reason: "dependency-failed", message: "Dependency a failed" }] });

    const invalid: unknown[] = [
      1,
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: null },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [null] },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: {} },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [null] },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [{ entry: { id: "d", command: {}, enqueuedAt: 1, attempts: 0, retryAt: 2 }, reason: "permanent", failedAt: 1 }] },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [{ entry: { id: "d", command: {}, enqueuedAt: 1, attempts: 0 }, reason: "permanent", failedAt: -1 }] },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [{ entry: { id: "d", command: {}, enqueuedAt: 1, attempts: 0 }, reason: "permanent", failedAt: 1, message: 1 }] },
      { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [{ entry: { id: "d", command: {}, enqueuedAt: 1, attempts: 0, partition: "" }, reason: "permanent", failedAt: 1 }] },
    ];
    for (const value of invalid) {
      values.set(key, JSON.stringify(value));
      await expect(loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: (x) => x as Command })).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);
    }
    values.set(key, "{");
    await expect(loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: (x) => x as Command })).rejects.toThrow("Could not load mutation queue");
    values.set(key, JSON.stringify({ schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "a", command: {}, enqueuedAt: 1, attempts: 0 }] }));
    await expect(loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: () => { throw "decode"; } })).rejects.toThrow("decode");

    values.set(key, JSON.stringify({ schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [], deadLetters: [{ entry: { id: "merged", command: { id: "merged" }, enqueuedAt: 1, attempts: 1, resolution: "merge" }, reason: "permanent", failedAt: 2 }] }));
    await expect(loadRuntimeCollectionMutationCheckpoint(port, "mutation-numeric", { encode: (x: Command) => x, decode: (x) => x as Command })).resolves.toMatchObject({ deadLetters: [{ entry: { resolution: "merge" } }] });
  });

  it("restores partitioned checkpoints only when partition identity remains stable", async () => {
    const checkpoint = { schemaVersion: 1 as const, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "a", command: { id: "a", partition: "new" }, enqueuedAt: 1, attempts: 0, partition: "old" }] };
    const base = await harness();
    const common = {
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command },
      policy: { apply: (items: readonly Item[], command: Command) => [...items, command] },
      execute: async (command: Command) => command, autoReplay: false,
      batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: (command: Command) => command.partition ?? "", maxConcurrent: 1 }, checkpoint,
    };
    expect(() => createRuntimeCollectionMutationQueue(common)).toThrow("changed partition identity");
    expect(() => createRuntimeCollectionMutationQueue({ ...common, checkpoint: { ...checkpoint, entries: [{ ...checkpoint.entries[0]!, command: { id: "a", partition: "" }, partition: undefined }] } as never })).toThrow("partition key must not be empty");
    base.collection.dispose();
  });

  it("compacts atomically, preserves dependencies, and rolls back persistence or partition violations", async () => {
    const compact = vi.fn(({ items, retained, incoming }: { items: readonly Item[]; retained: Command; incoming: Command }) => ({
      command: { ...retained, value: (retained.value ?? 0) + (incoming.value ?? 0) },
      items: items.map((item) => item.id === retained.id ? { ...item, value: (retained.value ?? 0) + (incoming.value ?? 0) } : item),
    }));
    const h = await harness({ compaction: { key: (command) => command.id, compact } });
    const first = await h.queue.enqueue({ id: "a", value: 1 });
    const same = await h.queue.enqueue({ id: "a", value: 2 });
    expect(same).toBe(first);
    expect(h.queue.entries).toMatchObject([{ id: first.id, command: { value: 3 }, compactedCount: 2 }]);
    expect(h.collection.read().items).toEqual([{ id: "a", value: 3 }]);
    h.failNextWrite(new Error("compact persist"));
    await expect(h.queue.enqueue({ id: "a", value: 4 })).rejects.toThrow("compact persist");
    expect(h.queue.entries[0]).toMatchObject({ command: { value: 3 }, compactedCount: 2 });
    expect(h.collection.read().items).toEqual([{ id: "a", value: 3 }]);

    const noCompact = await harness({ compaction: { key: () => undefined, compact: () => undefined } });
    await noCompact.queue.enqueue({ id: "a" });
    await noCompact.queue.enqueue({ id: "a" });
    expect(noCompact.queue.entries).toHaveLength(2);

    const partitioned = await harness({
      batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 1 },
      compaction: { key: (command) => command.id, compact: ({ items, incoming }) => ({ command: { ...incoming, partition: "changed" }, items }) },
    });
    await partitioned.queue.enqueue({ id: "a", partition: "p" });
    await expect(partitioned.queue.enqueue({ id: "a", partition: "p" })).rejects.toThrow("Compaction changed partition");
  });

  it("schedules retries, re-arms early callbacks, restores failed persistence, and dead-letters dependency closures", async () => {
    let now = 100;
    const registrations: Array<{ request: RuntimeCollectionMutationRetryRequest; fire: () => Promise<void>; cancelled: boolean }> = [];
    const scheduler = { schedule: (request: RuntimeCollectionMutationRetryRequest, fire: () => Promise<void>) => {
      const registration = { request, fire, cancelled: false };
      registrations.push(registration);
      return { cancel() { registration.cancelled = true; } };
    } };
    const h = await harness({
      clock: () => now,
      execute: async () => { throw new Error("offline server"); },
      retryPolicy: { maxAttempts: 2, delayMs: ({ attempt }) => attempt * 10, scheduler },
    });
    const first = await h.queue.enqueue({ id: "a" });
    await h.queue.enqueue({ id: "b" }, { dependsOn: [first.id] });
    h.connectivity.set("online");
    await h.queue.flush();
    expect(h.queue.entries[0]).toMatchObject({ attempts: 1, retryAt: 110 });
    expect(registrations[0]!.request).toEqual({ collectionId: "mutation-numeric", mutationId: first.id, runAt: 110 });
    now = 105;
    await registrations[0]!.fire();
    expect(registrations).toHaveLength(2);
    h.connectivity.set("offline");
    now = 110;
    await registrations[1]!.fire();
    expect(h.queue.entries[0]!.retryAt).toBe(110);
    h.connectivity.set("online");
    h.failNextWrite(new Error("retry clear persist"));
    await registrations.at(-1)!.fire();
    expect(h.queue.entries[0]!.retryAt).toBe(110);
    expect(h.queue.snapshot).toMatchObject({ failedMutationId: first.id, failureKind: "retryable" });
    await h.queue.retry(first.id);
    expect(h.queue.deadLetters).toMatchObject([
      { entry: { id: first.id, attempts: 2 }, reason: "retry-exhausted", message: "offline server" },
      { entry: { id: "m2" }, reason: "dependency-failed", message: `Dependency ${first.id} failed` },
    ]);
    expect(h.collection.read().items).toEqual([]);
  });

  it("restores dead-letter and commit state when persistence fails", async () => {
    const permanent = await harness({
      execute: async () => { throw new Error("permanent"); },
      failurePolicy: { classify: () => ({ kind: "permanent", message: "no" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    const entry = await permanent.queue.enqueue({ id: "a" });
    permanent.connectivity.set("online");
    permanent.failWriteOn(permanent.writeCount() + 2, new Error("dead-letter persist"));
    await expect(permanent.queue.flush()).rejects.toThrow("dead-letter persist");
    expect(permanent.queue.entries).toHaveLength(1);
    expect(permanent.queue.deadLetters).toHaveLength(0);
    expect(permanent.collection.read().items).toEqual([{ id: "a" }]);
    expect(permanent.queue.snapshot.failedMutationId).toBe(entry.id);

    const committed = await harness();
    const committedEntry = await committed.queue.enqueue({ id: "c", value: 1 });
    await committed.queue.enqueue({ id: "d" }, { dependsOn: [committedEntry.id] });
    committed.connectivity.set("online");
    committed.failWriteOn(committed.writeCount() + 2, new Error("commit persist"));
    await expect(committed.queue.flush()).rejects.toThrow("commit persist");
    expect(committed.queue.entries).toMatchObject([{ id: committedEntry.id }, { dependsOn: [committedEntry.id] }]);
    expect(committed.collection.read().items).toMatchObject([{ id: "c", value: 1 }, { id: "d" }]);
  });

  it("validates serial batch results and commits exact partial acknowledgements", async () => {
    const cases: Array<{ result: unknown; message: string }> = [
      { result: null, message: "must contain acknowledgements" },
      { result: { acknowledgements: [null] }, message: "acknowledgement is malformed" },
      { result: { acknowledgements: [{ mutationId: "unknown", result: {} }] }, message: "uniquely reference" },
      { result: { acknowledgements: [{ mutationId: "m1", result: {} }, { mutationId: "m1", result: {} }] }, message: "uniquely reference" },
      { result: { acknowledgements: [{ mutationId: "m1", result: {} }], failure: { mutationId: "m1", error: "x" } }, message: "one unacknowledged" },
    ];
    for (const testCase of cases) {
      const h = await harness({ batch: { maxSize: 1, execute: async () => testCase.result as never } });
      await h.queue.enqueue({ id: "a" });
      h.connectivity.set("online");
      await expect(h.queue.flush()).rejects.toThrow(testCase.message);
      expect(h.queue.snapshot.failureKind).toBe("permanent");
    }

    const partial = await harness({
      batch: { maxSize: 2, execute: async (requests) => ({ acknowledgements: [{ mutationId: requests[0]!.mutationId, result: { id: "a", value: 9 } }] }) },
      retryPolicy: { maxAttempts: 2, delayMs: () => 10, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await partial.queue.enqueue({ id: "a" });
    await partial.queue.enqueue({ id: "b" });
    partial.connectivity.set("online");
    await partial.queue.flush();
    expect(partial.collection.read().items).toEqual([{ id: "a", value: 9 }, { id: "b" }]);
    expect(partial.queue.entries).toMatchObject([{ command: { id: "b" }, attempts: 1, retryAt: 110 }]);
  });

  it("handles conflict overwrite/merge and dead-letter redrive/remove rollback boundaries", async () => {
    let conflict = true;
    const h = await harness({
      execute: async (command, context) => {
        if (conflict) throw new Error(`conflict-${context.resolution ?? "none"}`);
        return command;
      },
      failurePolicy: {
        classify: () => ({ kind: "conflict", conflict: { server: 7 }, message: "stale" }),
        merge: ({ items, command, conflict: current }) => ({ command: { ...command, value: current.server }, items: items.map((item) => item.id === command.id ? { ...item, value: current.server } : item) }),
      },
    });
    const first = await h.queue.enqueue({ id: "a", value: 1 });
    h.connectivity.set("online");
    await expect(h.queue.flush()).rejects.toThrow("conflict-none");
    expect(h.queue.conflict).toEqual({ mutationId: first.id, command: { id: "a", value: 1 }, conflict: { server: 7 }, message: "stale" });
    expect(h.queue.getConflict("missing")).toBeUndefined();
    conflict = false;
    h.failNextWrite(new Error("overwrite persist"));
    await expect(h.queue.overwrite(first.id)).rejects.toThrow("overwrite persist");
    expect(h.queue.entries[0]!.resolution).toBeUndefined();
    await h.queue.merge(first.id);
    expect(h.collection.read().items).toEqual([{ id: "a", value: 7 }]);
    expect(h.queue.entries).toHaveLength(0);

    const dead = await harness({
      execute: async () => { throw new Error("gone"); },
      failurePolicy: { classify: () => ({ kind: "permanent", message: "gone" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    const deadEntry = await dead.queue.enqueue({ id: "d" });
    dead.connectivity.set("online");
    await dead.queue.flush();
    dead.connectivity.set("offline");
    dead.failNextWrite(new Error("redrive persist"));
    await expect(dead.queue.redrive(deadEntry.id)).rejects.toThrow("redrive persist");
    expect(dead.queue.deadLetters).toHaveLength(1);
    await dead.queue.redrive(deadEntry.id);
    expect(dead.queue.entries).toMatchObject([{ id: deadEntry.id, attempts: 0 }]);

    await dead.queue.flush();
    dead.connectivity.set("online");
    await dead.queue.flush();
    expect(dead.queue.deadLetters).toHaveLength(1);
    dead.failNextRemove(new Error("remove persist"));
    await expect(dead.queue.removeDeadLetter(deadEntry.id)).rejects.toThrow("remove persist");
    expect(dead.queue.deadLetters).toHaveLength(1);
    await dead.queue.removeDeadLetter(deadEntry.id);
    expect(dead.queue.deadLetters).toHaveLength(0);
  });

  it("dispatches partition batches concurrently and reports isolated failures", async () => {
    const seen: string[][] = [];
    const h = await harness({
      admission: { maxPending: 10, maxPendingPerPartition: 3, fairness: "round-robin" },
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: {
        maxSize: 2,
        key: (command) => command.value === undefined ? undefined : String(command.value),
        execute: async (requests) => {
          seen.push(requests.map(({ command }) => command.partition!));
          if (requests[0]!.command.partition === "bad") throw new Error("partition failed");
          return { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) };
        },
      },
      failurePolicy: { classify: (error) => ({ kind: "conflict", conflict: { server: 1 }, message: String(error) }) },
    });
    await h.queue.enqueue({ id: "a", partition: "one", value: 1 });
    await h.queue.enqueue({ id: "b", partition: "two", value: 1 });
    await h.queue.enqueue({ id: "c", partition: "bad", value: 1 });
    h.connectivity.set("online");
    await h.queue.flush();
    expect(seen.slice(0, 2)).toEqual([["one"], ["two"]]);
    expect(h.queue.entries).toMatchObject([{ command: { partition: "bad" } }]);
    expect(h.queue.snapshot).toMatchObject({ blockedPartitions: 1, inFlightPartitions: 0, failureKind: "conflict" });
  });

  it("preserves enqueue optimism and discard state when persistence fails", async () => {
    const h = await harness({}, [{ id: "base" }]);
    h.failNextWrite(new Error("enqueue persist"));
    await expect(h.queue.enqueue({ id: "a" })).rejects.toThrow("enqueue persist");
    expect(h.queue.entries).toHaveLength(0);
    expect(h.collection.read().items).toEqual([{ id: "base" }]);

    const entry = await h.queue.enqueue({ id: "a" });
    h.connectivity.set("online");
    const primary = new Error("execution");
    const failing = await harness({ execute: async () => { throw primary; } });
    const failedEntry = await failing.queue.enqueue({ id: "x" });
    failing.connectivity.set("online");
    await expect(failing.queue.flush()).rejects.toBe(primary);
    failing.failNextRemove(new Error("discard persist"));
    await expect(failing.queue.discard(failedEntry.id)).rejects.toThrow("discard persist");
    expect(failing.queue.entries).toHaveLength(1);
    expect(failing.collection.read().items).toEqual([{ id: "x" }]);
    await failing.queue.discard(failedEntry.id);
    expect(failing.queue.entries).toHaveLength(0);
    expect(failing.collection.read().items).toEqual([]);
    expect(entry.id).toBe("m2");
  });

  it("turns malformed classifiers permanent and defends retry delay, persistence, and scheduler failures", async () => {
    const invalidClassifications: unknown[] = [{ kind: "other" }, { kind: "retryable", message: 1 }, { kind: "conflict" }];
    for (const classification of invalidClassifications) {
      const h = await harness({
        execute: async () => { throw new Error("execute"); },
        failurePolicy: { classify: () => classification as never },
        retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
      });
      await h.queue.enqueue({ id: "a" });
      h.connectivity.set("online");
      await h.queue.flush();
      expect(h.queue.deadLetters).toMatchObject([{ reason: "permanent", message: "Invalid mutation failure classification" }]);
    }

    for (const delay of [Number.NaN, -1]) {
      const h = await harness({
        execute: async () => { throw new Error("execute"); },
        retryPolicy: { maxAttempts: 2, delayMs: () => delay, scheduler: { schedule: () => ({ cancel() {} }) } },
      });
      await h.queue.enqueue({ id: "a" });
      h.connectivity.set("online");
      await expect(h.queue.flush()).rejects.toThrow("Retry delay must be non-negative");
      expect(h.queue.snapshot.failureKind).toBe("permanent");
    }

    const persist = await harness({
      execute: async () => { throw new Error("execute"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 1, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    const persisted = await persist.queue.enqueue({ id: "a" });
    persist.connectivity.set("online");
    persist.failWriteOn(persist.writeCount() + 2, new Error("retry persist"));
    await expect(persist.queue.flush()).rejects.toThrow("retry persist");
    expect(persist.queue.entries[0]).toMatchObject({ id: persisted.id, attempts: 1 });
    expect(persist.queue.entries[0]!.retryAt).toBeUndefined();
    expect(persist.queue.snapshot).toMatchObject({ failedMutationId: persisted.id, failureKind: "retryable" });

    const scheduler = await harness({
      execute: async () => { throw new Error("execute"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 1, scheduler: { schedule: () => { throw "scheduler"; } } },
    });
    await scheduler.queue.enqueue({ id: "a" });
    scheduler.connectivity.set("online");
    expect(await rejectionOf(() => scheduler.queue.flush())).toEqual({ rejected: true, reason: "scheduler" });
    expect(scheduler.queue.snapshot.failureKind).toBe("retryable");

    const retainedPermanent = await harness({
      execute: async () => { throw new Error("permanent"); },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, deadLetterPermanent: false, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await retainedPermanent.queue.enqueue({ id: "a" });
    retainedPermanent.connectivity.set("online");
    await retainedPermanent.queue.flush();
    expect(retainedPermanent.queue.entries).toHaveLength(1);
    expect(retainedPermanent.queue.deadLetters).toHaveLength(0);
    expect(retainedPermanent.queue.snapshot.failureKind).toBe("permanent");
  });

  it("covers partition launch persistence failures and partition-local malformed results", async () => {
    const execute = vi.fn(async () => ({ acknowledgements: [] }));
    const failedLaunch = await harness({
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: { maxSize: 1, execute },
    });
    await failedLaunch.queue.enqueue({ id: "a", partition: "one" });
    await failedLaunch.queue.enqueue({ id: "b", partition: "two" });
    failedLaunch.connectivity.set("online");
    failedLaunch.failNextWrite(new Error("launch persist"));
    await expect(failedLaunch.queue.flush()).rejects.toThrow("launch persist");
    expect(execute).not.toHaveBeenCalled();
    expect(failedLaunch.queue.snapshot).toMatchObject({ failureKind: "retryable", inFlightPartitions: 0 });

    const malformed = await harness({
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: { maxSize: 1, execute: async (requests) => requests[0]!.command.partition === "bad"
        ? null as never
        : { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) } },
    });
    await malformed.queue.enqueue({ id: "a", partition: "bad" });
    await malformed.queue.enqueue({ id: "b", partition: "good" });
    malformed.connectivity.set("online");
    await malformed.queue.flush();
    expect(malformed.queue.entries).toMatchObject([{ command: { partition: "bad" } }]);
    expect(malformed.queue.snapshot).toMatchObject({ blockedPartitions: 1, failureKind: "permanent" });
  });

  it("enforces conflict operation preconditions and restores failed merges", async () => {
    const noMerge = await harness({
      execute: async () => { throw new Error("conflict"); },
      failurePolicy: { classify: () => ({ kind: "conflict", conflict: { server: 2 } }) },
    });
    const entry = await noMerge.queue.enqueue({ id: "a", partition: "p" });
    noMerge.connectivity.set("online");
    await expect(noMerge.queue.flush()).rejects.toThrow("conflict");
    await expect(noMerge.queue.retry(entry.id)).rejects.toThrow("Cannot retry conflict");
    await expect(noMerge.queue.merge(entry.id)).rejects.toThrow("No conflict merge policy");
    await expect(noMerge.queue.overwrite("missing")).rejects.toThrow("Only the conflicting head");
    await expect(noMerge.queue.merge("missing")).rejects.toThrow("Only the conflicting head");

    const partitioned = await harness({
      execute: async () => { throw new Error("conflict"); },
      batch: { maxSize: 1, execute: async () => { throw new Error("conflict"); } },
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 1 },
      failurePolicy: {
        classify: () => ({ kind: "conflict", conflict: { server: 2 } }),
        merge: ({ items, command }) => ({ items, command: { ...command, partition: "changed" } }),
      },
    });
    const partitionedEntry = await partitioned.queue.enqueue({ id: "a", partition: "p" });
    partitioned.connectivity.set("online");
    await partitioned.queue.flush();
    await expect(partitioned.queue.merge(partitionedEntry.id)).rejects.toThrow("Conflict merge changed partition");

    const rollback = await harness({
      execute: async () => { throw new Error("conflict"); },
      failurePolicy: {
        classify: () => ({ kind: "conflict", conflict: { server: 2 } }),
        merge: ({ items, command }) => ({ items: items.map((item) => ({ ...item, value: 2 })), command: { ...command, value: 2 } }),
      },
    });
    const rollbackEntry = await rollback.queue.enqueue({ id: "a", value: 1 });
    rollback.connectivity.set("online");
    await expect(rollback.queue.flush()).rejects.toThrow("conflict");
    rollback.failNextWrite(new Error("merge persist"));
    await expect(rollback.queue.merge(rollbackEntry.id)).rejects.toThrow("merge persist");
    expect(rollback.queue.entries[0]).toMatchObject({ command: { value: 1 } });
    expect(rollback.collection.read().items).toEqual([{ id: "a", value: 1 }]);
    expect(rollback.queue.conflict).toBeDefined();
  });

  it("enforces dead-letter dependency, admission, partition, and missing-id boundaries", async () => {
    const base = await harness();
    const checkpoint = {
      schemaVersion: 1 as const, collectionId: "mutation-numeric", savedAt: 1, entries: [],
      deadLetters: [
        { entry: { id: "d1", command: { id: "d1", partition: "p" }, enqueuedAt: 1, attempts: 1, dependsOn: ["d2"] }, reason: "dependency-failed" as const, failedAt: 2 },
        { entry: { id: "d2", command: { id: "d2", partition: "p" }, enqueuedAt: 1, attempts: 1 }, reason: "permanent" as const, failedAt: 2 },
      ],
    };
    const queue = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command }, checkpoint, autoReplay: false,
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
    });
    await expect(queue.redrive("missing")).rejects.toThrow("Unknown dead letter");
    await expect(queue.removeDeadLetter("missing")).rejects.toThrow("Unknown dead letter");
    await expect(queue.redrive("d1")).rejects.toThrow("unresolved dependencies");
    await queue.removeDeadLetter("d2");
    await queue.redrive("d1");
    expect(queue.entries).toMatchObject([{ id: "d1" }]);
    expect(queue.entries[0]).not.toHaveProperty("dependsOn");

    const invalidPartition = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command },
      checkpoint: { ...checkpoint, deadLetters: [{ ...checkpoint.deadLetters[1]!, entry: { ...checkpoint.deadLetters[1]!.entry, partition: undefined, command: { id: "d2", partition: "" } } }] } as never,
      autoReplay: false, batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 1 },
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
    });
    await expect(invalidPartition.redrive("d2")).rejects.toThrow("partition key must not be empty");
  });

  it("covers default ids, causal compaction guards, scheduled replay, and mutable-graph defense", async () => {
    const base = await harness();
    const defaultIdQueue = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command },
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
      clock: () => 123, autoReplay: false,
    });
    await expect(defaultIdQueue.enqueue({ id: "generated" })).resolves.toMatchObject({ id: expect.stringMatching(/^123-/) });

    const causal = await harness({ compaction: { key: (command) => command.id, compact: ({ items, incoming }) => ({ items, command: incoming }) } });
    const a = await causal.queue.enqueue({ id: "a" });
    const b = await causal.queue.enqueue({ id: "b" }, { dependsOn: [a.id] });
    await causal.queue.enqueue({ id: "a", value: 2 }, { dependsOn: [b.id] });
    expect(causal.queue.entries).toHaveLength(3);

    const scheduled: Array<() => Promise<void>> = [];
    const checkpoint = { schemaVersion: 1 as const, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "scheduled", command: { id: "scheduled" }, enqueuedAt: 1, attempts: 1, retryAt: 200 }] };
    const restored = await harness({
      checkpoint, reapplyCheckpoint: false, autoReplay: true,
      retryPolicy: { maxAttempts: 2, delayMs: () => 1, scheduler: { schedule: (_request, fire) => { scheduled.push(fire); return { cancel() {} }; } } },
    });
    restored.connectivity.set("online");
    await Promise.resolve();
    expect(scheduled).toHaveLength(1);
    restored.queue.pauseAdmission();
    await restored.queue.pauseReplay();
    restored.queue.resume();
    expect(scheduled.length).toBeGreaterThanOrEqual(2);

    const corrupted = await harness();
    const corruptEntry = await corrupted.queue.enqueue({ id: "cycle" });
    (corruptEntry as unknown as { dependsOn?: readonly string[] }).dependsOn = [corruptEntry.id];
    corrupted.connectivity.set("online");
    await expect(corrupted.queue.flush()).rejects.toThrow("No causally runnable mutation");
  });

  it("covers serial batch throw, explicit failure, partial dependency, and commit persistence paths", async () => {
    const thrown = new Error("batch execute");
    const noRetry = await harness({ batch: { maxSize: 1, execute: async () => { throw thrown; } } });
    await noRetry.queue.enqueue({ id: "a" });
    noRetry.connectivity.set("online");
    await expect(noRetry.queue.flush()).rejects.toBe(thrown);

    const retry = await harness({
      batch: { maxSize: 1, execute: async () => { throw thrown; } },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await retry.queue.enqueue({ id: "a" });
    retry.connectivity.set("online");
    await retry.queue.flush();
    expect(retry.queue.entries[0]!.retryAt).toBe(105);

    const explicit = await harness({ batch: { maxSize: 2, execute: async (requests) => ({ acknowledgements: [], failure: { mutationId: requests[0]!.mutationId, error: thrown } }) } });
    await explicit.queue.enqueue({ id: "a" });
    explicit.connectivity.set("online");
    await expect(explicit.queue.flush()).rejects.toBe(thrown);

    let call = 0;
    const dependency = await harness({
      batch: { maxSize: 2, execute: async (requests) => {
        call += 1;
        if (call === 1) return {
          acknowledgements: [{ mutationId: requests[0]!.mutationId, result: requests[0]!.command }],
          failure: { mutationId: requests[1]!.mutationId, error: thrown },
        };
        return { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) };
      } },
    });
    const a = await dependency.queue.enqueue({ id: "a" });
    const c = await dependency.queue.enqueue({ id: "c" });
    await dependency.queue.enqueue({ id: "b" }, { dependsOn: [a.id, c.id] });
    dependency.connectivity.set("online");
    await expect(dependency.queue.flush()).rejects.toBe(thrown);
    expect(dependency.queue.entries).toMatchObject([{ id: c.id }, { command: { id: "b" }, dependsOn: [c.id] }]);

    const persist = await harness({ batch: { maxSize: 1, execute: async (requests) => ({ acknowledgements: [{ mutationId: requests[0]!.mutationId, result: requests[0]!.command }] }) } });
    await persist.queue.enqueue({ id: "a" });
    persist.connectivity.set("online");
    persist.failNextRemove(new Error("ack persist"));
    await expect(persist.queue.flush()).rejects.toThrow("ack persist");
    expect(persist.queue.entries).toHaveLength(1);

    const noCommit = await harness({ policy: { apply: (items, command) => [...items, command] } });
    await noCommit.queue.enqueue({ id: "a" });
    noCommit.connectivity.set("online");
    await noCommit.queue.flush();
    expect(noCommit.queue.entries).toHaveLength(0);
    expect(noCommit.collection.read().items).toEqual([{ id: "a" }]);
  });

  it("restores manual retry state and exercises automatic scheduling and enqueue identity guards", async () => {
    const fires: Array<() => Promise<void>> = [];
    const retry = await harness({
      execute: async () => { throw new Error("retry"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: (_request, fire) => { fires.push(fire); return { cancel() {} }; } } },
    });
    const entry = await retry.queue.enqueue({ id: "a" });
    retry.connectivity.set("online");
    await retry.queue.flush();
    retry.failNextWrite(new Error("manual retry persist"));
    await expect(retry.queue.retry(entry.id)).rejects.toThrow("manual retry persist");
    expect(retry.queue.entries[0]!.retryAt).toBe(105);
    expect(fires).toHaveLength(2);

    const auto = await harness({ autoReplay: true });
    auto.connectivity.set("online");
    await auto.queue.enqueue({ id: "auto" });
    await Promise.resolve();
    await auto.queue.flush();
    expect(auto.queue.entries).toHaveLength(0);

    const ids = await harness({ id: () => "same" });
    await ids.queue.enqueue({ id: "a" });
    await expect(ids.queue.enqueue({ id: "b" })).rejects.toThrow("Duplicate mutation id same");
    const emptyPartition = await harness({
      batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: () => "", maxConcurrent: 1 },
    });
    await expect(emptyPartition.queue.enqueue({ id: "a" })).rejects.toThrow("partition key must not be empty");
  });

  it("keeps lifecycle transitions deterministic while work is in flight", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const h = await harness({ execute: async (command) => { await gate; return command; } });
    await h.queue.enqueue({ id: "a" });
    h.connectivity.set("online");
    const flushing = h.queue.flush();
    const pausing = h.queue.pauseReplay();
    expect(h.queue.mode).toBe("replay-paused");
    release();
    await Promise.all([flushing, pausing]);
    expect(h.queue.entries).toHaveLength(0);
    h.queue.resume();
    const drains = [h.queue.drain(), h.queue.drain()];
    expect(h.queue.mode).toBe("draining");
    const pauseWhileDraining = h.queue.pauseReplay();
    expect(() => h.queue.resume()).toThrow("cannot resume while draining");
    await expect(pauseWhileDraining).rejects.toThrow("is draining");
    await h.queue.enterMaintenance();
    expect(await drains[0]).toEqual(await drains[1]);
    expect(h.queue.mode).toBe("maintenance");
  });

  it("closes remaining failure-settlement and serial persistence alternatives", async () => {
    const noRollback = await harness({
      policy: { apply: (items, command) => [...items, command] },
      execute: async () => { throw new Error("permanent"); },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await noRollback.queue.enqueue({ id: "a" });
    noRollback.connectivity.set("online");
    await noRollback.queue.flush();
    expect(noRollback.queue.deadLetters).toMatchObject([{ reason: "permanent" }]);
    expect(noRollback.queue.deadLetters[0]).not.toHaveProperty("message");

    const classifierThrows = await harness({
      execute: async () => { throw new Error("execute"); },
      failurePolicy: { classify: () => { throw "classifier string"; } },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await classifierThrows.queue.enqueue({ id: "a" });
    classifierThrows.connectivity.set("online");
    await classifierThrows.queue.flush();
    expect(classifierThrows.queue.deadLetters).toMatchObject([{ reason: "permanent", message: "classifier string" }]);

    const rollbackThrows = await harness({
      policy: { apply: (items, command) => [...items, command], rollback: () => { throw "rollback string"; } },
      execute: async () => { throw new Error("execute"); },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await rollbackThrows.queue.enqueue({ id: "a" });
    rollbackThrows.connectivity.set("online");
    expect(await rejectionOf(() => rollbackThrows.queue.flush())).toEqual({ rejected: true, reason: "rollback string" });
    expect(rollbackThrows.queue.snapshot).toMatchObject({ failureKind: "permanent" });

    const noRunnable = await harness({ batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) } });
    const stuck = await noRunnable.queue.enqueue({ id: "stuck" });
    (stuck as unknown as { dependsOn?: readonly string[] }).dependsOn = [stuck.id];
    noRunnable.connectivity.set("online");
    await expect(noRunnable.queue.flush()).rejects.toThrow("No causally runnable mutation");

    const batchPersist = await harness({ batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) } });
    await batchPersist.queue.enqueue({ id: "a" });
    batchPersist.connectivity.set("online");
    batchPersist.failNextWrite(new Error("batch attempt persist"));
    await expect(batchPersist.queue.flush()).rejects.toThrow("batch attempt persist");
    expect(batchPersist.queue.snapshot.failureKind).toBe("retryable");

    const directPersist = await harness();
    await directPersist.queue.enqueue({ id: "a" });
    directPersist.connectivity.set("online");
    directPersist.failNextWrite(new Error("direct attempt persist"));
    await expect(directPersist.queue.flush()).rejects.toThrow("direct attempt persist");
    expect(directPersist.queue.snapshot.failureKind).toBe("retryable");
  });

  it("covers explicit batch stop/continue and nonbatch partial dependency restoration", async () => {
    const explicitRetry = await harness({
      batch: { maxSize: 1, execute: async (requests) => ({ acknowledgements: [], failure: { mutationId: requests[0]!.mutationId, error: new Error("retry") } }) },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await explicitRetry.queue.enqueue({ id: "a" });
    explicitRetry.connectivity.set("online");
    await explicitRetry.queue.flush();
    expect(explicitRetry.queue.entries[0]!.retryAt).toBe(105);

    const explicitPermanent = await harness({
      batch: { maxSize: 1, execute: async (requests) => ({ acknowledgements: [], failure: { mutationId: requests[0]!.mutationId, error: new Error("permanent") } }) },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await explicitPermanent.queue.enqueue({ id: "a" });
    explicitPermanent.connectivity.set("online");
    await explicitPermanent.queue.flush();
    expect(explicitPermanent.queue.deadLetters).toHaveLength(1);

    const directDependencies = await harness({ execute: async (command) => {
      if (command.id === "c") throw new Error("stop after first");
      return command;
    } });
    const a = await directDependencies.queue.enqueue({ id: "a" });
    const c = await directDependencies.queue.enqueue({ id: "c" });
    await directDependencies.queue.enqueue({ id: "b" }, { dependsOn: [a.id, c.id] });
    directDependencies.connectivity.set("online");
    await expect(directDependencies.queue.flush()).rejects.toThrow("stop after first");
    expect(directDependencies.queue.entries).toMatchObject([{ id: c.id }, { command: { id: "b" }, dependsOn: [c.id] }]);
  });

  it("restores scheduled retry on discard failure and covers redrive active-dependency/partition scheduling", async () => {
    let schedules = 0;
    const retry = await harness({
      execute: async () => { throw new Error("retry"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: () => { schedules += 1; return { cancel() {} }; } } },
    });
    const failed = await retry.queue.enqueue({ id: "a" });
    retry.connectivity.set("online");
    await retry.queue.flush();
    retry.failNextRemove(new Error("discard remove"));
    await expect(retry.queue.discard(failed.id)).rejects.toThrow("discard remove");
    expect(retry.queue.entries[0]!.retryAt).toBe(105);
    expect(schedules).toBe(2);

    const base = await harness();
    const checkpoint = {
      schemaVersion: 1 as const, collectionId: "mutation-numeric", savedAt: 1,
      entries: [{ id: "active", command: { id: "active", partition: "p" }, enqueuedAt: 1, attempts: 0, partition: "p" }],
      deadLetters: [{ entry: { id: "dead", command: { id: "dead", partition: "p" }, enqueuedAt: 1, attempts: 1, dependsOn: ["active"] }, reason: "dependency-failed" as const, failedAt: 2 }],
    };
    const queue = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command }, checkpoint,
      batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 1 },
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
      autoReplay: true,
    });
    base.connectivity.set("online");
    await queue.redrive("dead");
    expect(queue.entries.find((entry) => entry.id === "dead")).toMatchObject({ partition: "p", dependsOn: ["active"] });
    await Promise.resolve();
    queue.dispose();
  });

  it("restores existing resolution fields and preserves primary retry persistence errors when rearming throws", async () => {
    let scheduleCall = 0;
    const retry = await harness({
      execute: async () => { throw new Error("retry"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: () => {
        scheduleCall += 1;
        if (scheduleCall === 2) throw new Error("secondary scheduler");
        return { cancel() {} };
      } },
      },
    });
    const retryEntry = await retry.queue.enqueue({ id: "a" });
    retry.connectivity.set("online");
    await retry.queue.flush();
    const primary = new Error("primary retry persist");
    retry.failNextWrite(primary);
    await expect(retry.queue.retry(retryEntry.id)).rejects.toBe(primary);
    expect(retry.queue.entries[0]!.retryAt).toBe(105);

    const mergeRollback = await harness({
      execute: async () => { throw new Error("conflict"); },
      failurePolicy: {
        classify: () => ({ kind: "conflict", conflict: { server: 3 } }),
        merge: ({ items, command }) => ({ items, command: { ...command, value: 3 } }),
      },
    });
    const entry = await mergeRollback.queue.enqueue({ id: "a", value: 1 });
    mergeRollback.connectivity.set("online");
    await expect(mergeRollback.queue.flush()).rejects.toThrow("conflict");
    await expect(mergeRollback.queue.overwrite(entry.id)).rejects.toThrow("conflict");
    expect(mergeRollback.queue.entries[0]!.resolution).toBe("overwrite");
    mergeRollback.failNextWrite(new Error("merge persist"));
    await expect(mergeRollback.queue.merge(entry.id)).rejects.toThrow("merge persist");
    expect(mergeRollback.queue.entries[0]!.resolution).toBe("overwrite");
  });

  it("covers restored retry heads, no-conflict lookup, absent rollback discard, and duplicate redrive defense", async () => {
    const restored = await harness({
      checkpoint: { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "retry", command: { id: "retry" }, enqueuedAt: 1, attempts: 1, retryAt: 200 }] },
      reapplyCheckpoint: false,
      retryPolicy: { maxAttempts: 2, delayMs: () => 1, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    expect(restored.queue.getConflict("retry")).toBeUndefined();
    await restored.queue.retry();
    expect(restored.queue.entries[0]!.retryAt).toBeUndefined();

    const discard = await harness({
      policy: { apply: (items, command) => [...items, command] },
      execute: async () => { throw new Error("stop"); },
    });
    const failed = await discard.queue.enqueue({ id: "a" });
    discard.connectivity.set("online");
    await expect(discard.queue.flush()).rejects.toThrow("stop");
    await discard.queue.discard(failed.id);
    expect(discard.collection.read().items).toEqual([{ id: "a" }]);

    const base = await harness();
    const duplicate = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command }, autoReplay: false,
      checkpoint: { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "active", command: { id: "active" }, enqueuedAt: 1, attempts: 0 }], deadLetters: [{ entry: { id: "dead", command: { id: "dead" }, enqueuedAt: 1, attempts: 1 }, reason: "permanent", failedAt: 2 }] },
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
    });
    (duplicate.entries[0] as { id: string }).id = "dead";
    await expect(duplicate.redrive("dead")).rejects.toThrow("Duplicate mutation id dead");
  });

  it("covers batch permanent continuation, partition malformed continuation, and compaction dependency restoration", async () => {
    const serialPermanent = await harness({
      batch: { maxSize: 1, execute: async () => { throw new Error("permanent"); } },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await serialPermanent.queue.enqueue({ id: "a" });
    serialPermanent.connectivity.set("online");
    await serialPermanent.queue.flush();
    expect(serialPermanent.queue.deadLetters).toHaveLength(1);

    const partitionMalformed = await harness({
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: { maxSize: 1, execute: async (requests) => requests[0]!.command.partition === "bad"
        ? { acknowledgements: [null as never] }
        : { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) } },
    });
    await partitionMalformed.queue.enqueue({ id: "a", partition: "bad" });
    await partitionMalformed.queue.enqueue({ id: "b", partition: "good" });
    partitionMalformed.connectivity.set("online");
    await partitionMalformed.queue.flush();
    expect(partitionMalformed.queue.entries).toMatchObject([{ command: { partition: "bad" } }]);

    const compact = await harness({ compaction: { key: (command) => command.value === undefined ? command.id : "compact", compact: ({ items, incoming }) => ({ items, command: incoming }) } });
    const dependency = await compact.queue.enqueue({ id: "dependency" });
    await compact.queue.enqueue({ id: "retained", value: 1 }, { dependsOn: [dependency.id] });
    compact.failNextWrite(new Error("compact dependencies"));
    await expect(compact.queue.enqueue({ id: "incoming", value: 2 })).rejects.toThrow("compact dependencies");
    expect(compact.queue.entries[1]).toMatchObject({ dependsOn: [dependency.id] });
    expect(compact.queue.entries[1]).not.toHaveProperty("compactedCount");
  });

  it("waits for active drains in maintenance and records Error rollback settlement", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const h = await harness({ execute: async (command) => { await gate; return command; } });
    await h.queue.enqueue({ id: "a" });
    h.connectivity.set("online");
    void h.queue.flush();
    const drain = h.queue.drain();
    const maintenance = h.queue.enterMaintenance();
    release();
    await Promise.all([drain, maintenance]);
    expect(h.queue.mode).toBe("maintenance");

    const rollbackError = await harness({
      policy: { apply: (items, command) => [...items, command], rollback: () => { throw new Error("rollback error"); } },
      execute: async () => { throw new Error("execute"); },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await rollbackError.queue.enqueue({ id: "a" });
    rollbackError.connectivity.set("online");
    await expect(rollbackError.queue.flush()).rejects.toThrow("rollback error");
    expect(rollbackError.queue.snapshot.failureKind).toBe("permanent");
  });

  it("closes batch-key, retry-head, admission, and transitive compaction branch alternatives", async () => {
    const admission = await harness({ admission: { maxPending: 2 } });
    expect(admission.queue.snapshot).toMatchObject({ admissionAvailable: 2, saturatedPartitions: 0 });

    const head = await harness();
    const first = await head.queue.enqueue({ id: "a" });
    await head.queue.retry();
    expect(head.queue.entries[0]!.id).toBe(first.id);

    const undefinedKey = await harness({ batch: { maxSize: 2, key: () => undefined, execute: async (requests) => ({ acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) }) } });
    await undefinedKey.queue.enqueue({ id: "a" });
    await undefinedKey.queue.enqueue({ id: "b" });
    undefinedKey.connectivity.set("online");
    await undefinedKey.queue.flush();
    expect(undefinedKey.queue.entries).toHaveLength(0);

    const causal = await harness({ compaction: {
      key: (command) => command.id === "a" ? "compact" : undefined,
      compact: ({ items, incoming }) => ({ items, command: incoming }),
    } });
    const a = await causal.queue.enqueue({ id: "a" });
    const x = await causal.queue.enqueue({ id: "x" });
    const b = await causal.queue.enqueue({ id: "b" }, { dependsOn: [x.id] });
    const c = await causal.queue.enqueue({ id: "c" }, { dependsOn: [x.id] });
    const d = await causal.queue.enqueue({ id: "d" }, { dependsOn: [b.id, c.id] });
    const compacted = await causal.queue.enqueue({ id: "a", value: 2 }, { dependsOn: [d.id] });
    expect(compacted.id).toBe(a.id);
    expect(compacted.dependsOn).toEqual([d.id]);
  });

  it("ignores stale retry callbacks after pause or removal", async () => {
    const fires: Array<() => Promise<void>> = [];
    const make = () => harness({
      execute: async () => { throw new Error("retry"); },
      retryPolicy: { maxAttempts: 2, delayMs: () => 5, scheduler: { schedule: (_request, fire) => { fires.push(fire); return { cancel() {} }; } } },
    });
    const paused = await make();
    await paused.queue.enqueue({ id: "a" });
    paused.connectivity.set("online");
    await paused.queue.flush();
    await paused.queue.pauseReplay();
    await fires[0]!();
    expect(paused.queue.entries[0]!.retryAt).toBe(105);

    fires.length = 0;
    const removed = await make();
    const entry = await removed.queue.enqueue({ id: "a" });
    removed.connectivity.set("online");
    await removed.queue.flush();
    removed.connectivity.set("offline");
    await removed.queue.discard(entry.id);
    await fires[0]!();
    expect(removed.queue.entries).toHaveLength(0);
  });

  it("continues partition replay for permanent execution and malformed explicit failures while isolating conflicts", async () => {
    const permanent = await harness({
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: { maxSize: 1, execute: async (requests) => {
        if (requests[0]!.command.partition === "bad") throw new Error("permanent");
        return { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) };
      } },
      failurePolicy: { classify: () => ({ kind: "permanent" }) },
      retryPolicy: { maxAttempts: 1, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } },
    });
    await permanent.queue.enqueue({ id: "a", partition: "bad" });
    await permanent.queue.enqueue({ id: "b", partition: "good" });
    permanent.connectivity.set("online");
    await permanent.queue.flush();
    expect(permanent.queue.entries).toHaveLength(0);
    expect(permanent.queue.deadLetters).toHaveLength(1);

    for (const kind of ["malformed", "conflict"] as const) {
      const h = await harness({
        partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
        batch: { maxSize: 1, execute: async (requests) => requests[0]!.command.partition === "bad"
          ? kind === "malformed"
            ? { acknowledgements: [], failure: { mutationId: "missing", error: new Error("bad") } }
            : { acknowledgements: [], failure: { mutationId: requests[0]!.mutationId, error: new Error("conflict") } }
          : { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) } },
        ...(kind === "conflict" ? { failurePolicy: { classify: () => ({ kind: "conflict" as const, conflict: { server: 1 } }) } } : {}),
      });
      await h.queue.enqueue({ id: "a", partition: "bad" });
      await h.queue.enqueue({ id: "b", partition: "good" });
      h.connectivity.set("online");
      await h.queue.flush();
      expect(h.queue.entries).toMatchObject([{ command: { partition: "bad" } }]);
    }
  });

  it("schedules independent work after discard and restores an existing overwrite resolution", async () => {
    const partitioned = await harness({
      partition: { key: (command) => command.partition ?? "", maxConcurrent: 2 },
      batch: { maxSize: 1, execute: async (requests) => {
        if (requests[0]!.command.partition === "bad") throw new Error("conflict");
        return { acknowledgements: requests.map((request) => ({ mutationId: request.mutationId, result: request.command })) };
      } },
      failurePolicy: { classify: () => ({ kind: "conflict", conflict: { server: 1 } }) },
      autoReplay: true,
    });
    const bad = await partitioned.queue.enqueue({ id: "a", partition: "bad" });
    await partitioned.queue.enqueue({ id: "b", partition: "good" });
    partitioned.connectivity.set("online");
    await partitioned.queue.flush();
    await partitioned.queue.discard(bad.id);
    await Promise.resolve();
    await partitioned.queue.flush();
    expect(partitioned.queue.entries).toHaveLength(0);

    const overwrite = await harness({
      execute: async () => { throw new Error("conflict"); },
      failurePolicy: { classify: () => ({ kind: "conflict", conflict: { server: 1 } }) },
    });
    const entry = await overwrite.queue.enqueue({ id: "a" });
    overwrite.connectivity.set("online");
    await expect(overwrite.queue.flush()).rejects.toThrow("conflict");
    await expect(overwrite.queue.overwrite(entry.id)).rejects.toThrow("conflict");
    overwrite.failNextWrite(new Error("overwrite persist"));
    await expect(overwrite.queue.overwrite(entry.id)).rejects.toThrow("overwrite persist");
    expect(overwrite.queue.entries[0]!.resolution).toBe("overwrite");
  });

  it("forwards restored resolutions into batches and keeps autoReplay-false resume inert", async () => {
    const requests: unknown[] = [];
    const restored = await harness({
      checkpoint: { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "resolved", command: { id: "resolved" }, enqueuedAt: 1, attempts: 0, resolution: "overwrite" }] },
      reapplyCheckpoint: false,
      batch: { maxSize: 1, execute: async (batch) => {
        requests.push(...batch);
        return { acknowledgements: batch.map((request) => ({ mutationId: request.mutationId, result: request.command })) };
      } },
    });
    restored.connectivity.set("online");
    await restored.queue.flush();
    expect(requests).toMatchObject([{ mutationId: "resolved", resolution: "overwrite" }]);

    const noAuto = await harness({ autoReplay: false });
    await noAuto.queue.enqueue({ id: "a" });
    noAuto.queue.pauseAdmission();
    await noAuto.queue.pauseReplay();
    noAuto.connectivity.set("online");
    noAuto.queue.resume();
    await Promise.resolve();
    expect(noAuto.queue.entries).toHaveLength(1);

    const base = await harness();
    base.connectivity.set("online");
    const noRetryPolicy = createRuntimeCollectionMutationQueue({
      collection: base.collection, connectivity: base.connectivity, persistence: base.persistence,
      codec: { encode: (x: Command) => x, decode: (x: unknown) => x as Command },
      checkpoint: { schemaVersion: 1, collectionId: "mutation-numeric", savedAt: 1, entries: [{ id: "retry", command: { id: "retry" }, enqueuedAt: 1, attempts: 1, retryAt: 200 }] },
      policy: { apply: (items, command) => [...items, command] }, execute: async (command) => command,
    });
    await Promise.resolve();
    expect(noRetryPolicy.entries[0]!.retryAt).toBe(200);
    noRetryPolicy.dispose();
  });

  it("schedules a surviving serial mutation after discard and waits for pending conflict flushes", async () => {
    const serial = await harness({ execute: async (command) => {
      if (command.id === "bad") throw new Error("bad");
      return command;
    }, autoReplay: true });
    const bad = await serial.queue.enqueue({ id: "bad" });
    await serial.queue.enqueue({ id: "good" });
    serial.connectivity.set("online");
    await expect(serial.queue.flush()).rejects.toThrow("bad");
    await serial.queue.discard(bad.id);
    await Promise.resolve();
    await serial.queue.flush();
    expect(serial.queue.entries).toHaveLength(0);

    for (const operation of ["overwrite", "merge"] as const) {
      let rejectExecution!: (error: unknown) => void;
      const execution = new Promise<Command>((_resolve, reject) => { rejectExecution = reject; });
      const h = await harness({
        batch: { maxSize: 1, execute: async () => execution.then(() => ({ acknowledgements: [] })) },
        failurePolicy: {
          classify: () => ({ kind: "conflict", conflict: { server: 1 } }),
          merge: ({ items, command }) => ({ items, command }),
        },
      });
      const entry = await h.queue.enqueue({ id: operation });
      h.connectivity.set("online");
      const flushing = h.queue.flush();
      const resolving = h.queue[operation](entry.id);
      rejectExecution(new Error("conflict"));
      await expect(flushing).rejects.toThrow("conflict");
      await expect(resolving).rejects.toThrow("conflict");
    }
  });
});
