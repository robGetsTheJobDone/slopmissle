import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { resolve } from "node:path";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import {
  createPostgresProcessStore,
  postgresProcessSchema,
  type PostgresProcessClient,
} from "@slopmissle/process-postgres";
import { createRuntimeProcessEngine, type RuntimeProcessInstance } from "@slopmissle/runtime";
import { orderFulfillmentSource } from "./fixtures/order-fulfillment-source.js";

function processRecord(overrides: Partial<RuntimeProcessInstance> = {}): RuntimeProcessInstance {
  return {
    id: "process-1",
    processId: "process.order-fulfillment",
    processName: "OrderFulfillment",
    state: "awaitingPayment",
    status: "running",
    input: { orderId: "order-1" },
    version: 0,
    createdAt: Date.parse("2026-08-05T12:00:00.000Z"),
    updatedAt: Date.parse("2026-08-05T12:00:00.000Z"),
    completedOperations: [],
    history: [],
    ...overrides,
  };
}

interface WorkerMessage { type: string; workerId: string; idempotencyKey?: string }

function workerOutput(child: ChildProcessWithoutNullStreams): {
  waitFor(type: string, timeoutMs?: number): Promise<WorkerMessage>;
  stderr(): string;
} {
  let stdout = "";
  let errors = "";
  const messages: WorkerMessage[] = [];
  const listeners = new Set<(message: WorkerMessage) => void>();
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => { errors += chunk; });
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk;
    while (stdout.includes("\n")) {
      const index = stdout.indexOf("\n");
      const line = stdout.slice(0, index).trim();
      stdout = stdout.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line) as WorkerMessage;
      messages.push(message);
      for (const listener of listeners) listener(message);
    }
  });
  return {
    waitFor(type, timeoutMs = 10_000) {
      const existing = messages.find((message) => message.type === type);
      if (existing) return Promise.resolve(existing);
      return new Promise<WorkerMessage>((resolveMessage, reject) => {
        const timer = setTimeout(() => {
          listeners.delete(listener);
          reject(new Error(`Timed out waiting for worker message ${type}. messages: ${JSON.stringify(messages)} stderr: ${errors}`));
        }, timeoutMs);
        const listener = (message: WorkerMessage): void => {
          if (message.type !== type) return;
          clearTimeout(timer);
          listeners.delete(listener);
          resolveMessage(message);
        };
        listeners.add(listener);
      });
    },
    stderr: () => errors,
  };
}

function waitForExit(child: ChildProcessWithoutNullStreams): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolveExit) => child.once("exit", () => resolveExit()));
}

