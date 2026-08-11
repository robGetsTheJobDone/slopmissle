# PostgreSQL durable process provider

`@slopmissle/process-postgres` implements the provider-neutral
`RuntimeLeasedProcessStore` contract for competing durable-process workers.
It does not add PostgreSQL concepts to authored process syntax, canonical IR,
or planning.

```ts
import { compile } from "@slopmissle/dsl";
import { createPostgresProcessStore } from "@slopmissle/process-postgres";
import { createRuntimeProcessEngine, createRuntimeProcessWorker } from "@slopmissle/runtime";

const application = compile(source);
const store = await createPostgresProcessStore({
  connectionString: process.env.DATABASE_URL,
  instanceId: process.env.WORKER_ID,
  leaseMs: 30_000,
});
const engine = createRuntimeProcessEngine(application, store, dispatcher, {
  leaseMs: 30_000,
});
const worker = createRuntimeProcessWorker(engine, { pollIntervalMs: 1_000 });
await worker.start();
```

The adapter creates `slopmissle_process_instances` by default. Set
`initializeSchema: false` when migrations own schema installation and apply the
exported `postgresProcessSchema` separately.

Recovery claims use a transaction-scoped `FOR UPDATE SKIP LOCKED` selection and
an atomic lease update. A healthy owner renews its lease while an activity is in
flight. Other workers skip that instance. If the owner exits, a competitor may
claim it after expiry and dispatch the persisted pending activity with the same
idempotency key.

The engine persists a provider-neutral `runnableAt` projection. Pending
activities, automatic transitions, compensation, and due timeouts are
claimable; processes waiting only for an event are not polled. PostgreSQL maps
that value to `runnable_at`, while other stores can index it differently.

This is an at-least-once execution model. A crash may occur after an external
effect succeeds but before process completion is persisted, so operation
handlers must deduplicate `invocation.idempotencyKey` at the effect boundary.
The live integration test launches two real Node processes, kills the lease
owner with `SIGKILL`, verifies recovery by the competitor, and proves that both
attempts produce one deduplicated database effect.

Call `store.close()` during shutdown when the store owns its connection pool.
Call `worker.drain()` or `worker.stop()` first to stop polling and await the
current recovery batch.
