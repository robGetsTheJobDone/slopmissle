# PostgreSQL scheduler provider

`@slopmissle/scheduler-postgres` implements `RuntimeSchedulerWorkStore` with
durable PostgreSQL registrations and occurrence history, then composes it with
the provider-neutral durable scheduler and work runner.

The recommended path is compiler-managed configuration:

```slopmissle
configuration DatabaseUrl: url secret key "DATABASE_URL"

schedulerAdapter DurableScheduler {
  protocol postgres
  url DatabaseUrl
  batchSize 32
  lease 5 minutes
  pollInterval 1 seconds
}

deployment ProductionRuntime {
  environment production
  bindScheduler DurableScheduler
}
```

The runtime manifest records these settings and generated bootstrap code
exports `createRuntimeBootstrap()`, which constructs the adapter. Pass
`--scheduler-sql scheduler.sql` to emit the storage migration. The complete
flow is demonstrated in `examples/scheduled-worker`.

The provider can also be constructed manually:

```ts
import { createPostgresSchedulerAdapter } from "@slopmissle/scheduler-postgres";

const scheduler = await createPostgresSchedulerAdapter({
  connectionString: process.env.DATABASE_URL,
  instanceId: process.env.INSTANCE_ID,
});

const candidate = {
  adapters: {
    // persistence and integration adapters...
    scheduler,
  },
  configuration: {},
};
```

The provider creates `slopmissle_scheduler_schedules` and
`slopmissle_scheduler_occurrences` by default. Set `initializeSchema: false` when
schema installation is managed by migrations and apply the exported
`postgresSchedulerSchema` separately.

Due schedules are claimed atomically with `FOR UPDATE SKIP LOCKED`. A lease
owner and expiry prevent two healthy instances from dispatching the same
occurrence, and a heartbeat renews the lease while the workflow runs. If an
instance exits, another instance can reclaim the occurrence after the lease
expires. Occurrence IDs are deterministic (`scheduleId:dueTimestamp`), so job
handlers should use them as idempotency keys: delivery is at least once because
a process can fail after performing work but before recording completion.
Generated job inputs expose that value as `idempotencyKey`; authored job
`idempotencyPolicy` declarations are applied automatically.

`createPostgresSchedulerStore()` exposes storage without owning a worker.
`createPostgresSchedulerAdapter()` is the convenience composition. Other
databases implement the same `RuntimeSchedulerWorkStore`; occurrence,
missed-run, overlap, heartbeat, and lifecycle behavior does not need to be
reimplemented.

Important options:

- `pollIntervalMs`: due-work polling frequency; defaults to one second.
- `leaseMs`: claim duration; defaults to five minutes and should exceed normal
  database outage periods. Values below three seconds are rejected so a
  heartbeat always has a safe renewal window.
- `batchSize`: maximum schedules claimed per poll; defaults to 32.
- `instanceId`: stable identity for one running process; defaults to a UUID.
- `onError`: reports polling, heartbeat, and workflow failures.

Call `close()` during final process teardown when the adapter owns its pool.
Lifecycle `drain()` and `stop()` cease polling and await in-flight callbacks.

Schedule policy is stored in each durable definition. `missedRuns skip` moves
directly to the next future instant, `latest` emits only the most recent missed
instant, and `all` replays one queued instant per claim. `overlap skip` computes
the next instant from callback completion, while `queue` computes it from the
occurrence timestamp so backlog remains available to later claims.
