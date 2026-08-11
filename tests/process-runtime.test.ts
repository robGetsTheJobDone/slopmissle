import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import {
  createMemoryRuntimeProcessStore,
  createRuntimeProcessEngine,
  RuntimeWorkLeaseLostError,
  type RuntimeLeasedProcessStore,
  type RuntimeProcessOperationInvocation,
} from "@slopmissle/runtime";
import { orderFulfillmentSource } from "./fixtures/order-fulfillment-source.js";

describe("durable OrderFulfillment process runtime", () => {
  it("compiles the process and resumes a pending typed operation after restart with the same idempotency key", async () => {
    const application = compile(orderFulfillmentSource);
    const definition = application.nodes.find((node) => node.kind === "process");
    expect(definition).toMatchObject({
      name: "OrderFulfillment",
      start: "awaitingPayment",
      transitions: expect.arrayContaining([
        expect.objectContaining({ from: "paid", to: "preparing", operationId: "extern-handler.reserve-inventory" }),
      ]),
      compensations: [expect.objectContaining({ operationId: "extern-handler.reserve-inventory", compensatorId: "extern-handler.release-inventory" })],
    });

    const store = createMemoryRuntimeProcessStore();
    const attempts: RuntimeProcessOperationInvocation[] = [];
    const firstHost = createRuntimeProcessEngine(application, store, {
      dispatch(invocation) {
        attempts.push(invocation);
        if (invocation.operation === "ReserveInventory") throw new Error("host stopped during activity");
      },
    }, { now: () => Date.parse("2026-08-05T12:00:00.000Z") });

    await expect(firstHost.start("OrderFulfillment", "wrong-input", { orderId: 42 })).rejects.toThrow("wrong type");
    await firstHost.start("OrderFulfillment", "order-process-1", { orderId: "order-1" });
    await expect(firstHost.signal("order-process-1", "PaymentReceived", { orderId: "another-order" }))
      .rejects.toThrow("cannot handle");
    expect(await firstHost.get("order-process-1")).toMatchObject({ state: "awaitingPayment" });
    await expect(firstHost.signal("order-process-1", "PaymentReceived", { orderId: "order-1" }))
      .rejects.toThrow("host stopped during activity");
    expect(await store.load("order-process-1")).toMatchObject({
      state: "preparing",
      status: "running",
      pendingActivity: { operation: "ReserveInventory", kind: "operation" },
    });

    const competingCalls: RuntimeProcessOperationInvocation[] = [];
    const competingHost = createRuntimeProcessEngine(application, store, {
      dispatch(invocation) { competingCalls.push(invocation); },
    });
    const stillPending = await competingHost.signal("order-process-1", "ShipmentCreated", { orderId: "order-1" });
    expect(stillPending).toMatchObject({ pendingActivity: { operation: "ReserveInventory" } });
    expect(competingCalls).toEqual([]);

    const recoveredCalls: RuntimeProcessOperationInvocation[] = [];
    const restartedHost = createRuntimeProcessEngine(application, store, {
      dispatch(invocation) { recoveredCalls.push(invocation); },
    }, { now: () => Date.parse("2026-08-05T12:01:00.000Z") });
    const recovered = await restartedHost.recover();

    expect(recovered).toHaveLength(1);
    expect(recovered[0]).toMatchObject({ state: "preparing", status: "running", pendingActivity: undefined });
    expect(attempts[0]!.idempotencyKey).toBe(recoveredCalls[0]!.idempotencyKey);
    expect(recoveredCalls[0]).toMatchObject({
      operationId: "extern-handler.reserve-inventory",
      operation: "ReserveInventory",
      instanceId: "order-process-1",
    });
  });

  it("recovers and fires the persisted 24-hour timeout after restart", async () => {
    const application = compile(orderFulfillmentSource);
    const store = createMemoryRuntimeProcessStore();
    const startedAt = Date.parse("2026-08-05T12:00:00.000Z");
    const firstHost = createRuntimeProcessEngine(application, store, { dispatch() {} }, { now: () => startedAt });
    const started = await firstHost.start("OrderFulfillment", "order-process-2", { orderId: "order-2" });
    expect(started.timeout).toMatchObject({
      state: "awaitingPayment",
      dueAt: startedAt + 24 * 60 * 60 * 1_000,
      operation: "CancelOrder",
      goto: "cancelled",
    });
    expect(started.runnableAt).toBe(startedAt + 24 * 60 * 60 * 1_000);
    expect(await store.listRunnable(startedAt, 10)).toEqual([]);
    expect(await store.listRunnable(startedAt + 24 * 60 * 60 * 1_000, 10)).toHaveLength(1);

    const calls: RuntimeProcessOperationInvocation[] = [];
    const afterDeadline = startedAt + 24 * 60 * 60 * 1_000 + 1;
    const restartedHost = createRuntimeProcessEngine(application, store, {
      dispatch(invocation) { calls.push(invocation); },
    }, { now: () => afterDeadline });
    const fired = await restartedHost.runDueTimeouts();

    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({ state: "cancelled", status: "completed", timeout: undefined, pendingActivity: undefined });
    expect(fired[0]).not.toHaveProperty("runnableAt");
    expect(calls).toEqual([expect.objectContaining({
      operation: "CancelOrder",
      operationId: "extern-handler.cancel-order",
      kind: "operation",
    })]);
    expect(fired[0]!.history.map((entry) => entry.kind)).toEqual([
      "started",
      "timeoutFired",
      "operationCompleted",
      "completed",
    ]);
  });

  it("compensates completed operations in reverse order after a fulfillment failure", async () => {
    const application = compile(orderFulfillmentSource);
    const store = createMemoryRuntimeProcessStore();
    const calls: RuntimeProcessOperationInvocation[] = [];
    let clock = Date.parse("2026-08-05T12:00:00.000Z");
    const runtime = createRuntimeProcessEngine(application, store, {
      dispatch(invocation) { calls.push(invocation); clock += 1_000; },
    }, { now: () => clock });

    await runtime.start("OrderFulfillment", "order-process-3", { orderId: "order-3" });
    const preparing = await runtime.signal("order-process-3", "PaymentReceived", { orderId: "order-3" });
    expect(preparing).toMatchObject({
      state: "preparing",
      completedOperations: [expect.objectContaining({ operation: "ReserveInventory" })],
    });
    expect(preparing.completedOperations[0]).not.toHaveProperty("compensatedAt");

    const compensated = await runtime.fail("order-process-3", new Error("shipment provider permanently failed"));
    expect(compensated).toMatchObject({
      state: "preparing",
      status: "compensated",
      failure: "shipment provider permanently failed",
      completedOperations: [expect.objectContaining({ operation: "ReserveInventory", compensatedAt: expect.any(Number) })],
    });
    expect(calls.map((call) => ({ operation: call.operation, kind: call.kind }))).toEqual([
      { operation: "ReserveInventory", kind: "operation" },
      { operation: "ReleaseInventory", kind: "compensation" },
    ]);
    expect(calls[1]!.idempotencyKey).toContain(calls[0]!.activityId);
    expect(compensated.history.map((entry) => entry.kind)).toEqual([
      "started",
      "transitioned",
      "transitioned",
      "operationCompleted",
      "compensationStarted",
      "compensationCompleted",
      "completed",
    ]);
  });

  it("rejects inherited/non-plain inputs, invalid runtime bounds, and empty instance ids before persistence", async () => {
    const application = compile(orderFulfillmentSource);
    const store = createMemoryRuntimeProcessStore();
    expect(() => createRuntimeProcessEngine(application, store, { dispatch() {} }, { maximumConflicts: 0 })).toThrow("maximumConflicts");
    const runtime = createRuntimeProcessEngine(application, store, { dispatch() {} });
    const inherited = Object.create({ orderId: "secret" }) as Record<string, unknown>;
    await expect(runtime.start("OrderFulfillment", "inherited", inherited)).rejects.toThrow("plain object");
    await expect(runtime.start("OrderFulfillment", "array", [] as never)).rejects.toThrow("plain object");
    await expect(runtime.start("OrderFulfillment", "", { orderId: "x" })).rejects.toThrow("instance id");
    await expect(runtime.recover(0)).rejects.toThrow("positive integer");
    await expect(runtime.runDueTimeouts(Number.NaN, 1)).rejects.toThrow("finite");
    await expect(runtime.claimRunnable(0, 0)).rejects.toThrow("positive integer");
  });

  it("does not commit a pending activity after heartbeat ownership is lost", async () => {
    const application = compile(orderFulfillmentSource);
    const memory = createMemoryRuntimeProcessStore();
    const releases: string[] = [];
    let renewals = 0;
    const store: RuntimeLeasedProcessStore = {
      ...memory,
      claimRecoverable: (_through, _lease, limit) => memory.listRecoverable(limit),
      claimDueTimeouts: (through, _lease, limit) => memory.listDueTimeouts(through, limit),
      claimRunnable: (through, _lease, limit) => memory.listRunnable(through, limit),
      renewLease: async () => renewals++ === 0,
      releaseLease: async (id) => { releases.push(id); },
    };
    let finish!: () => void;
    const dispatched = new Promise<void>((resolve) => { finish = resolve; });
    const runtime = createRuntimeProcessEngine(application, store, {
      dispatch: () => dispatched,
    }, { leaseMs: 300 });
    await runtime.start("OrderFulfillment", "lease-loss", { orderId: "lease-loss" });
    const signal = runtime.signal("lease-loss", "PaymentReceived", { orderId: "lease-loss" });
    await new Promise((resolve) => setTimeout(resolve, 120));
    finish();
    await expect(signal).rejects.toBeInstanceOf(RuntimeWorkLeaseLostError);
    expect(await store.load("lease-loss")).toMatchObject({
      state: "preparing",
      pendingActivity: { operation: "ReserveInventory" },
      completedOperations: [],
    });
    expect(releases).toContain("lease-loss");
  });

  it("releases every batch claim after a recovery failure and preserves the operation failure over release errors", async () => {
    const application = compile(orderFulfillmentSource);
    const memory = createMemoryRuntimeProcessStore();
    const setup = createRuntimeProcessEngine(application, memory, {
      dispatch: () => { throw new Error("setup interruption"); },
    });
    await setup.start("OrderFulfillment", "recover-one", { orderId: "one" });
    await expect(setup.signal("recover-one", "PaymentReceived", { orderId: "one" })).rejects.toThrow("setup interruption");
    await setup.start("OrderFulfillment", "recover-two", { orderId: "two" });

    const released: string[] = [];
    const store: RuntimeLeasedProcessStore = {
      ...memory,
      claimRecoverable: async (_through, _lease, limit) => (await memory.listRecoverable(limit)),
      claimDueTimeouts: (through, _lease, limit) => memory.listDueTimeouts(through, limit),
      claimRunnable: (through, _lease, limit) => memory.listRunnable(through, limit),
      renewLease: async () => true,
      releaseLease: async (id) => { released.push(id); if (id === "recover-one") throw new Error("release failure"); },
    };
    const operationFailure = new Error("recovery operation failed");
    const runtime = createRuntimeProcessEngine(application, store, { dispatch: () => { throw operationFailure; } });
    await expect(runtime.recover()).rejects.toBe(operationFailure);
    expect(released).toEqual(expect.arrayContaining(["recover-one", "recover-two"]));
  });
});
