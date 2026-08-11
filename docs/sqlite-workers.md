# SQLite durable workers

SQLite is wired to the same provider-neutral worker contracts as PostgreSQL:

- `@slopmissle/process-sqlite` implements `RuntimeLeasedProcessStore` with a
  persisted `runnable_at` projection, atomic claims, lease renewal, release,
  and expired-lease recovery.
- `@slopmissle/outbox-sqlite` implements `RuntimeOutboxWorkStore`; routing,
  retry classification, heartbeat, and lifecycle remain in the shared runtime.
- `@slopmissle/scheduler-sqlite` implements `RuntimeSchedulerWorkStore`; schedule
  occurrence, missed-run, overlap, and callback policy remain in the shared
  durable scheduler.

SQLite claim operations use short `BEGIN IMMEDIATE` transactions and commit
before user work executes. Conditional updates fence completion and renewal by
the active lease owner. Two processes may open the same database file: one
claims the row and another can reclaim it after lease expiry if the first dies.

Compiler-managed SQLite scheduling uses the same scheduler declaration as
PostgreSQL with a provider-specific connection field:

```slopmissle
configuration SchedulerPath: string key "SCHEDULER_PATH"

schedulerAdapter LocalScheduler {
  protocol sqlite
  path SchedulerPath
  batchSize 16
  lease 5 minutes
  pollInterval 1 seconds
}
```

The canonical scheduler IR and runtime manifest store
`connectionConfigurationKey`, not a PostgreSQL-shaped URL property. Generated
bootstrap code selects `createSqliteSchedulerAdapter({ path })`; PostgreSQL
selects `createPostgresSchedulerAdapter({ connectionString })`. Domain and
runner behavior are identical on both paths.

Manual process setup is equally provider-neutral:

```ts
import { createSqliteProcessStore } from "@slopmissle/process-sqlite";
import { createRuntimeProcessEngine, createRuntimeProcessWorker } from "@slopmissle/runtime";

const store = await createSqliteProcessStore({ path: "workers.sqlite" });
const engine = createRuntimeProcessEngine(definitions, dispatcher, store);
const worker = createRuntimeProcessWorker(engine);
```
