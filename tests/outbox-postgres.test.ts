import { describe, expect, it } from "vitest";
import { Pool } from "pg";
import {
  createPostgresOutboxAdapter,
  createPostgresOutboxStore,
  postgresOutboxSchema,
  type PostgresOutboxClient,
} from "@slopmissle/outbox-postgres";

describe("PostgreSQL transactional outbox", () => {
  it("renews from database time even when the caller clock is skewed", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    const client: PostgresOutboxClient = { async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      queries.push({ text, ...(values ? { values } : {}) });
      if (text.includes("for update skip locked")) return { rows: [{ id: "skew", event_name: "Changed", payload: {}, attempts: 1, occurred_at: new Date(), max_attempts: 2 } as unknown as Row] };
      if (text.includes("set lease_until = greatest")) return { rows: [{ id: "skew" } as unknown as Row] };
      return { rows: [] };
    } };
    const store = await createPostgresOutboxStore({ client, initializeSchema: false, leaseMs: 30_000 });
    const claim = (await store.claim(["Changed"], { worker: "x", limit: 1, now: Date.now(), signal: new AbortController().signal }))[0]!;
    await expect(claim.lease!.renew(0)).resolves.toBe(true);
    expect(queries.at(-1)).toMatchObject({ values: ["skew", expect.any(String), 30_000] });
    expect(queries.at(-1)!.text).toContain("now() + ($3::integer * interval '1 millisecond')");
  });

  it("leases, delivers, and completes a durable event", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    let claimed = false;
    const client: PostgresOutboxClient = {
      async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
        queries.push({ text, ...(values ? { values } : {}) });
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{
            id: "event-1", event_name: "Changed", payload: { id: "record-1" }, attempts: 1,
            occurred_at: "2026-08-05T12:00:00.000Z", max_attempts: 3,
          } as unknown as Row] };
        }
        if (text.includes("insert into slopmissle_outbox_attempts")) return { rows: [{ event_id: "event-1" } as unknown as Row] };
        if (text.includes("select id from completed_event")) return { rows: [{ id: "event-1" } as unknown as Row] };
        return { rows: [] };
      },
    };
    const adapter = await createPostgresOutboxAdapter({ client, instanceId: "worker-a", pollIntervalMs: 60_000, leaseMs: 30_000 });
    const delivered: string[] = [];
    adapter.register(["Changed"], async (event) => { delivered.push(`${event.id}:${event.attempt}`); });
    await adapter.start();
    await adapter.drain();
    expect(queries[0]!.text).toBe(postgresOutboxSchema);
    expect(queries.some((query) => query.text.includes("for update skip locked"))).toBe(true);
    expect(queries.some((query) => query.text.includes("lease_until > now()"))).toBe(true);
    expect(queries.some((query) => query.text.includes("status = 'succeeded'"))).toBe(true);
    expect(delivered).toEqual(["event-1:1"]);
    await adapter.close();
  });

  it("dead-letters exhausted events and supports explicit redrive", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    let claimed = false;
    const client: PostgresOutboxClient = {
      async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
        queries.push({ text, ...(values ? { values } : {}) });
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{ id: "event-dead", event_name: "Changed", payload: {}, attempts: 2, occurred_at: new Date(), max_attempts: 2 } as unknown as Row] };
        }
        if (text.includes("insert into slopmissle_outbox_attempts")) return { rows: [{ event_id: "event-dead" } as unknown as Row] };
        if (text.includes("select id from failed_event")) return { rows: [{ id: "event-dead" } as unknown as Row] };
        if (text.includes("where id = $1 and status = 'dead' returning id")) return { rows: [{ id: "event-dead" } as unknown as Row] };
        return { rows: [] };
      },
    };
    const adapter = await createPostgresOutboxAdapter({ client, pollIntervalMs: 60_000 });
    adapter.register(["Changed"], async () => { throw new Error("private payload must not appear"); });
    await adapter.start();
    await adapter.drain();
    const failure = queries.find((query) => query.text.includes("status = $3"));
    expect(failure?.values?.[2]).toBe("dead");
    expect(await adapter.redrive("event-dead")).toBe(true);
    await adapter.close();
  });

  it("uses one atomic completion statement and surfaces lost leases", async () => {
    const queries: string[] = [];
    let claimed = false;
    let ownsLease = true;
    const client: PostgresOutboxClient = {
      async query<Row extends Record<string, unknown>>(text: string) {
        queries.push(text);
        if (text.includes("for update skip locked") && !claimed) {
          claimed = true;
          return { rows: [{ id: "event-atomic", event_name: "Changed", payload: {}, attempts: 1, occurred_at: new Date(), max_attempts: 2 } as unknown as Row] };
        }
        if (text.includes("insert into slopmissle_outbox_attempts")) return { rows: [{ event_id: "event-atomic" } as unknown as Row] };
        if (text.includes("select id from completed_event")) return { rows: ownsLease ? [{ id: "event-atomic" } as unknown as Row] : [] };
        return { rows: [] };
      },
    };
    const adapter = await createPostgresOutboxAdapter({ client, pollIntervalMs: 60_000 });
    adapter.register(["Changed"], async () => undefined);
    await adapter.start();
    await adapter.drain();
    expect(queries.filter((sql) => sql.includes("completed_event"))).toHaveLength(1);
    expect(queries.some((sql) => sql.startsWith("update slopmissle_outbox_attempts set status = 'succeeded'"))).toBe(false);
    await adapter.close();

    claimed = false;
    ownsLease = false;
    const lost = await createPostgresOutboxAdapter({ client, pollIntervalMs: 60_000 });
    lost.register(["Changed"], async () => undefined);
    await lost.start();
    await lost.drain();
    expect(lost.health()).toMatchObject({ status: "degraded", message: "Outbox lease was lost: event-atomic" });
    await lost.close();
  });

  it.runIf(Boolean(process.env.TEST_POSTGRES_SCHEDULER_URL))(
    "recovers after restart and coordinates competing PostgreSQL workers",
    async () => {
      const pool = new Pool({ connectionString: process.env.TEST_POSTGRES_SCHEDULER_URL! });
      const eventId = `event-live-${Date.now()}`;
      const writer = await createPostgresOutboxAdapter({ client: pool as unknown as PostgresOutboxClient, instanceId: "writer" });
      const transaction = await pool.connect();
      const transactionWriter = await createPostgresOutboxAdapter({ client: transaction as unknown as PostgresOutboxClient, instanceId: "transaction-writer", initializeSchema: false });
      await transaction.query("begin");
      await transactionWriter.enqueue("Changed", { id: "rolled-back" }, { id: `${eventId}-rollback`, maxAttempts: 3 });
      await transaction.query("rollback");
      expect((await pool.query("select id from slopmissle_outbox_events where id = $1", [`${eventId}-rollback`])).rows).toEqual([]);
      await transaction.query("begin");
      await transactionWriter.enqueue("Changed", { id: "record-1" }, { id: eventId, maxAttempts: 3 });
      await transaction.query("commit");
      await transactionWriter.close();
      transaction.release();
      await writer.close();
      const delivered: string[] = [];
      const first = await createPostgresOutboxAdapter({ client: pool as unknown as PostgresOutboxClient, instanceId: "first", pollIntervalMs: 60_000 });
      const second = await createPostgresOutboxAdapter({ client: pool as unknown as PostgresOutboxClient, instanceId: "second", pollIntervalMs: 60_000 });
      first.register(["Changed"], async (event) => { delivered.push(`first:${event.id}`); });
      second.register(["Changed"], async (event) => { delivered.push(`second:${event.id}`); });
      try {
        await Promise.all([first.start(), second.start()]);
        await Promise.all([first.drain(), second.drain()]);
        expect(delivered).toHaveLength(1);
        const result = await pool.query<{ status: string; attempts: number }>("select status, attempts from slopmissle_outbox_events where id = $1", [eventId]);
        expect(result.rows).toEqual([{ status: "succeeded", attempts: 1 }]);
      } finally {
        await first.close(); await second.close();
        await pool.query("delete from slopmissle_outbox_events where id = $1", [eventId]);
        await pool.end();
      }
    },
  );
});
