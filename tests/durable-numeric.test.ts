import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  createPostgresOutboxAdapter,
  createPostgresOutboxStore,
  type PostgresOutboxClient,
} from "@slopmissle/outbox-postgres";
import {
  createPostgresSchedulerAdapter,
  createPostgresSchedulerStore,
  type PostgresSchedulerClient,
} from "@slopmissle/scheduler-postgres";
import {
  createPostgresProcessStore,
  type PostgresProcessClient,
} from "@slopmissle/process-postgres";
import { createSqliteOutboxAdapter, createSqliteOutboxStore } from "@slopmissle/outbox-sqlite";
import { createSqliteSchedulerAdapter, createSqliteSchedulerStore } from "@slopmissle/scheduler-sqlite";
import { createSqliteProcessStore } from "@slopmissle/process-sqlite";
import {
  createMemoryRuntimeProcessStore,
  createRuntimeProcessEngine,
  createRuntimeProcessWorker,
  createRuntimeWorkRunner,
  executeRuntimeClaimedWork,
  validateRuntimeProcessInstance,
  type RuntimeProcessInstance,
  type RuntimeScheduleDefinition,
  type RuntimeLeasedProcessStore,
} from "@slopmissle/runtime";
import type { Expression, TypeExpression } from "@slopmissle/ir";

const schedule: RuntimeScheduleDefinition = {
  id: "schedule.numeric", name: "Numeric", timing: "interval", expression: "1h", timezone: "UTC",
  missedRuns: "all", overlap: "queue", workflowId: "workflow.numeric", jobs: ["Run"], failurePolicy: "halt",
};

const processRecord = (overrides: Partial<RuntimeProcessInstance> = {}): RuntimeProcessInstance => ({
  id: "process-1", processId: "process.numeric", processName: "Numeric", state: "waiting", status: "running",
  input: {}, version: 0, createdAt: 1, updatedAt: 1, completedOperations: [], history: [], ...overrides,
});

