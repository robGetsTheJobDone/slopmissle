import { describe, expect, it, vi } from "vitest";
import {
  createRuntimeActionStateStore,
  createRuntimeCancellationSource,
  createRuntimeCollectionMutationQueue,
  createRuntimeEventPump,
  createRuntimeMutableConnectivitySource,
  createRuntimeMutableReactiveValue,
  createRuntimePaginatedCollection,
  createRuntimeQueryCache,
  createRuntimeReactiveViewModel,
  type RuntimeCollectionMutationRetryRequest,
} from "@slopmissle/runtime";

describe("runtime observer and retry liveness repairs", () => {
  it("isolates broadcasts so one observer cannot suppress later delivery or cleanup", () => {
    const reactive = createRuntimeMutableReactiveValue(0);
    const reactiveLater = vi.fn();
    reactive.subscribe(() => { throw new Error("reactive observer"); });
    reactive.subscribe(reactiveLater);
    expect(() => reactive.set(1)).not.toThrow();
    expect(reactiveLater).toHaveBeenCalledOnce();

    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const connectivityLater = vi.fn();
    connectivity.subscribe(() => { throw new Error("connectivity observer"); });
    connectivity.subscribe(connectivityLater);
    expect(() => connectivity.set("online")).not.toThrow();
    expect(connectivityLater).toHaveBeenCalledWith("online");

    const cancellation = createRuntimeCancellationSource();
    const cancellationLater = vi.fn();
    cancellation.signal.subscribe(() => { throw new Error("cancellation observer"); });
    cancellation.signal.subscribe(cancellationLater);
    expect(() => cancellation.cancel("stop")).not.toThrow();
    expect(cancellationLater).toHaveBeenCalledWith("stop");
    const afterCancellation = vi.fn();
    cancellation.signal.subscribe(afterCancellation);
    expect(afterCancellation).toHaveBeenCalledWith("stop");
  });

  it("removes subscriptions whose initial delivery throws", async () => {
    const initialFailure = new Error("initial observer");

    const cache = createRuntimeQueryCache();
    const cacheListener = vi.fn(() => { throw initialFailure; });
    expect(() => cache.subscribe("Read", {}, cacheListener)).toThrow(initialFailure);
    await cache.read("Read", {}, async () => 1);
    expect(cacheListener).toHaveBeenCalledOnce();

    const actions = createRuntimeActionStateStore();
    const actionListener = vi.fn(() => { throw initialFailure; });
    expect(() => actions.subscribe("Save", {}, actionListener)).toThrow(initialFailure);
    actions.begin("Save", {}).succeed(1);
    expect(actionListener).toHaveBeenCalledOnce();

    const pump = createRuntimeEventPump({ open: async function* () {} }, ["Changed"], async () => {}, { maxReconnectAttempts: 0 });
    const pumpListener = vi.fn(() => { throw initialFailure; });
    expect(() => pump.subscribe(pumpListener)).toThrow(initialFailure);
    pump.start();
    await pump.completion();
    expect(pumpListener).toHaveBeenCalledOnce();

    const root = createRuntimeMutableReactiveValue(1);
    const model = createRuntimeReactiveViewModel([], { roots: { root } });
    const modelListener = vi.fn(() => { throw initialFailure; });
    expect(() => model.subscribe(modelListener)).toThrow(initialFailure);
    root.set(2);
    expect(modelListener).toHaveBeenCalledOnce();
    model.dispose();
  });

  it("re-arms a scheduled retry when clearing its persisted retry marker fails", async () => {
    type Command = { id: string };
    let now = 100;
    let failWrite = false;
    const values = new Map<string, string>();
    const persistence = {
      read: async (key: string) => values.get(key),
      write: async (key: string, value: string) => {
        if (failWrite) {
          failWrite = false;
          throw new Error("retry marker persistence failed");
        }
        values.set(key, value);
      },
      remove: async (key: string) => { values.delete(key); },
    };
    const collection = createRuntimePaginatedCollection<Command>({
      id: "retry-review", pageSize: 10,
      load: async () => ({ items: [], pageInfo: { offset: 0, limit: 10, hasMore: false } }),
    });
    await collection.loadInitial();
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const registrations: Array<{ request: RuntimeCollectionMutationRetryRequest; fire: () => Promise<void> }> = [];
    const queue = createRuntimeCollectionMutationQueue<Command, Command, Command>({
      collection, connectivity, persistence,
      codec: { encode: (value) => value, decode: (value) => value as Command },
      policy: {
        apply: (items, command) => [...items, command],
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      execute: async () => { throw new Error("temporary execution failure"); },
      retryPolicy: {
        maxAttempts: 2, delayMs: () => 5,
        scheduler: { schedule: (request, fire) => {
          registrations.push({ request, fire });
          return { cancel() {} };
        } },
      },
      id: () => "mutation-1", clock: () => now, autoReplay: false,
    });
    const entry = await queue.enqueue({ id: "a" });
    connectivity.set("online");
    await queue.flush();
    expect(registrations).toHaveLength(1);
    expect(entry.retryAt).toBe(105);

    now = 105;
    failWrite = true;
    await expect(registrations[0]!.fire()).resolves.toBeUndefined();
    expect(entry.retryAt).toBe(105);
    expect(queue.snapshot).toMatchObject({ failedMutationId: entry.id, failureKind: "retryable" });
    expect(registrations).toHaveLength(2);
    expect(registrations[1]!.request).toEqual({ collectionId: "retry-review", mutationId: entry.id, runAt: 105 });
    queue.dispose();
    collection.dispose();
  });
});
