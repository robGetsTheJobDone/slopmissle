import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createSqliteProcessStore, type SqliteProcessClient } from "@slopmissle/process-sqlite";
import { createRuntimeProcessEngine, type RuntimeProcessInstance } from "@slopmissle/runtime";
import { orderFulfillmentSource } from "./fixtures/order-fulfillment-source.js";

describe("SQLite durable process store", () => {
  it("executes OrderFulfillment through the same provider-neutral engine", async () => {
    let clock = Date.parse("2026-08-05T12:00:00.000Z");
    const store = await createSqliteProcessStore({ path: ":memory:", instanceId: "sqlite-worker", now: () => clock });
    const calls: string[] = [];
    const engine = createRuntimeProcessEngine(compile(orderFulfillmentSource), store, {
      dispatch(invocation) { calls.push(invocation.operation); clock += 1; },
    }, { now: () => clock, leaseMs: 300 });
    await engine.start("OrderFulfillment", "sqlite-order", { orderId: "sqlite-order" });
    const prepared = await engine.signal("sqlite-order", "PaymentReceived", { orderId: "sqlite-order" });

    expect(prepared).toMatchObject({ state: "preparing", status: "running" });
    expect(prepared).not.toHaveProperty("runnableAt");
    expect(calls).toEqual(["ReserveInventory"]);
    expect(await store.listRunnable(clock, 10)).toEqual([]);
    await store.close();
  });

  it("coordinates competing connections and reclaims an expired runnable lease", async () => {
    const directory = mkdtempSync(join(tmpdir(), "slopmissle-process-sqlite-"));
    const path = join(directory, "process.db");
    const first = await createSqliteProcessStore({ path, instanceId: "first", leaseMs: 300 });
    const second = await createSqliteProcessStore({ path, instanceId: "second", leaseMs: 300, initializeSchema: false });
    const at = Date.parse("2026-08-05T12:00:00.000Z");
    const record: RuntimeProcessInstance = {
      id: "leased-process",
      processId: "process.order-fulfillment",
      processName: "OrderFulfillment",
      state: "preparing",
      status: "running",
      input: { orderId: "order" },
      version: 1,
      createdAt: at,
      updatedAt: at,
      runnableAt: at,
      pendingActivity: { id: "activity", kind: "operation", operation: "ReserveInventory", operationId: "extern.reserve" },
      completedOperations: [],
      history: [],
    };
    try {
      expect(await first.insert(record)).toBe(true);
      const claimed = await first.claimRunnable(at, 300, 1);
      expect(claimed).toHaveLength(1);
      expect(await second.claimRunnable(at + 299, 300, 1)).toEqual([]);
      const database = new DatabaseSync(path);
      database.prepare("update slopmissle_process_instances set lease_until = cast((julianday('now') - 2440587.5) * 86400000 as integer) + 10 where id = ?1").run(record.id);
      await expect(first.renewLease(record.id, 0)).resolves.toBe(true);
      expect((database.prepare("select lease_until from slopmissle_process_instances where id = ?1").get(record.id) as { lease_until: number }).lease_until).toBeGreaterThan(Date.now() + 200);
      database.prepare("update slopmissle_process_instances set lease_until = 0 where id = ?1").run(record.id);
      await expect(first.renewLease(record.id, Date.now() + 300)).resolves.toBe(false);
      await expect(first.compareAndSet(record.id, record.version, { ...record, version: record.version + 1 })).resolves.toBe(false);
      database.close();
      expect(await second.claimRunnable(at + 301, 300, 1)).toHaveLength(1);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it("rejects corrupt persisted JSON with provider context", async () => {
    const client: SqliteProcessClient = {
      exec() {},
      prepare: () => ({ all: () => [], run: () => ({ changes: 0 }), get: () => ({ record: "{" }) }),
    };
    const store = await createSqliteProcessStore({ client, initializeSchema: false });
    await expect(store.load("corrupt")).rejects.toThrow("Stored SQLite process record is not valid JSON");
  });
});