describe("durable PostgreSQL store branch contracts", () => {
  it("exercises every outbox store operation and loss result without a database", async () => {
    await expect(createPostgresOutboxStore({})).rejects.toThrow("configuration is required");
    const queued: Array<Record<string, unknown>[]> = [];
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    const client: PostgresOutboxClient = { async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      queries.push({ text, ...(values ? { values } : {}) });
      return { rows: (queued.shift() ?? []) as Row[] };
    } };
    await expect(createPostgresOutboxStore({ client, initializeSchema: false, leaseMs: 2_999 })).rejects.toThrow("at least 3000");
    await expect(createPostgresOutboxStore({ client, initializeSchema: false, maxAttempts: 0 })).rejects.toThrow("positive integer");
    await expect(createPostgresOutboxStore({ client, initializeSchema: false, backoffMs: 0 })).rejects.toThrow("positive integer");
    const now = new Date("2026-08-09T00:00:00.000Z");
    const store = await createPostgresOutboxStore({ client, initializeSchema: false, instanceId: "pg", leaseMs: 3_000, backoff: "fixed", now: () => now });
    await expect(store.enqueue("", {})).rejects.toThrow("name is required");
    await expect(store.enqueue("Event", {}, { id: "" })).rejects.toThrow("id is required");
    await expect(store.enqueue("Event", {}, { occurredAt: new Date(Number.NaN) })).rejects.toThrow("valid Date");
    await expect(store.enqueue("Event", undefined)).rejects.toThrow("JSON-serializable");
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    await expect(store.enqueue("Event", cyclic)).rejects.toThrow("JSON-serializable");
    queued.push([]);
    await expect(store.enqueue("Event", { ok: true }, { id: "event", maxAttempts: 2 })).resolves.toBe("event");

    queued.push([{ id: "event", event_name: "Event", payload: {}, attempts: 1, occurred_at: now, max_attempts: 2 }]);
    const claim = (await store.claim(["Event"], { worker: "w", limit: 1, now: now.getTime(), signal: new AbortController().signal }))[0]!;
    queued.push([]); await expect(claim.lease!.renew(0)).resolves.toBe(false);
    queued.push([{ id: "event" }]); await expect(claim.lease!.renew(0)).resolves.toBe(true);
    queued.push([]); await expect(claim.begin()).rejects.toThrow("lease was lost");
    queued.push([{ event_id: "event" }]); await claim.begin();
    queued.push([]); await expect(claim.succeed()).rejects.toThrow("lease was lost");
    queued.push([{ id: "event" }]); await claim.succeed();
    queued.push([]); await expect(claim.fail(new Error("retry"))).rejects.toThrow("lease was lost");
    queued.push([{ id: "event" }]); await claim.fail(new Error("retry"));
    queued.push([]); await claim.release!();
    queued.push([]); await expect(store.redrive("missing")).resolves.toBe(false);
    queued.push([{ id: "event" }]); await expect(store.redrive("event")).resolves.toBe(true);
    await store.close();
    const ownedOutbox = await createPostgresOutboxStore({ poolConfig: {}, initializeSchema: false });
    await ownedOutbox.close();
    const ownedScheduler = await createPostgresSchedulerStore({ poolConfig: {}, initializeSchema: false });
    await ownedScheduler.close();
    expect(queries.some(({ text }) => text.includes("status = 'pending'"))).toBe(true);

    const adapter = await createPostgresOutboxAdapter({ client, initializeSchema: false, pollIntervalMs: 1, batchSize: 1, now: () => now, onError: vi.fn() });
    await adapter.close();
    const preflightCalls = queries.length;
    await expect(createPostgresOutboxAdapter({ client, pollIntervalMs: 0 })).rejects.toThrow("positive integer");
    expect(queries).toHaveLength(preflightCalls);
    await expect(createPostgresOutboxAdapter({ client, initializeSchema: false, batchSize: 0 })).rejects.toThrow("positive integer");
  });

  it("exercises every scheduler store completion, skip, and ownership result", async () => {
    await expect(createPostgresSchedulerStore({})).rejects.toThrow("configuration is required");
    const queued: Array<Record<string, unknown>[]> = [];
    const queries: string[] = [];
    const client: PostgresSchedulerClient = { async query<Row extends Record<string, unknown>>(text: string) {
      queries.push(text); return { rows: (queued.shift() ?? []) as Row[] };
    } };
    await expect(createPostgresSchedulerStore({ client, initializeSchema: false, leaseMs: 0 })).rejects.toThrow("positive integer");
    const store = await createPostgresSchedulerStore({ client, initializeSchema: false, leaseMs: 3_000, instanceId: "pg" });
    queued.push([]); await store.upsert(schedule, 0);
    queued.push([{ id: schedule.id, definition: JSON.stringify(schedule), due_at: new Date(0) }]);
    const claim = (await store.claim([schedule.id], { worker: "w", limit: 1, now: 0, signal: new AbortController().signal }))[0]!;
    queued.push([]); await expect(claim.lease!.renew(0)).resolves.toBe(false);
    queued.push([{ id: schedule.id }]); await expect(claim.lease!.renew(0)).resolves.toBe(true);
    queued.push([]); await expect(claim.begin("occ", 0)).rejects.toThrow("lease was lost");
    queued.push([{ occurrence_id: "occ" }]); await claim.begin("occ", 0);
    const completion = { occurrenceDueAt: 0, completedAt: 1, status: "failed" as const, error: "x", nextRunAt: 2 };
    queued.push([]); await expect(claim.complete(completion)).rejects.toThrow("lease was lost");
    queued.push([{ id: schedule.id }]); await claim.complete(completion);
    queued.push([]); await expect(claim.skip!(2, 1)).rejects.toThrow("lease was lost");
    queued.push([{ id: schedule.id }]); await claim.skip!(2, 1);
    queued.push([]); await claim.release!();
    await store.close();
    expect(queries.some((text) => text.includes("lease_owner = null"))).toBe(true);
    const adapter = await createPostgresSchedulerAdapter({ client, initializeSchema: false, pollIntervalMs: 1, batchSize: 1, now: () => new Date(), onError: vi.fn() });
    await adapter.close();
    const preflightCalls = queries.length;
    await expect(createPostgresSchedulerAdapter({ client, pollIntervalMs: 0 })).rejects.toThrow("positive integer");
    expect(queries).toHaveLength(preflightCalls);
    await expect(createPostgresSchedulerAdapter({ client, initializeSchema: false, batchSize: 0 })).rejects.toThrow("positive integer");
  });

  it("covers PostgreSQL process persistence, listing, claiming, and corrupt records", async () => {
    await expect(createPostgresProcessStore({})).rejects.toThrow("configuration is required");
    const queued: Array<Record<string, unknown>[]> = [];
    const client: PostgresProcessClient = { async query<Row extends Record<string, unknown>>() {
      return { rows: (queued.shift() ?? []) as Row[] };
    } };
    await expect(createPostgresProcessStore({ client, initializeSchema: false, leaseMs: 0 })).rejects.toThrow("positive integer");
    const store = await createPostgresProcessStore({ client, initializeSchema: false, instanceId: "pg", leaseMs: 300, now: () => new Date(5) });
    const rich = processRecord({ runnableAt: 2, timeout: { id: "t", state: "waiting", dueAt: 3, operation: "Expire", operationId: "op", goto: "done" }, pendingActivity: { id: "a", kind: "operation", operation: "Run", operationId: "op" } });
    queued.push([{ id: rich.id }]); await expect(store.insert(rich)).resolves.toBe(true);
    queued.push([]); await expect(store.insert(processRecord())).resolves.toBe(false);
    queued.push([{ record: JSON.stringify(rich) }]); await expect(store.load(rich.id)).resolves.toMatchObject({ id: rich.id });
    queued.push([{ record: structuredClone(rich) }]); await expect(store.load(rich.id)).resolves.toMatchObject({ id: rich.id });
    queued.push([]); await expect(store.load("missing")).resolves.toBeUndefined();
    queued.push([{ record: "{" }]); await expect(store.load("bad")).rejects.toThrow("not decodable");
    queued.push([{ id: rich.id }]); await expect(store.compareAndSet(rich.id, 0, rich)).resolves.toBe(true);
    queued.push([]); await expect(store.compareAndSet(rich.id, 0, processRecord({ status: "compensating" }))).resolves.toBe(false);
    for (const operation of [
      () => store.listRecoverable(1), () => store.listDueTimeouts(5, 1), () => store.listRunnable(5, 1),
      () => store.claimRecoverable(5, 300, 1), () => store.claimDueTimeouts(5, 300, 1), () => store.claimRunnable(5, 300, 1),
    ]) { queued.push([{ record: rich }]); await expect(operation()).resolves.toHaveLength(1); }
    expect(() => store.listRecoverable(0)).toThrow("positive integer");
    await expect(store.claimRunnable(5, 0, 1)).rejects.toThrow("positive integer");
    queued.push([]); await expect(store.renewLease(rich.id, 0)).resolves.toBe(false);
    queued.push([{ id: rich.id }]); await expect(store.renewLease(rich.id, 0)).resolves.toBe(true);
    queued.push([]); await store.releaseLease(rich.id);
    await store.close();
    const owned = await createPostgresProcessStore({ poolConfig: {}, initializeSchema: false });
    await owned.close();
  });
});