describe("PostgreSQL durable process store", () => {
  it("persists canonical records and uses CAS plus SKIP LOCKED leasing", async () => {
    const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
    const record = processRecord();
    const client: PostgresProcessClient = {
      async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
        queries.push({ text, ...(values ? { values } : {}) });
        if (text.includes("returning id")) return { rows: [{ id: record.id } as unknown as Row] };
        if (text.includes("returning instance.record")) return { rows: [{ record } as unknown as Row] };
        if (text.startsWith("select record")) return { rows: [{ record } as unknown as Row] };
        return { rows: [] };
      },
    };
    const store = await createPostgresProcessStore({
      client,
      instanceId: "worker-a",
      now: () => new Date("2026-08-05T12:00:00.000Z"),
      leaseMs: 30_000,
    });
    expect(await store.insert(record)).toBe(true);
    expect(await store.load(record.id)).toEqual(record);
    expect(await store.compareAndSet(record.id, 0, { ...record, version: 1, state: "paid" })).toBe(true);
    expect(await store.claimRecoverable(record.updatedAt, 30_000, 8)).toEqual([record]);
    expect(await store.claimDueTimeouts(record.updatedAt, 30_000, 8)).toEqual([record]);
    expect(await store.claimRunnable(record.updatedAt, 30_000, 8)).toEqual([record]);
    expect(await store.renewLease(record.id, record.updatedAt + 30_000)).toBe(true);
    await store.releaseLease(record.id);

    expect(queries[0]!.text).toBe(postgresProcessSchema);
    expect(queries.some((query) => query.text.includes("version = $7"))).toBe(true);
    expect(queries.filter((query) => query.text.includes("for update skip locked"))).toHaveLength(3);
    expect(queries.some((query) => query.text.includes("lease_owner = $3"))).toBe(true);
    expect(queries.some((query) => query.text.includes("lease_until > now()"))).toBe(true);
    const renewal = queries.find((query) => query.text.includes("set lease_until = greatest"));
    expect(renewal?.values?.[2]).toBe(30_000);
    expect(renewal?.text).toContain("now() + ($3::integer * interval '1 millisecond')");
    await store.close();
  });

  it("rejects corrupt and structurally invalid records returned by the provider", async () => {
    let record: unknown = "{";
    const client: PostgresProcessClient = {
      async query<Row extends Record<string, unknown>>(text: string) {
        if (text.startsWith("select record")) return { rows: [{ record } as unknown as Row] };
        return { rows: [] };
      },
    };
    const store = await createPostgresProcessStore({ client, initializeSchema: false });
    await expect(store.load("corrupt")).rejects.toThrow("not decodable");
    record = { id: "only-an-id" };
    await expect(store.load("invalid")).rejects.toThrow("processId must be a non-empty string");
  });

  it.runIf(Boolean(process.env.TEST_POSTGRES_PROCESS_URL))(
    "lets a second OS worker recover one idempotent effect after the first worker is killed mid-operation",
    async () => {
      const connectionString = process.env.TEST_POSTGRES_PROCESS_URL!;
      const pool = new Pool({ connectionString });
      const application = compile(orderFulfillmentSource);
      const leaseMs = 800;
      const instanceId = `order-live-${Date.now()}`;
      const store = await createPostgresProcessStore({
        client: pool as unknown as PostgresProcessClient,
        instanceId: "setup-worker",
        leaseMs,
      });
      await pool.query(`create table if not exists slopmissle_process_test_attempts (
        id bigserial primary key, instance_id text not null, worker_id text not null,
        idempotency_key text not null, attempted_at timestamptz not null default now()
      )`);
      await pool.query(`create table if not exists slopmissle_process_test_effects (
        instance_id text not null, idempotency_key text primary key, operation text not null,
        applied_at timestamptz not null default now()
      )`);
      const setup = createRuntimeProcessEngine(application, store, { dispatch() {} }, { leaseMs });
      await setup.start("OrderFulfillment", instanceId, { orderId: instanceId });

      const workerScript = resolve("tests/fixtures/process-postgres-worker.ts");
      const spawnWorker = (workerId: string, mode: "signal" | "recover") => spawn(process.execPath, ["--import", "tsx", workerScript], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          PROCESS_DATABASE_URL: connectionString,
          PROCESS_WORKER_ID: workerId,
          PROCESS_WORKER_MODE: mode,
          PROCESS_INSTANCE_ID: instanceId,
          PROCESS_LEASE_MS: String(leaseMs),
        },
        stdio: ["pipe", "pipe", "pipe"],
      });

      const first = spawnWorker("process-worker-a", "signal");
      const firstOutput = workerOutput(first);
      let second: ChildProcessWithoutNullStreams | undefined;
      try {
        const started = await firstOutput.waitFor("started");
        expect(started.idempotencyKey).toContain("extern-handler.reserve-inventory");
        const leased = await pool.query<{ lease_owner: string; has_pending_activity: boolean }>(
          "select lease_owner, has_pending_activity from slopmissle_process_instances where id = $1",
          [instanceId],
        );
        expect(leased.rows).toEqual([{ lease_owner: "process-worker-a", has_pending_activity: true }]);

        second = spawnWorker("process-worker-b", "recover");
        const secondOutput = workerOutput(second);
        expect(first.pid).not.toBe(second.pid);
        await secondOutput.waitFor("ready");
        await new Promise((resolveWait) => setTimeout(resolveWait, 300));
        const beforeKill = await pool.query<{ worker_id: string }>(
          "select worker_id from slopmissle_process_test_attempts where instance_id = $1 order by id",
          [instanceId],
        );
        expect(beforeKill.rows).toEqual([{ worker_id: "process-worker-a" }]);

        first.kill("SIGKILL");
        await waitForExit(first);
        let recovered: WorkerMessage;
        try {
          recovered = await secondOutput.waitFor("recovered", 3_000);
        } catch (error) {
          const diagnostic = await pool.query(
            "select lease_owner, lease_until, now() as database_now, has_pending_activity, version from slopmissle_process_instances where id = $1",
            [instanceId],
          );
          throw new Error(`${String(error)} diagnostic=${JSON.stringify(diagnostic.rows)} secondExit=${second.exitCode}/${second.signalCode}`);
        }
        expect(recovered).toMatchObject({ workerId: "process-worker-b", idempotencyKey: started.idempotencyKey });

        type FinalRow = {
          state: string; status: string; has_pending_activity: boolean; lease_owner: string | null;
          record: RuntimeProcessInstance;
        };
        let final = await pool.query<FinalRow>(
          "select state, status, has_pending_activity, lease_owner, record from slopmissle_process_instances where id = $1", [instanceId],
        );
        const settlementDeadline = Date.now() + 3_000;
        while (final.rows[0]?.has_pending_activity && Date.now() < settlementDeadline) {
          await new Promise((resolveWait) => setTimeout(resolveWait, 25));
          final = await pool.query<FinalRow>(
            "select state, status, has_pending_activity, lease_owner, record from slopmissle_process_instances where id = $1", [instanceId],
          );
        }
        expect(final.rows[0]).toMatchObject({
          state: "preparing",
          status: "running",
          has_pending_activity: false,
          lease_owner: null,
          record: { state: "preparing" },
        });
        expect(final.rows[0]?.record).not.toHaveProperty("pendingActivity");
        const attempts = await pool.query<{ worker_id: string; idempotency_key: string }>(
          "select worker_id, idempotency_key from slopmissle_process_test_attempts where instance_id = $1 order by id",
          [instanceId],
        );
        expect(attempts.rows).toEqual([
          { worker_id: "process-worker-a", idempotency_key: started.idempotencyKey },
          { worker_id: "process-worker-b", idempotency_key: started.idempotencyKey },
        ]);
        const effects = await pool.query<{ count: string }>(
          "select count(*)::text as count from slopmissle_process_test_effects where instance_id = $1",
          [instanceId],
        );
        expect(effects.rows).toEqual([{ count: "1" }]);
      } finally {
        if (first.exitCode === null && first.signalCode === null) first.kill("SIGKILL");
        if (second && second.exitCode === null && second.signalCode === null) {
          second.kill("SIGTERM");
          await waitForExit(second);
        }
        await pool.query("delete from slopmissle_process_test_attempts where instance_id = $1", [instanceId]);
        await pool.query("delete from slopmissle_process_test_effects where instance_id = $1", [instanceId]);
        await pool.query("delete from slopmissle_process_instances where id = $1", [instanceId]);
        await store.close();
        await pool.end();
      }
    },
    20_000,
  );
});
