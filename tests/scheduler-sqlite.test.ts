import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createSqliteSchedulerAdapter, createSqliteSchedulerStore } from "@slopmissle/scheduler-sqlite";
import type { RuntimeScheduleDefinition } from "@slopmissle/runtime";

const schedule: RuntimeScheduleDefinition = {
  id: "schedule.sqlite",
  name: "SQLiteSchedule",
  timing: "interval",
  expression: "1h",
  timezone: "UTC",
  missedRuns: "all",
  overlap: "queue",
  workflowId: "workflow.sqlite",
  jobs: ["RunSQLite"],
  failurePolicy: "halt",
};

describe("SQLite durable scheduler", () => {
  it("runs through the provider-neutral durable scheduler", async () => {
    let clock = Date.parse("2026-08-05T12:00:00.000Z");
    const adapter = await createSqliteSchedulerAdapter({
      path: ":memory:",
      instanceId: "sqlite-scheduler",
      now: () => new Date(clock),
      pollIntervalMs: 60_000,
      leaseMs: 3_000,
    });
    const occurrences: string[] = [];
    await adapter.register(schedule, async (occurrence) => { occurrences.push(occurrence.occurrenceId); });
    clock += 3_600_000;
    await adapter.start();
    await adapter.drain();

    expect(occurrences).toEqual(["schedule.sqlite:2026-08-05T13:00:00.000Z"]);
    expect(adapter.health()).toEqual({ status: "healthy" });
    await adapter.close();
  });

  it("coordinates two SQLite store connections with lease expiry", async () => {
    const directory = mkdtempSync(join(tmpdir(), "slopmissle-scheduler-sqlite-"));
    const path = join(directory, "scheduler.db");
    const at = Date.parse("2026-08-05T12:00:00.000Z");
    const first = await createSqliteSchedulerStore({ path, instanceId: "first", leaseMs: 3_000, now: () => new Date(at) });
    const second = await createSqliteSchedulerStore({ path, instanceId: "second", leaseMs: 3_000, now: () => new Date(at), initializeSchema: false });
    try {
      await first.upsert(schedule, at);
      const context = { worker: "first", limit: 1, now: at, signal: new AbortController().signal };
      const firstClaims = await first.claim([schedule.id], context);
      expect(firstClaims).toHaveLength(1);
      expect(await second.claim([schedule.id], { ...context, worker: "second", now: at + 2_999 })).toEqual([]);
      const database = new DatabaseSync(path);
      database.prepare("update slopmissle_scheduler_schedules set lease_until = cast((julianday('now') - 2440587.5) * 86400000 as integer) + 100 where id = ?1").run(schedule.id);
      expect(firstClaims[0]!.lease!.renew(0)).toBe(true);
      expect((database.prepare("select lease_until from slopmissle_scheduler_schedules where id = ?1").get(schedule.id) as { lease_until: number }).lease_until).toBeGreaterThan(Date.now() + 2_000);
      database.prepare("update slopmissle_scheduler_schedules set lease_until = 0 where id = ?1").run(schedule.id);
      expect(firstClaims[0]!.lease!.renew(Date.now() + 3_000)).toBe(false);
      expect(() => firstClaims[0]!.begin("stale-occurrence", at)).toThrow("lease was lost");
      database.close();
      expect(await second.claim([schedule.id], { ...context, worker: "second", now: at + 3_001 })).toHaveLength(1);
    } finally {
      await first.close();
      await second.close();
    }
  });
});