describe("durable SQLite store alternatives", () => {
  it("validates SQLite options and covers owned/default adapter lifecycles", async () => {
    await expect(createSqliteOutboxStore({})).rejects.toThrow("client or path");
    await expect(createSqliteOutboxStore({ path: ":memory:", leaseMs: 0 })).rejects.toThrow("positive integer");
    await expect(createSqliteOutboxStore({ path: ":memory:", leaseMs: 2_999 })).rejects.toThrow("at least 3000");
    await expect(createSqliteOutboxStore({ path: ":memory:", maxAttempts: 0 })).rejects.toThrow("positive integer");
    await expect(createSqliteOutboxStore({ path: ":memory:", backoffMs: 0 })).rejects.toThrow("positive integer");
    const outbox = await createSqliteOutboxStore({ path: ":memory:", leaseMs: 3_000 });
    await expect(outbox.enqueue("E", {}, { id: "" })).rejects.toThrow("id is required");
    await expect(outbox.enqueue("E", {}, { occurredAt: new Date(Number.NaN) })).rejects.toThrow("valid Date");
    await outbox.close();
    const outboxAdapter = await createSqliteOutboxAdapter({ path: ":memory:", leaseMs: 3_000, pollIntervalMs: 1, batchSize: 1, onError: vi.fn() });
    await outboxAdapter.close();
    const outboxPreflight = vi.fn();
    await expect(createSqliteOutboxAdapter({ client: { exec: outboxPreflight, prepare: () => { throw new Error("acquired"); } }, pollIntervalMs: 0 })).rejects.toThrow("positive integer");
    expect(outboxPreflight).not.toHaveBeenCalled();
    await expect(createSqliteOutboxAdapter({ path: ":memory:", leaseMs: 3_000, batchSize: 0 })).rejects.toThrow("positive integer");

    await expect(createSqliteSchedulerStore({})).rejects.toThrow("client or path");
    await expect(createSqliteSchedulerStore({ path: ":memory:", leaseMs: 0 })).rejects.toThrow("positive integer");
    await expect(createSqliteSchedulerStore({ path: ":memory:", leaseMs: 2_999 })).rejects.toThrow("at least 3000");
    const scheduler = await createSqliteSchedulerStore({ path: ":memory:", leaseMs: 3_000 });
    await scheduler.upsert(schedule, Date.now());
    await scheduler.close();
    const schedulerAdapter = await createSqliteSchedulerAdapter({ path: ":memory:", leaseMs: 3_000, pollIntervalMs: 1, batchSize: 1, now: () => new Date(), onError: vi.fn() });
    await schedulerAdapter.close();
    const schedulerPreflight = vi.fn();
    await expect(createSqliteSchedulerAdapter({ client: { exec: schedulerPreflight, prepare: () => { throw new Error("acquired"); } }, pollIntervalMs: 0 })).rejects.toThrow("positive integer");
    expect(schedulerPreflight).not.toHaveBeenCalled();
    await expect(createSqliteSchedulerAdapter({ path: ":memory:", leaseMs: 3_000, batchSize: 0 })).rejects.toThrow("positive integer");

    await expect(createSqliteProcessStore({})).rejects.toThrow("client or path");
    await expect(createSqliteProcessStore({ path: ":memory:", leaseMs: 0 })).rejects.toThrow("positive integer");
    const process = await createSqliteProcessStore({ path: ":memory:" });
    await expect(process.load("missing")).resolves.toBeUndefined();
    await expect(process.insert(processRecord())).resolves.toBe(true);
    await expect(process.insert(processRecord())).resolves.toBe(false);
    await expect(process.compareAndSet("missing", 0, processRecord())).resolves.toBe(false);
    await process.close();
  });

  it("covers outbox rollback and release with real SQLite", async () => {
    const db = new DatabaseSync(":memory:");
    const store = await createSqliteOutboxStore({ client: db, instanceId: "sqlite", leaseMs: 3_000 });
    await store.enqueue("Event", {}, { id: "release" });
    const context = { worker: "w", limit: 1, now: Date.now(), signal: new AbortController().signal };
    const claim = (await store.claim(["Event"], context))[0]!;
    await claim.release!();
    expect((db.prepare("select status from slopmissle_outbox_events where id='release'").get() as { status: string }).status).toBe("pending");
    db.prepare("update slopmissle_outbox_events set payload='null' where id='release'").run();
    expect(store.claim(["Event"], { ...context, now: Date.now() + 1 })).toHaveLength(1);
    await store.close(); db.close();
    const executed: string[] = [];
    const corrupt = await createSqliteOutboxStore({ client: {
      exec: (sql) => { executed.push(sql); },
      prepare: (sql) => ({ all: () => sql.startsWith("select id") ? [{ id: "x", event_name: "E", payload: "{", attempts: 0, max_attempts: 1, occurred_at: "x" }] : [], get: () => undefined, run: () => ({ changes: 1 }) }),
    }, initializeSchema: false, leaseMs: 3_000 });
    expect(() => corrupt.claim(["E"], context)).toThrow();
    expect(executed).toContain("rollback");

    const noChange = await createSqliteOutboxStore({ client: {
      exec() {}, prepare: (sql) => ({ all: () => sql.startsWith("select id") ? [{ id: "x", event_name: "E", payload: "{}", attempts: 0, max_attempts: 1, occurred_at: "x" }] : [], get: () => undefined, run: () => ({ changes: 0n }) }),
    }, initializeSchema: false, leaseMs: 3_000 });
    expect(noChange.claim(["E"], context)).toEqual([]);

    const failedDb = new DatabaseSync(":memory:");
    const fixed = await createSqliteOutboxStore({ client: failedDb, instanceId: "fixed", leaseMs: 3_000, backoff: "fixed" });
    await fixed.enqueue("E", {}, { id: "failed", maxAttempts: 2 });
    const failedClaim = (await fixed.claim(["E"], { ...context, now: Date.now() + 1 }))[0]!;
    await failedClaim.begin();
    failedDb.prepare("update slopmissle_outbox_events set lease_until='1970-01-01T00:00:00.000Z' where id='failed'").run();
    expect(() => failedClaim.fail(new Error("failure"))).toThrow("lease was lost");
    await fixed.close(); failedDb.close();
  });

  it("covers scheduler skip, release, completion rollback, empty claims, and adapter validation", async () => {
    const db = new DatabaseSync(":memory:");
    const store = await createSqliteSchedulerStore({ client: db, instanceId: "sqlite", leaseMs: 3_000, now: () => new Date() });
    expect(await store.claim([], { worker: "w", limit: 1, now: 0, signal: new AbortController().signal })).toEqual([]);
    await store.upsert(schedule, Date.now());
    const context = { worker: "w", limit: 1, now: Date.now(), signal: new AbortController().signal };
    let claim = (await store.claim([schedule.id], context))[0]!;
    await claim.release!();
    claim = (await store.claim([schedule.id], context))[0]!;
    await claim.skip!(Date.now() + 1_000, Date.now());
    await store.upsert({ ...schedule, expression: "2h" }, Date.now());
    claim = (await store.claim([schedule.id], { ...context, now: Date.now() + 1 }))[0]!;
    await claim.begin("occ", claim.dueAt);
    db.prepare("update slopmissle_scheduler_schedules set lease_until=0 where id=?1").run(schedule.id);
    expect(() => claim.complete({ occurrenceDueAt: claim.dueAt, completedAt: Date.now(), status: "succeeded", nextRunAt: Date.now() + 1_000 })).toThrow("lease was lost");

    await store.upsert({ ...schedule, expression: "3h" }, Date.now());
    const scheduleMismatch = (await store.claim([schedule.id], { ...context, now: Date.now() + 1 }))[0]!;
    await scheduleMismatch.begin("occ-mismatch", scheduleMismatch.dueAt);
    db.prepare("update slopmissle_scheduler_schedules set next_run_at=next_run_at+1 where id=?1").run(schedule.id);
    expect(() => scheduleMismatch.complete({ occurrenceDueAt: scheduleMismatch.dueAt, completedAt: Date.now(), status: "succeeded", nextRunAt: Date.now() + 1_000 })).toThrow("lease was lost");

    await store.upsert({ ...schedule, expression: "4h" }, Date.now());
    db.prepare("update slopmissle_scheduler_schedules set lease_until=0 where id=?1").run(schedule.id);
    const staleSkip = (await store.claim([schedule.id], { ...context, now: Date.now() + 1 }))[0]!;
    db.prepare("update slopmissle_scheduler_schedules set lease_until=0 where id=?1").run(schedule.id);
    expect(() => staleSkip.skip!(Date.now() + 1_000, Date.now())).toThrow("lease was lost");
    await store.close(); db.close();
    const rolledBack: string[] = [];
    const failing = await createSqliteSchedulerStore({ client: {
      exec: (sql) => { rolledBack.push(sql); },
      prepare: () => ({ all: () => { throw new Error("select failed"); }, run: () => ({ changes: 0 }) }),
    }, initializeSchema: false, leaseMs: 3_000 });
    await expect(failing.claim([schedule.id], context)).rejects.toThrow("select failed");
    expect(rolledBack).toContain("rollback");
  });

  it("covers SQLite process list/claim/release families and rollback", async () => {
    const db = new DatabaseSync(":memory:");
    const store = await createSqliteProcessStore({ client: db, instanceId: "sqlite", leaseMs: 300, now: () => 10 });
    const record = processRecord({ runnableAt: 1, timeout: { id: "t", state: "waiting", dueAt: 1, operation: "Expire", operationId: "op", goto: "done" } });
    await store.insert(record);
    await expect(store.listRecoverable(1)).resolves.toHaveLength(1);
    await expect(store.listDueTimeouts(1, 1)).resolves.toHaveLength(1);
    await expect(store.listRunnable(1, 1)).resolves.toHaveLength(1);
    await expect(store.claimRecoverable(1, 300, 1)).resolves.toHaveLength(1);
    await store.releaseLease(record.id);
    await expect(store.claimDueTimeouts(1, 300, 1)).resolves.toHaveLength(1);
    await store.releaseLease(record.id);
    await expect(store.claimRunnable(1, 300, 1)).resolves.toHaveLength(1);
    await store.releaseLease(record.id);
    await store.close(); db.close();
    const executed: string[] = [];
    const corrupt = await createSqliteProcessStore({ client: {
      exec: (sql) => { executed.push(sql); },
      prepare: (sql) => ({ all: () => sql.startsWith("select id") ? [{ id: "x", record: "{" }] : [], get: () => undefined, run: () => ({ changes: 1 }) }),
    }, initializeSchema: false, leaseMs: 300 });
    await expect(corrupt.claimRunnable(1, 300, 1)).rejects.toThrow("not valid JSON");
    expect(executed).toContain("rollback");
  });
});

