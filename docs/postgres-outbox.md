# PostgreSQL transactional outbox

`@slopmissle/outbox-postgres` provides durable, at-least-once event delivery. An
outbox declaration binds emitted mutation events to the same persistence
transaction:

```slopmissle
outbox DurableEvents {
  using MainStore
  retries 8
  backoff exponential
}
```

Generated runtime composition calls the persistence adapter's
`enqueueOutbox()` operation from inside the mutation transaction. PostgreSQL's
adapter uses its transaction-scoped client, so the domain write and event row
commit or roll back together. Apply the migration emitted by `--outbox-sql`.

The dispatcher uses `FOR UPDATE SKIP LOCKED`, renewable leases, stable event
IDs, bounded fixed or exponential retry, dead letters, and explicit redrive.
Multiple instances may poll the same table. A process failure leaves the event
recoverable after lease expiry; delivery is therefore at least once and every
consumer should use the event ID as its idempotency key.

Runtime routes expose separate workflow, subscription, webhook, and search
index consumer ports. A failure in any route retries the stable event. Failure
history stores a safe generic message and never serializes the event payload
into diagnostics.
