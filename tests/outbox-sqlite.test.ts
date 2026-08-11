import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteOutboxAdapter, createSqliteOutboxStore, sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";

describe("SQLite transactional outbox", () => {
  it("stores, leases, delivers, and completes a durable event", async () => {
    const database = new DatabaseSync(":memory:");
    const adapter = await createSqliteOutboxAdapter({ client: database, instanceId: "worker-a", pollIntervalMs: 60_000 });
    expect(database.prepare("select name from sqlite_master where type = 'table' and name = 'slopmissle_outbox_events'").get()).toBeDefined();
    const id = await adapter.enqueue("Changed", { id: "record-1" }, { id: "event-1", maxAttempts: 3 });
    const delivered: string[] = [];
    adapter.register(["Changed"], async (event) => { delivered.push(`${event.id}:${event.attempt}`); });
    await adapter.start();
    await adapter.drain();
    expect(id).toBe("event-1");
    expect(delivered).toEqual(["event-1:1"]);
    expect(database.prepare("select status, attempts from slopmissle_outbox_events where id = ?1").get(id)).toMatchObject({ status: "succeeded", attempts: 1 });
    expect(database.prepare("select status from slopmissle_outbox_attempts where event_id = ?1").get(id)).toMatchObject({ status: "succeeded" });
    await adapter.close();
    database.close();
  });

  it("dead-letters exhausted events and supports explicit redrive", async () => {
    const database = new DatabaseSync(":memory:");
    database.exec(sqliteOutboxSchema);
    const adapter = await createSqliteOutboxAdapter({ client: database, initializeSchema: false, pollIntervalMs: 60_000 });
    await adapter.enqueue("Changed", {}, { id: "event-dead", maxAttempts: 1 });
    adapter.register(["Changed"], async () => { throw new Error("private payload"); });
    await adapter.start();
    await adapter.drain();
    expect(database.prepare("select status, attempts, last_error from slopmissle_outbox_events where id = ?1").get("event-dead")).toMatchObject({
      status: "dead", attempts: 1, last_error: "Outbox delivery failed",
    });
    expect(adapter.health()).toMatchObject({ status: "degraded" });
    await expect(adapter.redrive("event-dead")).resolves.toBe(true);
    expect(database.prepare("select status from slopmissle_outbox_events where id = ?1").get("event-dead")).toMatchObject({ status: "pending" });
    await expect(adapter.redrive("missing")).resolves.toBe(false);
    await adapter.close();
    database.close();
  });

  it("coordinates competing workers without duplicate delivery", async () => {
    const directory = await mkdtemp(join(tmpdir(), "slopmissle-sqlite-outbox-"));
    const path = join(directory, "outbox.sqlite");
    const firstDatabase = new DatabaseSync(path);
    const secondDatabase = new DatabaseSync(path);
    const first = await createSqliteOutboxAdapter({ client: firstDatabase, instanceId: "first", pollIntervalMs: 60_000 });
    const second = await createSqliteOutboxAdapter({ client: secondDatabase, instanceId: "second", pollIntervalMs: 60_000, initializeSchema: false });
    await first.enqueue("Changed", {}, { id: "event-shared" });
    const delivered: string[] = [];
    first.register(["Changed"], async (event) => { delivered.push(`first:${event.id}`); });
    second.register(["Changed"], async (event) => { delivered.push(`second:${event.id}`); });
    try {
      await Promise.all([first.start(), second.start()]);
      await Promise.all([first.drain(), second.drain()]);
      expect(delivered).toHaveLength(1);
      expect(firstDatabase.prepare("select status, attempts from slopmissle_outbox_events where id = ?1").get("event-shared")).toMatchObject({ status: "succeeded", attempts: 1 });
    } finally {
      await first.close();
      await second.close();
      firstDatabase.close();
      secondDatabase.close();
      await rm(directory, { recursive: true });
    }
  });

  it("applies retry backoff, dead-letter, redrive, and payload validation at exact boundaries", async () => {
    const database = new DatabaseSync(":memory:");
    let clock = 1_000_000;
    const store = await createSqliteOutboxStore({ client: database, instanceId: "retry", now: () => new Date(clock), backoffMs: 1_000 });
    const context = () => ({ worker: "retry", limit: 1, now: clock, signal: new AbortController().signal });
    await expect(store.enqueue("", {})).rejects.toThrow("name is required");
    await expect(store.enqueue("Changed", undefined)).rejects.toThrow("JSON-serializable");
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    await expect(store.enqueue("Changed", cyclic)).rejects.toThrow("JSON-serializable");
    await store.enqueue("Changed", {}, { id: "retry-event", maxAttempts: 2 });
    const first = (await store.claim(["Changed"], context()))[0]!;
    await first.begin();
    await first.fail(new Error("first"));
    clock += 999;
    expect(await store.claim(["Changed"], context())).toEqual([]);
    clock += 1;
    const second = (await store.claim(["Changed"], context()))[0]!;
    await second.begin();
    await second.fail(new Error("second"));
    expect(database.prepare("select status, attempts from slopmissle_outbox_events where id = ?1").get("retry-event")).toMatchObject({ status: "dead", attempts: 2 });
    await expect(store.redrive("retry-event")).resolves.toBe(true);
    expect((await store.claim(["Changed"], context()))[0]!.event.attempt).toBe(3);
    await store.close();
    database.close();
  });

  it("does not let the same owner begin, renew, or complete an expired lease", async () => {
    const database = new DatabaseSync(":memory:");
    const store = await createSqliteOutboxStore({ client: database, instanceId: "stale", leaseMs: 3_000 });
    const reclaimer = await createSqliteOutboxStore({ client: database, instanceId: "reclaimer", leaseMs: 3_000, initializeSchema: false });
    const context = { worker: "stale", limit: 1, now: Date.now(), signal: new AbortController().signal };
    await store.enqueue("Begin", {}, { id: "expired-begin" });
    const expiredBegin = (await store.claim(["Begin"], context))[0]!;
    database.prepare("update slopmissle_outbox_events set lease_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+0.1 seconds') where id = ?1").run("expired-begin");
    expect(expiredBegin.lease!.renew(0)).toBe(true);
    expect(Date.parse(String((database.prepare("select lease_until from slopmissle_outbox_events where id = ?1").get("expired-begin") as { lease_until: string }).lease_until))).toBeGreaterThan(Date.now() + 2_000);
    database.prepare("update slopmissle_outbox_events set lease_until = '1970-01-01T00:00:00.000Z' where id = ?1").run("expired-begin");
    expect(expiredBegin.lease!.renew(Date.now() + 3_000)).toBe(false);
    expect(await reclaimer.claim(["Begin"], context)).toHaveLength(1);
    expect(() => expiredBegin.begin()).toThrow("lease was lost");

    await store.enqueue("Complete", {}, { id: "expired-complete" });
    const completion = (await store.claim(["Complete"], { ...context, now: Date.now() + 1 }))[0]!;
    await completion.begin();
    database.prepare("update slopmissle_outbox_events set lease_until = '1970-01-01T00:00:00.000Z' where id = ?1").run("expired-complete");
    expect(() => completion.succeed()).toThrow("lease was lost");
    await reclaimer.close();
    await store.close();
    database.close();
  });
});