describe("durable runtime validation and runner alternatives", () => {
  it("executes the complete process guard expression and input type algebras", async () => {
    const lit = (value: unknown): Expression => ({ kind: "literal", value } as Expression);
    const path = (root: string, ...segments: string[]): Expression => ({ kind: "path", root, segments } as unknown as Expression);
    const binary = (operator: string, left: Expression, right: Expression): Expression => ({ kind: "binary", operator, left, right } as Expression);
    const expressions: Expression[] = [
      lit(true), path("input", "truth"),
      binary("and", lit(true), lit(true)), binary("or", lit(false), lit(true)),
      binary("==", lit(1), lit(1)), binary("!=", lit(1), lit(2)), binary("<", lit(1), lit(2)),
      binary("<=", lit(1), lit(1)), binary(">", lit(2), lit(1)), binary(">=", lit(1), lit(1)),
      binary("contains", lit([1, 2]), lit(2)), binary("contains", lit("abc"), lit("b")),
      binary("has", lit({ x: 1 }), lit("x")), binary("append", lit([1]), lit([2])),
      binary("append", lit([1]), lit(2)),
      binary("append", lit("a"), lit("b")), binary("+", lit(1), lit(2)), binary("-", lit(2), lit(1)),
      binary("*", lit(2), lit(2)), binary("/", lit(2), lit(2)),
      { kind: "unary", operator: "not", operand: lit(false) }, { kind: "unary", operator: "-", operand: lit(1) },
      { kind: "conditional", condition: lit(true), whenTrue: lit(true), whenFalse: lit(false) },
      { kind: "object", fields: [{ name: "x", value: lit(1) }] }, { kind: "list", items: [lit(1)] },
      ...(["count", "sum", "average", "minimum", "maximum"] as const).map((fn) => ({ kind: "aggregate", function: fn, operand: lit(fn === "count" ? [1] : [1, 2]) }) as Expression),
      { kind: "aggregate", function: "sum", operand: lit(3) },
    ];
    const eventNodes = expressions.map((_expression, index) => ({ id: `event.${index}`, kind: "event", name: `Event${index}` }));
    const processes = expressions.map((condition, index) => ({
      id: `process.${index}`, kind: "process", name: `Process${index}`, parameters: [{ name: "truth", valueType: { kind: "primitive", name: "boolean" } }],
      states: ["start", "done"], start: "start", transitions: [{ from: "start", to: "done", eventId: `event.${index}`, condition }], timeouts: [], compensations: [],
    }));
    const typeExpressions: Array<[TypeExpression, unknown]> = [
      [{ kind: "primitive", name: "string" }, "x"], [{ kind: "primitive", name: "date" }, "2026-01-01"],
      [{ kind: "primitive", name: "timestamp" }, "2026-01-01T00:00:00Z"], [{ kind: "primitive", name: "boolean" }, true],
      [{ kind: "primitive", name: "integer" }, 1], [{ kind: "primitive", name: "decimal" }, 1.5],
      [{ kind: "literal", value: "x" }, "x"], [{ kind: "optional", value: { kind: "primitive", name: "string" } }, undefined],
      [{ kind: "list", item: { kind: "primitive", name: "integer" } }, [1]], [{ kind: "reference", entityId: "entity.x" }, "id"],
      [{ kind: "object", fields: [{ name: "x", valueType: { kind: "primitive", name: "string" } }] }, { x: "x" }],
      [{ kind: "union", members: [{ kind: "literal", value: "a" }, { kind: "literal", value: "b" }] }, "b"],
      [{ kind: "named", typeId: "type.named" }, "named"],
    ];
    const typed = {
      id: "process.typed", kind: "process", name: "Typed",
      parameters: typeExpressions.map(([valueType], index) => ({ name: `p${index}`, valueType })), states: ["start"], start: "start", transitions: [], timeouts: [], compensations: [],
    };
    const application = { nodes: [
      ...eventNodes, ...processes, typed,
      { id: "type.named", kind: "type", name: "Named", value: { kind: "primitive", name: "string" } },
    ], edges: [] } as never;
    const engine = createRuntimeProcessEngine(application, createMemoryRuntimeProcessStore(), { dispatch() {} });
    for (let index = 0; index < processes.length; index++) {
      const id = `instance-${index}`;
      await engine.start(processes[index]!.id, id, { truth: true });
      await expect(engine.signal(id, eventNodes[index]!.id, {})).resolves.toMatchObject({ state: "done", status: "completed" });
    }
    const input = Object.fromEntries(typeExpressions.map(([, value], index) => [`p${index}`, value]));
    await expect(engine.start("Typed", "typed", input)).resolves.toMatchObject({ id: "typed" });
    await expect(engine.start("Typed", "typed-missing", { ...input, p0: undefined })).rejects.toThrow("wrong type");
    const { p0: _missing, ...missingInput } = input;
    await expect(engine.start("Typed", "typed-required", missingInput)).rejects.toThrow("missing input");
    await expect(engine.start("Typed", "typed-extra", { ...input, extra: true })).rejects.toThrow("unknown input");
    await expect(engine.start("missing", "x", {})).rejects.toThrow("Unknown process");
    await expect(engine.get("missing")).resolves.toBeUndefined();

    const callProcess = { ...processes[0]!, id: "process.call", name: "Call", transitions: [{ ...processes[0]!.transitions[0]!, eventId: "event.call", condition: { kind: "call", target: { kind: "function", functionId: "fn" }, arguments: [] } }] };
    const callEngine = createRuntimeProcessEngine({ nodes: [callProcess], edges: [] } as never, createMemoryRuntimeProcessStore(), { dispatch() {} });
    await callEngine.start("Call", "call", { truth: true });
    await expect(callEngine.signal("call", "event.call", {})).rejects.toThrow("Function calls are not supported");

    const falseExpressions: Expression[] = [
      path("input", "truth", "nested"), binary("and", lit(false), lit(true)), binary("or", lit(false), lit(false)),
      { kind: "conditional", condition: lit(false), whenTrue: lit(true), whenFalse: lit(false) },
      { kind: "aggregate", function: "sum", operand: lit([]) },
    ];
    for (let index = 0; index < falseExpressions.length; index++) {
      const definition = { ...processes[0]!, id: `process.false.${index}`, name: `False${index}`, transitions: [{ ...processes[0]!.transitions[0]!, eventId: `event.false.${index}`, condition: falseExpressions[index]! }] };
      const falseEngine = createRuntimeProcessEngine({ nodes: [definition], edges: [] } as never, createMemoryRuntimeProcessStore(), { dispatch() {} });
      await falseEngine.start(definition.id, `false-${index}`, { truth: true });
      await expect(falseEngine.signal(`false-${index}`, `event.false.${index}`, {})).rejects.toThrow("cannot handle");
    }

    const invalidInputs: Array<[number, unknown]> = [
      [0, 1], [3, "true"], [4, 1.5], [5, Number.NaN], [6, "no"], [7, 1], [8, {}], [9, 1], [10, []], [10, Object.create({ x: "x" })], [10, { x: "x", extra: 1 }], [11, "c"], [12, 1],
    ];
    for (let index = 0; index < invalidInputs.length; index++) {
      const [parameter, value] = invalidInputs[index]!;
      await expect(engine.start("Typed", `typed-invalid-${index}`, { ...input, [`p${parameter}`]: value })).rejects.toThrow("wrong type");
    }

    const unsupportedDuration = { ...processes[0]!, id: "process.duration", name: "Duration", transitions: [], timeouts: [{ state: "start", after: { value: 1, unit: "fortnights" }, operation: "Expire", operationId: "expire", goto: "done" }] };
    const durationEngine = createRuntimeProcessEngine({ nodes: [unsupportedDuration], edges: [] } as never, createMemoryRuntimeProcessStore(), { dispatch() {} });
    await expect(durationEngine.start("Duration", "duration", { truth: true })).rejects.toThrow("Unsupported process duration unit");

    for (const [name, typeNode] of [
      ["MissingNamed", undefined],
      ["RecursiveNamed", { id: "type.loop", kind: "type", name: "Loop", value: { kind: "named", typeId: "type.loop" } }],
    ] as const) {
      const definition = {
        id: `process.${name}`, kind: "process", name, parameters: [{ name: "value", valueType: { kind: "named", typeId: typeNode?.id ?? "type.missing" } }],
        states: ["start"], start: "start", transitions: [], timeouts: [], compensations: [],
      };
      const namedEngine = createRuntimeProcessEngine({ nodes: [definition, ...(typeNode ? [typeNode] : [])], edges: [] } as never, createMemoryRuntimeProcessStore(), { dispatch() {} });
      await expect(namedEngine.start(name, `named-${name}`, { value: "x" })).rejects.toThrow("wrong type");
    }
  });

  it("validates malformed process record components and exercises memory store ordering", async () => {
    const base = processRecord({ history: [{ sequence: 1, at: 1, kind: "started", state: "waiting" }] });
    expect(validateRuntimeProcessInstance(base)).toBe(base);
    const nullPrototype = Object.assign(Object.create(null) as Record<string, unknown>, base, { input: Object.create(null) });
    expect(validateRuntimeProcessInstance(nullPrototype)).toBe(nullPrototype);
    for (const invalid of [
      null, [], Object.assign(Object.create({}), base), { ...base, id: "" }, { ...base, status: undefined }, { ...base, status: "other" }, { ...base, version: -1 },
      { ...base, createdAt: Number.NaN }, { ...base, runnableAt: Number.NaN }, { ...base, input: [] },
      { ...base, completedOperations: null }, { ...base, completedOperations: [null] },
      { ...base, history: [{ sequence: 0, at: 1, kind: "started", state: "waiting" }] },
      { ...base, timeout: {} }, { ...base, pendingActivity: { id: "a", operation: "x", operationId: "o", kind: "bad" } },
    ]) expect(() => validateRuntimeProcessInstance(invalid)).toThrow("Stored process record is invalid");
    const store = createMemoryRuntimeProcessStore();
    expect(await store.insert(base)).toBe(true);
    expect(await store.insert(base)).toBe(false);
    expect(await store.load("missing")).toBeUndefined();
    expect(await store.compareAndSet("missing", 0, base)).toBe(false);
    expect(await store.compareAndSet(base.id, 9, base)).toBe(false);
    expect(await store.compareAndSet(base.id, 0, { ...base, version: 1 })).toBe(true);
    expect(await store.listRecoverable(1)).toHaveLength(1);
    expect(await store.listDueTimeouts(1, 1)).toEqual([]);
    expect(await store.listRunnable(1, 1)).toEqual([]);
  });

  it("covers process worker projection, runnable claims, lease release precedence, and conflict exhaustion", async () => {
    const defaultWorker = createRuntimeProcessWorker({ claimRunnable: async () => [] } as never);
    await defaultWorker.stop();
    const workerClaims: number[] = [];
    const worker = createRuntimeProcessWorker({
      claimRunnable: async (_through: number, limit: number) => { workerClaims.push(limit); return []; },
    } as never, { name: "process-worker", pollIntervalMs: 1, batchSize: 1, now: () => 1, onError: vi.fn() });
    await worker.start(); await worker.drain();
    expect(workerClaims).toEqual([1]);

    const automatic = { id: "process.auto", kind: "process", name: "Auto", parameters: [], states: ["start", "done"], start: "start", transitions: [{ from: "start", to: "done" }], timeouts: [], compensations: [] };
    const application = { nodes: [automatic], edges: [] } as never;
    const memory = createMemoryRuntimeProcessStore();
    await memory.insert(processRecord({ id: "runnable", processId: automatic.id, processName: automatic.name, state: "start", runnableAt: 1 }));
    const engine = createRuntimeProcessEngine(application, memory, { dispatch() {} });
    const work = await engine.claimRunnable(1, 1);
    expect(work).toHaveLength(1);
    await work[0]!.execute(new AbortController().signal);
    await expect(engine.get("runnable")).resolves.toMatchObject({ state: "done", status: "completed" });

    const leasedMemory = createMemoryRuntimeProcessStore();
    await leasedMemory.insert(processRecord({ id: "leased", processId: automatic.id, processName: automatic.name, state: "start", runnableAt: 1 }));
    const releases: string[] = [];
    const leased: RuntimeLeasedProcessStore = {
      ...leasedMemory,
      claimRecoverable: (_through, _lease, limit) => leasedMemory.listRecoverable(limit),
      claimDueTimeouts: (through, _lease, limit) => leasedMemory.listDueTimeouts(through, limit),
      claimRunnable: (through, _lease, limit) => leasedMemory.listRunnable(through, limit),
      renewLease: async () => true,
      releaseLease: async (id) => { releases.push(id); },
    };
    const leasedEngine = createRuntimeProcessEngine(application, leased, { dispatch() {} }, { leaseMs: 300 });
    const leasedWork = await leasedEngine.claimRunnable(1, 1);
    expect(leasedWork[0]!.lease).toBeDefined();
    await expect(leasedWork[0]!.lease!.renew(301)).resolves.toBe(true);
    await leasedWork[0]!.execute(new AbortController().signal);
    expect(releases).toContain("leased");

    const releaseFailure = new Error("release failed");
    await leasedMemory.insert(processRecord({ id: "release-candidate", processId: automatic.id, processName: automatic.name, state: "start" }));
    const releaseStore: RuntimeLeasedProcessStore = { ...leased, releaseLease: async () => { throw releaseFailure; } };
    const releaseEngine = createRuntimeProcessEngine(application, releaseStore, { dispatch() {} }, { leaseMs: 300 });
    await expect(releaseEngine.recover()).rejects.toBe(releaseFailure);
    await expect(releaseEngine.start("Auto", "release-start", {})).rejects.toBe(releaseFailure);
    await expect(releaseEngine.signal("missing", "event", {})).rejects.toThrow("Unknown process instance");

    const conflicts = createMemoryRuntimeProcessStore();
    const conflictStore = { ...conflicts, compareAndSet: async () => false };
    const conflictEngine = createRuntimeProcessEngine(application, conflictStore, { dispatch() {} }, { maximumConflicts: 1 });
    await expect(conflictEngine.start("Auto", "conflict", {})).rejects.toThrow("exceeded optimistic conflict retries");
    await conflicts.insert(processRecord({ id: "fail-conflict", processId: automatic.id, processName: automatic.name, state: "start" }));
    await expect(conflictEngine.fail("fail-conflict", "failed")).rejects.toThrow("exceeded optimistic conflict retries");

    const operationProcess = { ...automatic, id: "process.operation", name: "Operation", transitions: [{ from: "start", to: "done", eventId: "event.run", operation: "Run", operationId: "operation.run" }] };
    const operationMemory = createMemoryRuntimeProcessStore();
    const lostLeaseStore: RuntimeLeasedProcessStore = {
      ...operationMemory,
      claimRecoverable: (_through, _lease, limit) => operationMemory.listRecoverable(limit),
      claimDueTimeouts: (through, _lease, limit) => operationMemory.listDueTimeouts(through, limit),
      claimRunnable: (through, _lease, limit) => operationMemory.listRunnable(through, limit),
      renewLease: async () => false, releaseLease: async () => undefined,
    };
    const lostLeaseEngine = createRuntimeProcessEngine({ nodes: [operationProcess], edges: [] } as never, lostLeaseStore, { dispatch() {} }, { leaseMs: 300 });
    await lostLeaseEngine.start("Operation", "lost-operation", {});
    await expect(lostLeaseEngine.signal("lost-operation", "event.run", {})).rejects.toThrow("lease was lost");

    const pendingMemory = createMemoryRuntimeProcessStore();
    await pendingMemory.insert(processRecord({ id: "pending-conflict", processId: operationProcess.id, processName: operationProcess.name, state: "done", pendingActivity: { id: "activity", kind: "operation", operation: "Run", operationId: "operation.run" }, runnableAt: 1 }));
    const pendingEngine = createRuntimeProcessEngine({ nodes: [operationProcess], edges: [] } as never, { ...pendingMemory, compareAndSet: async () => false }, { dispatch() {} }, { maximumConflicts: 1 });
    await expect(pendingEngine.recover()).rejects.toThrow("exceeded optimistic conflict retries");

    const compensationProcess = { ...automatic, id: "process.comp", name: "Comp", transitions: [], compensations: [{ operation: "Run", operationId: "operation.run", compensateWith: "Undo", compensatorId: "operation.undo" }] };
    const compensationMemory = createMemoryRuntimeProcessStore();
    await compensationMemory.insert(processRecord({ id: "comp-empty", processId: compensationProcess.id, processName: compensationProcess.name, status: "compensating", runnableAt: 1 }));
    await compensationMemory.insert(processRecord({ id: "comp-work", processId: compensationProcess.id, processName: compensationProcess.name, status: "compensating", runnableAt: 1, completedOperations: [{ activityId: "done", operation: "Run", operationId: "operation.run", completedAt: 1 }] }));
    const compensationEngine = createRuntimeProcessEngine({ nodes: [compensationProcess], edges: [] } as never, { ...compensationMemory, compareAndSet: async () => false }, { dispatch() {} }, { maximumConflicts: 1 });
    await expect(compensationEngine.recover(1)).rejects.toThrow("exceeded optimistic conflict retries");
    await compensationMemory.compareAndSet("comp-empty", 0, { ...processRecord({ id: "comp-empty", processId: compensationProcess.id, processName: compensationProcess.name }), status: "completed", version: 1 });
    await expect(compensationEngine.recover(1)).rejects.toThrow("exceeded optimistic conflict retries");

    const timeoutProcess = { ...automatic, id: "process.due", name: "Due", transitions: [], timeouts: [{ state: "waiting", after: { value: 1, unit: "seconds" }, operation: "Expire", operationId: "operation.expire", goto: "done" }] };
    const timeoutMemory = createMemoryRuntimeProcessStore();
    const due = processRecord({ id: "due", processId: timeoutProcess.id, processName: timeoutProcess.name, timeout: { id: "timeout", state: "waiting", dueAt: 1, operation: "Expire", operationId: "operation.expire", goto: "done" }, runnableAt: 1 });
    await timeoutMemory.insert(due);
    const timeoutLeased: RuntimeLeasedProcessStore = {
      ...timeoutMemory,
      claimRecoverable: (_through, _lease, limit) => timeoutMemory.listRecoverable(limit),
      claimDueTimeouts: (through, _lease, limit) => timeoutMemory.listDueTimeouts(through, limit),
      claimRunnable: (through, _lease, limit) => timeoutMemory.listRunnable(through, limit),
      renewLease: async () => true, releaseLease: async () => undefined,
      compareAndSet: async () => false,
    };
    const timeoutEngine = createRuntimeProcessEngine({ nodes: [timeoutProcess], edges: [] } as never, timeoutLeased, { dispatch() {} }, { maximumConflicts: 1, leaseMs: 300 });
    await expect(timeoutEngine.runDueTimeouts(1, 1)).rejects.toThrow("exceeded optimistic conflict retries");
    const runnableDue = await timeoutEngine.claimRunnable(1, 1);
    await expect(runnableDue[0]!.execute(new AbortController().signal)).rejects.toThrow("exceeded optimistic conflict retries");

    expect(() => createRuntimeProcessEngine({ nodes: [automatic, { ...automatic }], edges: [] } as never, memory, { dispatch() {} })).toThrow("unique ids and names");
    const duplicateTimeout = { ...automatic, id: "process.timeout", name: "Timeout", transitions: [], timeouts: [
      { state: "start", after: { value: 1, unit: "seconds" }, operation: "A", operationId: "a", goto: "done" },
      { state: "start", after: { value: 2, unit: "seconds" }, operation: "B", operationId: "b", goto: "done" },
    ] };
    expect(() => createRuntimeProcessEngine({ nodes: [duplicateTimeout], edges: [] } as never, memory, { dispatch() {} })).toThrow("multiple timeouts");
  });

  it("covers runner validation, duplicate/oversized claims, wake, and direct abort paths", async () => {
    expect(() => createRuntimeWorkRunner({ name: "", source: { claim: () => [] } })).toThrow("name is required");
    expect(() => createRuntimeWorkRunner({ name: "x", pollIntervalMs: 0, source: { claim: () => [] } })).toThrow("positive integer");
    await expect(executeRuntimeClaimedWork({ id: "", execute() {} })).rejects.toThrow("id is required");
    await expect(executeRuntimeClaimedWork({ id: "x", lease: { durationMs: 0, renew: () => true }, execute() {} })).rejects.toThrow("positive integer");
    const aborted = new AbortController(); aborted.abort(new Error("stop"));
    let sawAbort = false;
    await executeRuntimeClaimedWork({ id: "x", execute(signal) { sawAbort = signal.aborted; } }, { signal: aborted.signal });
    expect(sawAbort).toBe(true);

    const errors: string[] = [];
    const runner = createRuntimeWorkRunner({
      name: "numeric", batchSize: 2, maxConcurrency: 2,
      setTimer: () => "timer", clearTimer: vi.fn(), onError: (error) => { errors.push(error.message); throw new Error("diagnostic"); },
      source: { claim: () => [
        { id: "same", execute: () => { throw "execute failure"; } },
        { id: "same", execute() {} },
      ] },
    });
    await runner.start();
    runner.wake();
    await Promise.resolve(); await Promise.resolve();
    expect(errors.some((message) => message.includes("duplicate claim"))).toBe(true);
    await runner.drain();
    await runner.drain();
    await runner.stop();

    const oversized = createRuntimeWorkRunner({ name: "oversized", batchSize: 1, source: { claim: () => [{ id: "1", execute() {} }, { id: "2", execute() {} }] } });
    await oversized.start();
    expect(oversized.health()).toMatchObject({ status: "degraded" });
    await oversized.stop();

    const emptyErrors: string[] = [];
    const empty = createRuntimeWorkRunner({ name: "empty", setTimer: () => "timer", source: { claim: () => [{ id: "", execute() {} }] }, onError: (error) => emptyErrors.push(error.message) });
    await empty.start();
    expect(emptyErrors).toContain("Runtime claimed work id is required");
    await empty.stop();

    let finish!: () => void;
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const duplicateErrors: string[] = [];
    const duplicate = createRuntimeWorkRunner({ name: "duplicate", setTimer: () => "timer", source: { claim: () => [{ id: "held", execute: () => held }] }, onError: (error) => duplicateErrors.push(error.message) });
    await duplicate.start();
    duplicate.wake();
    await Promise.resolve(); await Promise.resolve();
    expect(duplicateErrors.some((message) => message.includes("in-flight claim twice"))).toBe(true);
    finish();
    await duplicate.drain();
    duplicate.wake();
    await duplicate.start();
    await duplicate.start();
    await duplicate.stop();

    let heartbeat: (() => void) | undefined;
    const heartbeatErrors: string[] = [];
    let heartbeatClaimed = false;
    const heartbeatRunner = createRuntimeWorkRunner({
      name: "heartbeat-error", setTimer: () => "timer",
      setHeartbeat: (callback) => { heartbeat = callback; return "heartbeat"; }, clearHeartbeat: vi.fn(),
      onError: (error) => heartbeatErrors.push(error.message),
      source: { claim: () => heartbeatClaimed ? [] : (heartbeatClaimed = true, [{
        id: "leased", lease: { durationMs: 300, renew: async () => { throw new Error("renew failed"); } },
        execute: (signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })),
      }]) },
    });
    await heartbeatRunner.start();
    heartbeat?.();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    await heartbeatRunner.drain();
    expect(heartbeatErrors).toContain("renew failed");
  });
});
