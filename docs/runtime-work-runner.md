# Provider-neutral durable work execution

`RuntimeWorkRunner` is the shared background-execution lifecycle for durable
processes, outboxes, and schedulers. It owns polling, capacity, in-flight task
tracking, lease heartbeats, lost-lease cancellation, health, drain, and stop.
It does not own a database schema or domain retry policy.

```text
RuntimeWorkRunner
    └── RuntimeWorkSource
          └── RuntimeClaimedWork
                ├── execute(AbortSignal)
                └── optional RuntimeWorkLease.renew()
```

The source may claim work using PostgreSQL row locks, SQLite transactions,
DynamoDB conditional writes, Redis scripts, an in-memory map, or another store.
Claims must be atomic for the guarantees offered by that provider. The runner
never inspects SQL, table names, or provider-specific lock mechanisms.

The runner enforces `batchSize` and `maxConcurrency`, does not overlap claim
calls, and stops claiming before drain waits for in-flight work. `stop()` also
aborts claim and execution signals. A lease is renewed every third of its
duration. When renewal reports lost ownership, the execution signal is aborted
and the runner becomes degraded. Domain stores must still fence completion by
the active owner/version because handlers may not honor cancellation promptly.

## Domain contracts

- Processes implement `RuntimeProcessStore`; distributed providers additionally
  implement `RuntimeLeasedProcessStore`. Persisted `runnableAt` distinguishes
  pending, automatic, compensating, and due-timeout work from processes waiting
  for an event.
- Outboxes implement `RuntimeOutboxWorkStore`. `createRuntimeOutboxWorker`
  owns routing and sanitized delivery failure behavior. PostgreSQL and SQLite
  export storage-only constructors as well as composed adapters.
- Durable schedulers implement `RuntimeSchedulerWorkStore`.
  `createRuntimeDurableSchedulerAdapter` owns occurrence, missed-run, overlap,
  and callback-outcome policy. PostgreSQL and SQLite are store implementations.

These contracts deliberately do not share one universal work table. A process
record, an outbox event, and a scheduled occurrence have different transactional
boundaries and completion policies.

## Lifecycle

Every runner satisfies `RuntimeLifecycleParticipant`. Generated lifecycle hosts
accept additional named `workers`, so process and outbox runners join the same
controller as the scheduler. `createRuntimeLifecycleParticipant` adapts any
other lifecycle implementation when a name is needed.

Event pumps remain streaming lifecycle adapters. Offline collection mutation
queues remain client-side causal queues. Webhook retry and invocation
idempotency remain request/domain utilities; none are converted into durable
claim workers.
