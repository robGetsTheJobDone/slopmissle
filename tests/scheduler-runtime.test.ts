import { describe, expect, it } from "vitest";
import {
  createRuntimeDurableSchedulerAdapter,
  type RuntimeScheduleDefinition,
  type RuntimeSchedulerWorkClaim,
  type RuntimeSchedulerWorkStore,
} from "@slopmissle/runtime";

const reference = Date.parse("2026-08-05T12:00:00.000Z");
const baseSchedule: RuntimeScheduleDefinition = {
  id: "schedule.portable",
  name: "Portable",
  timing: "interval",
  expression: "1h",
  timezone: "UTC",
  missedRuns: "all",
  overlap: "queue",
  workflowId: "workflow.portable",
  jobs: ["RunPortable"],
  failurePolicy: "halt",
};

function memorySchedulerStore(claim: RuntimeSchedulerWorkClaim, calls: string[]): RuntimeSchedulerWorkStore {
  let returned = false;
  return {
    upsert(schedule, nextRunAt) { calls.push(`upsert:${schedule.id}:${nextRunAt}`); },
    claim(scheduleIds, context) {
      calls.push(`claim:${scheduleIds.join(",")}:${context.limit}`);
      if (returned) return [];
      returned = true;
      return [claim];
    },
  };
}

describe("database-neutral durable scheduler", () => {
  it("runs occurrence policy and completion over a non-SQL work store", async () => {
    const calls: string[] = [];
    const claim: RuntimeSchedulerWorkClaim = {
      scheduleId: baseSchedule.id,
      dueAt: reference,
      begin(id, dueAt) { calls.push(`begin:${id}:${dueAt}`); },
      complete(result) { calls.push(`complete:${result.status}:${result.nextRunAt}`); },
      skip() { calls.push("skip"); },
      release() { calls.push("release"); },
    };
    const scheduler = createRuntimeDurableSchedulerAdapter(memorySchedulerStore(claim, calls), {
      name: "memory-scheduler",
      now: () => new Date(reference),
      batchSize: 2,
    });
    await scheduler.register(baseSchedule, async (occurrence) => { calls.push(`fire:${occurrence.occurrenceId}`); });
    await scheduler.start();
    await scheduler.drain();

    expect(calls).toEqual([
      `upsert:${baseSchedule.id}:${reference + 3_600_000}`,
      `claim:${baseSchedule.id}:2`,
      `begin:${baseSchedule.id}:2026-08-05T12:00:00.000Z:${reference}`,
      `fire:${baseSchedule.id}:2026-08-05T12:00:00.000Z`,
      `complete:succeeded:${reference + 3_600_000}`,
    ]);
  });

  it("keeps missed-run policy out of database adapters", async () => {
    const calls: string[] = [];
    const claim: RuntimeSchedulerWorkClaim = {
      scheduleId: baseSchedule.id,
      dueAt: reference - 3 * 3_600_000,
      begin() { calls.push("begin"); },
      complete() { calls.push("complete"); },
      skip(nextRunAt) { calls.push(`skip:${nextRunAt}`); },
      release() { calls.push("release"); },
    };
    const scheduler = createRuntimeDurableSchedulerAdapter(memorySchedulerStore(claim, calls), {
      name: "memory-scheduler",
      now: () => new Date(reference),
    });
    await scheduler.register({ ...baseSchedule, missedRuns: "skip" }, async () => { calls.push("fire"); });
    await scheduler.start();
    await scheduler.drain();

    expect(calls).toContain(`skip:${reference + 3_600_000}`);
    expect(calls).not.toContain("fire");
    expect(calls).not.toContain("begin");
  });
});
