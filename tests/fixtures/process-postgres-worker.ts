import { Pool } from "pg";
import { compile } from "@slopmissle/dsl";
import { createPostgresProcessStore, type PostgresProcessClient } from "@slopmissle/process-postgres";
import { createRuntimeProcessEngine, createRuntimeProcessWorker } from "@slopmissle/runtime";
import { orderFulfillmentSource } from "./order-fulfillment-source.js";

const connectionString = process.env.PROCESS_DATABASE_URL;
const workerId = process.env.PROCESS_WORKER_ID;
const mode = process.env.PROCESS_WORKER_MODE;
const instanceId = process.env.PROCESS_INSTANCE_ID;
const leaseMs = Number(process.env.PROCESS_LEASE_MS ?? 800);
if (!connectionString || !workerId || !mode || !instanceId) throw new Error("Missing process worker configuration");

const pool = new Pool({ connectionString });
const store = await createPostgresProcessStore({
  client: pool as unknown as PostgresProcessClient,
  instanceId: workerId,
  leaseMs,
  initializeSchema: false,
});
const application = compile(orderFulfillmentSource);
const write = (value: Readonly<Record<string, unknown>>): void => {
  process.stdout.write(`${JSON.stringify(value)}\n`);
};
const runtime = createRuntimeProcessEngine(application, store, {
  async dispatch(invocation) {
    await pool.query(
      "insert into slopmissle_process_test_attempts (instance_id, worker_id, idempotency_key) values ($1, $2, $3)",
      [instanceId, workerId, invocation.idempotencyKey],
    );
    await pool.query(
      `insert into slopmissle_process_test_effects (instance_id, idempotency_key, operation)
       values ($1, $2, $3) on conflict (idempotency_key) do nothing`,
      [instanceId, invocation.idempotencyKey, invocation.operation],
    );
    if (mode === "signal") {
      write({ type: "started", workerId, idempotencyKey: invocation.idempotencyKey });
      await new Promise<void>(() => undefined);
    }
    write({ type: "recovered", workerId, idempotencyKey: invocation.idempotencyKey });
  },
}, { leaseMs });

const shutdown = async (): Promise<void> => {
  await pool.end();
  process.exit(0);
};
process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

if (mode === "signal") {
  process.stdin.resume();
  await runtime.signal(instanceId, "PaymentReceived", { orderId: instanceId });
} else if (mode === "recover") {
  const worker = createRuntimeProcessWorker(runtime, {
    name: workerId,
    pollIntervalMs: 50,
    batchSize: 8,
    onError(error) { write({ type: "error", workerId, message: error.message }); },
  });
  await worker.start();
  write({ type: "ready", workerId });
  process.stdin.resume();
} else {
  throw new Error(`Unknown worker mode: ${mode}`);
}
