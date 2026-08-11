import { describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import {
  createPostgresSchedulerAdapter,
  createPostgresSchedulerStore,
  postgresSchedulerSchema,
  type PostgresSchedulerClient,
} from "@slopmissle/scheduler-postgres";

describe("PostgreSQL scheduler adapter", () => {
  it("renews from database time rather than a skewed caller deadline", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    const client: PostgresSchedulerClient = { async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      queries.push({ text, ...(values ? { values } : {}) });
      if (text.includes("for update skip locked")) return { rows: [{ id: "schedule.skew", definition: {}, due_at: new Date() } as unknown as Row] };
      if (text.includes("set lease_until = greatest")) return { rows: [{ id: "schedule.skew" } as unknown as Row] };
      return { rows: [] };
    } };
    const store = await createPostgresSchedulerStore({ client, initializeSchema: false, leaseMs: 30_000 });
    const claim = (await store.claim(["schedule.skew"], { worker: "x", limit: 1, now: Date.now(), signal: new AbortController().signal }))[0]!;
    await expect(claim.lease!.renew(0)).resolves.toBe(true);
    expect(queries.at(-1)).toMatchObject({ values: ["schedule.skew", expect.any(String), 30_000] });
    expect(queries.at(-1)!.text).toContain("now() + ($3::integer * interval '1 millisecond')");
  });

  it("rejects leases too short for a safe heartbeat", async () => {
    const client: PostgresSchedulerClient = { async query() { return { rows: [] }; } };
    await expect(createPostgresSchedulerAdapter({ client, leaseMs: 2_999 })).rejects.toThrow(
      "leaseMs must be at least 3000",
    );
  });

  it("creates durable storage and atomically leases due schedules", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    let claimed = false;
    const client: PostgresSchedulerClient = {
      async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
        queries.push({ text, ...(values ? { values } : {}) });
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{
            id: "schedule.hourly",
            definition: {},
            due_at: "2026-08-05T12:00:00.000Z",
          } as unknown as Row] };
        }
        if (text.includes("returning occurrence_id")) return { rows: [{ occurrence_id: "occurrence" } as unknown as Row] };
        if (text.includes("returning id;")) return { rows: [{ id: "schedule.hourly" } as unknown as Row] };
        return { rows: [] };
      },
    };
    const adapter = await createPostgresSchedulerAdapter({
      client,
      instanceId: "worker-a",
      now: () => new Date("2026-08-05T12:00:00.000Z"),
      pollIntervalMs: 60_000,
      leaseMs: 30_000,
    });
    const occurrences: Array<{ occurrenceId: string; firedAt: string }> = [];
    const registration = await adapter.register({
      id: "schedule.hourly",
      name: "Hourly",
      timing: "interval",
      expression: "1h",
      timezone: "UTC",
      missedRuns: "latest",
      overlap: "skip",
      workflowId: "workflow.hourly",
      jobs: ["Sweep"],
      failurePolicy: "halt",
    }, async (occurrence) => { occurrences.push(occurrence); });

    await adapter.start();
    await adapter.drain();

    expect(postgresSchedulerSchema).toContain("slopmissle_scheduler_occurrences");
    expect(queries[0]!.text).toBe(postgresSchedulerSchema);
    expect(queries.some((query) => query.text.includes("for update skip locked"))).toBe(true);
    expect(queries.some((query) => query.text.includes("attempts = slopmissle_scheduler_occurrences.attempts + 1"))).toBe(true);
    expect(queries.some((query) => query.text.includes("exists (select 1 from completed_occurrence)"))).toBe(true);
    expect(queries.some((query) => query.text.includes("lease_until > now()"))).toBe(true);
    expect(occurrences).toEqual([{
      occurrenceId: "schedule.hourly:2026-08-05T12:00:00.000Z",
      firedAt: "2026-08-05T12:00:00.000Z",
    }]);
    expect(await adapter.health()).toEqual({ status: "healthy" });

    await registration.unregister();
    await adapter.close();
  });

  it("preserves a due occurrence after callback failure for observable recovery history", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    let claimed = false;
    const errors: string[] = [];
    const client: PostgresSchedulerClient = {
      async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
        queries.push({ text, ...(values ? { values } : {}) });
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{ id: "schedule.fail", definition: {}, due_at: "2026-08-05T12:00:00.000Z" } as unknown as Row] };
        }
        if (text.includes("returning occurrence_id")) return { rows: [{ occurrence_id: "occurrence" } as unknown as Row] };
        if (text.includes("returning id;")) return { rows: [{ id: "schedule.fail" } as unknown as Row] };
        return { rows: [] };
      },
    };
    const adapter = await createPostgresSchedulerAdapter({
      client,
      instanceId: "worker-b",
      now: () => new Date("2026-08-05T12:00:00.000Z"),
      onError: (error) => errors.push(error.message),
    });
    await adapter.register({
      id: "schedule.fail",
      name: "Fail",
      timing: "cron",
      expression: "0 * * * *",
      timezone: "UTC",
      missedRuns: "latest",
      overlap: "skip",
      workflowId: "workflow.fail",
      jobs: ["Fail"],
      failurePolicy: "halt",
    }, async () => { throw new Error("job failed"); });

    await adapter.start();
    await adapter.drain();

    const completion = queries.find((query) => query.text.includes("completed_occurrence"));
    expect(completion?.values?.[3]).toBe("failed");
    expect(completion?.values?.[4]).toBe("job failed");
    expect(errors).toEqual(["job failed"]);
    expect(await adapter.health()).toEqual({ status: "degraded", message: "job failed" });
    await adapter.close();
  });

  it("rejects stale work before callback when occurrence ownership cannot be established", async () => {
    let claimed = false;
    const fired = vi.fn();
    const client: PostgresSchedulerClient = {
      async query<Row extends Record<string, unknown>>(text: string) {
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{ id: "schedule.lost", definition: {}, due_at: "2026-08-05T12:00:00.000Z" } as unknown as Row] };
        }
        return { rows: [] };
      },
    };
    const adapter = await createPostgresSchedulerAdapter({ client, pollIntervalMs: 60_000, now: () => new Date("2026-08-05T12:00:00.000Z") });
    await adapter.register({
      id: "schedule.lost", name: "Lost", timing: "interval", expression: "1h", timezone: "UTC",
      missedRuns: "all", overlap: "queue", workflowId: "workflow.lost", jobs: ["Run"], failurePolicy: "halt",
    }, fired);
    await adapter.start();
    await adapter.drain();
    expect(fired).not.toHaveBeenCalled();
    expect(adapter.health()).toMatchObject({ status: "degraded", message: "Scheduler lease was lost: schedule.lost" });
    await adapter.close();
  });

  it.runIf(Boolean(process.env.TEST_POSTGRES_SCHEDULER_URL))(
    "applies every missed-run and overlap policy against PostgreSQL",
    async () => {
      const pool = new Pool({ connectionString: process.env.TEST_POSTGRES_SCHEDULER_URL! });
      const current = new Date("2026-08-05T12:00:00.000Z");
      const cases = [
        { missedRuns: "skip", overlap: "skip", firedAt: undefined, next: "2026-08-05T13:00:00.000Z" },
        { missedRuns: "skip", overlap: "queue", firedAt: undefined, next: "2026-08-05T13:00:00.000Z" },
        { missedRuns: "latest", overlap: "skip", firedAt: "2026-08-05T12:00:00.000Z", next: "2026-08-05T13:00:00.000Z" },
        { missedRuns: "latest", overlap: "queue", firedAt: "2026-08-05T12:00:00.000Z", next: "2026-08-05T13:00:00.000Z" },
        { missedRuns: "all", overlap: "skip", firedAt: "2026-08-05T09:00:00.000Z", next: "2026-08-05T13:00:00.000Z" },
        { missedRuns: "all", overlap: "queue", firedAt: "2026-08-05T09:00:00.000Z", next: "2026-08-05T10:00:00.000Z" },
      ] as const;
      try {
        for (const policy of cases) {
          const scheduleId = `schedule.policy-${policy.missedRuns}-${policy.overlap}-${Date.now()}`;
          const fired: string[] = [];
          const adapter = await createPostgresSchedulerAdapter({
            client: pool as unknown as PostgresSchedulerClient,
            instanceId: `worker-${policy.missedRuns}-${policy.overlap}`,
            pollIntervalMs: 60_000,
            now: () => current,
          });
          const registration = await adapter.register({
            id: scheduleId,
            name: "Policy",
            timing: "interval",
            expression: "1h",
            timezone: "UTC",
            missedRuns: policy.missedRuns,
            overlap: policy.overlap,
            workflowId: "workflow.policy",
            jobs: ["Run"],
            failurePolicy: "halt",
          }, async (occurrence) => { fired.push(occurrence.firedAt); });
          try {
            await pool.query(
              "update slopmissle_scheduler_schedules set next_run_at = $2::timestamptz where id = $1",
              [scheduleId, "2026-08-05T09:00:00.000Z"],
            );
            await adapter.start();
            await adapter.drain();
            const result = await pool.query<{ next_run_at: Date }>(
              "select next_run_at from slopmissle_scheduler_schedules where id = $1",
              [scheduleId],
            );
            expect(fired, `${policy.missedRuns}/${policy.overlap}`).toEqual(
              policy.firedAt === undefined ? [] : [policy.firedAt],
            );
            expect(result.rows[0]!.next_run_at.toISOString()).toBe(policy.next);
          } finally {
            await registration.unregister();
            await adapter.close();
            await pool.query("delete from slopmissle_scheduler_schedules where id = $1", [scheduleId]);
          }
        }
      } finally {
        await pool.end();
      }
    },
  );

  it.runIf(Boolean(process.env.TEST_POSTGRES_SCHEDULER_URL))(
    "claims and completes an occurrence against PostgreSQL",
    async () => {
      const pool = new Pool({ connectionString: process.env.TEST_POSTGRES_SCHEDULER_URL! });
      const scheduleId = `schedule.live-${Date.now()}`;
      const fired: string[] = [];
      const adapter = await createPostgresSchedulerAdapter({
        client: pool as unknown as PostgresSchedulerClient,
        instanceId: "live-worker",
        pollIntervalMs: 60_000,
      });
      const registration = await adapter.register({
        id: scheduleId,
        name: "Live",
        timing: "interval",
        expression: "1h",
        timezone: "UTC",
        missedRuns: "latest",
        overlap: "skip",
        workflowId: "workflow.live",
        jobs: ["Run"],
        failurePolicy: "halt",
      }, async (occurrence) => { fired.push(occurrence.occurrenceId); });
      try {
        await pool.query(
          "update slopmissle_scheduler_schedules set next_run_at = now() - interval '1 millisecond' where id = $1",
          [scheduleId],
        );
        await adapter.start();
        await adapter.drain();
        const result = await pool.query<{ status: string; attempts: number }>(
          "select status, attempts from slopmissle_scheduler_occurrences where schedule_id = $1",
          [scheduleId],
        );
        expect(fired).toHaveLength(1);
        expect(result.rows).toEqual([{ status: "succeeded", attempts: 1 }]);
      } finally {
        await registration.unregister();
        await adapter.close();
        await pool.query("delete from slopmissle_scheduler_schedules where id = $1", [scheduleId]);
        await pool.end();
      }
    },
  );

  it.runIf(Boolean(process.env.TEST_POSTGRES_SCHEDULER_URL))(
    "coordinates competing instances and reclaims an expired lease",
    async () => {
      const pool = new Pool({ connectionString: process.env.TEST_POSTGRES_SCHEDULER_URL! });
      const scheduleId = `schedule.coordination-${Date.now()}`;
      const fired: string[] = [];
      const definition = {
        id: scheduleId,
        name: "Coordination",
        timing: "interval" as const,
        expression: "1h",
        timezone: "UTC",
        missedRuns: "latest" as const,
        overlap: "skip" as const,
        workflowId: "workflow.coordination",
        jobs: ["Run"],
        failurePolicy: "halt" as const,
      };
      const first = await createPostgresSchedulerAdapter({
        client: pool as unknown as PostgresSchedulerClient,
        instanceId: "worker-first",
        pollIntervalMs: 60_000,
        leaseMs: 30_000,
      });
      const second = await createPostgresSchedulerAdapter({
        client: pool as unknown as PostgresSchedulerClient,
        instanceId: "worker-second",
        pollIntervalMs: 60_000,
        leaseMs: 30_000,
      });
      await first.register(definition, async (occurrence) => { fired.push(`first:${occurrence.occurrenceId}`); });
      await second.register(definition, async (occurrence) => { fired.push(`second:${occurrence.occurrenceId}`); });
      try {
        await pool.query("update slopmissle_scheduler_schedules set next_run_at = now() - interval '1 millisecond' where id = $1", [scheduleId]);
        await Promise.all([first.start(), second.start()]);
        await Promise.all([first.drain(), second.drain()]);
        expect(fired).toHaveLength(1);

        await pool.query(
          `update slopmissle_scheduler_schedules
           set next_run_at = now() - interval '1 millisecond', lease_owner = 'dead-worker', lease_until = now() - interval '1 second'
           where id = $1`,
          [scheduleId],
        );
        await second.start();
        await second.drain();
        expect(fired).toHaveLength(2);
        expect(fired[1]).toContain("second:");
      } finally {
        await first.close();
        await second.close();
        await pool.query("delete from slopmissle_scheduler_schedules where id = $1", [scheduleId]);
        await pool.end();
      }
    },
  );
});
