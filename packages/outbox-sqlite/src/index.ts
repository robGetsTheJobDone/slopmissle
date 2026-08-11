import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  RuntimeOutboxAdapter,
  RuntimeOutboxEnqueueOptions,
  RuntimeOutboxWorkStore,
} from "@slopmissle/runtime";
import { createRuntimeOutboxWorker } from "@slopmissle/runtime";

export const sqliteOutboxSchema = `-- Slopmissle SQLite transactional outbox.
create table if not exists slopmissle_outbox_events (
  id text primary key,
  event_name text not null,
  payload text not null check (json_valid(payload)),
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null,
  next_attempt_at text not null,
  occurred_at text not null,
  lease_owner text,
  lease_until text,
  last_error text,
  completed_at text,
  created_at text not null default current_timestamp,
  updated_at text not null default current_timestamp
);
create index if not exists slopmissle_outbox_pending_idx
  on slopmissle_outbox_events (next_attempt_at, id) where status = 'pending';

create table if not exists slopmissle_outbox_attempts (
  event_id text not null references slopmissle_outbox_events(id) on delete cascade,
  attempt integer not null,
  worker_id text not null,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  started_at text not null,
  completed_at text,
  error text,
  primary key (event_id, attempt)
);
`;

export interface SqliteOutboxStatement {
  all(...values: unknown[]): Record<string, unknown>[];
  get(...values: unknown[]): Record<string, unknown> | undefined;
  run(...values: unknown[]): { changes?: number | bigint };
}

export interface SqliteOutboxClient {
  exec(sql: string): void;
  prepare(sql: string): SqliteOutboxStatement;
  close?(): void;
}

export interface SqliteOutboxAdapter extends RuntimeOutboxAdapter {
  close(): Promise<void>;
}

export interface SqliteOutboxStore extends RuntimeOutboxWorkStore {
  readonly instanceId: string;
  close(): Promise<void>;
}

export interface SqliteOutboxOptions {
  client?: SqliteOutboxClient;
  path?: string;
  instanceId?: string;
  pollIntervalMs?: number;
  leaseMs?: number;
  batchSize?: number;
  maxAttempts?: number;
  backoff?: "fixed" | "exponential";
  backoffMs?: number;
  now?: () => Date;
  onError?: (error: Error) => void;
  initializeSchema?: boolean;
}

interface ClaimedEvent {
  id: string;
  event: string;
  payload: unknown;
  attempt: number;
  maxAttempts: number;
  occurredAt: string;
}

const positive = (value: number, name: string): number => {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
};
const changed = (result: { changes?: number | bigint }): boolean =>
  result.changes !== 0 && result.changes !== 0n;

function encodePayload(payload: unknown): string {
  try {
    const encoded = JSON.stringify(payload);
    if (encoded === undefined) throw new TypeError("undefined");
    return encoded;
  } catch {
    throw new TypeError("Outbox payload must be JSON-serializable");
  }
}

export async function createSqliteOutboxStore(options: SqliteOutboxOptions): Promise<SqliteOutboxStore> {
  if (!options.client && !options.path) throw new Error("SQLite outbox client or path is required");
  const owned = options.client ? undefined : new DatabaseSync(options.path!);
  const client = (options.client ?? owned) as SqliteOutboxClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = positive(options.leaseMs ?? 300_000, "leaseMs");
  if (leaseMs < 3_000) throw new Error("leaseMs must be at least 3000 so heartbeats can renew it safely");
  const defaultMaxAttempts = positive(options.maxAttempts ?? 8, "maxAttempts");
  const backoffMs = positive(options.backoffMs ?? 1_000, "backoffMs");
  const now = options.now ?? (() => new Date());
  const statements = new Map<string, SqliteOutboxStatement>();
  const prepare = (sql: string) => {
    const cached = statements.get(sql);
    if (cached) return cached;
    const statement = client.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };
  if (options.initializeSchema !== false) client.exec(sqliteOutboxSchema);

  const claim = (eventNames: readonly string[], at: number, limit: number): ClaimedEvent[] => {
    const current = new Date(at);
    client.exec("begin immediate");
    try {
      const placeholders = eventNames.map((_, index) => `?${index + 1}`).join(", ");
      const nowIndex = eventNames.length + 1;
      const limitIndex = eventNames.length + 2;
      const rows = prepare(`select id, event_name, payload, attempts, max_attempts, occurred_at
        from slopmissle_outbox_events
        where event_name in (${placeholders}) and status in ('pending', 'running')
          and next_attempt_at <= ?${nowIndex}
          and (lease_until is null or lease_until <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        order by next_attempt_at, id limit ?${limitIndex}`).all(...eventNames, current.toISOString(), limit);
      const claimed: ClaimedEvent[] = [];
      for (const row of rows) {
        const result = prepare(`update slopmissle_outbox_events set status = 'running', attempts = attempts + 1,
          lease_owner = ?2, lease_until = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?3), updated_at = ?4
          where id = ?1 and (lease_until is null or lease_until <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`).run(
          row.id, instanceId, `+${leaseMs / 1000} seconds`, current.toISOString(),
        );
        if (result.changes === 0 || result.changes === 0n) continue;
        claimed.push({
          id: String(row.id), event: String(row.event_name), payload: JSON.parse(String(row.payload)),
          attempt: Number(row.attempts) + 1, maxAttempts: Number(row.max_attempts), occurredAt: String(row.occurred_at),
        });
      }
      client.exec("commit");
      return claimed;
    } catch (error) {
      client.exec("rollback");
      throw error;
    }
  };

  const store: SqliteOutboxStore = {
    instanceId,
    async enqueue(event, payload, enqueueOptions: RuntimeOutboxEnqueueOptions = {}) {
      if (!event) throw new Error("Outbox event name is required");
      const id = enqueueOptions.id ?? randomUUID();
      const occurredAt = enqueueOptions.occurredAt ?? now();
      if (!id) throw new Error("Outbox event id is required");
      if (!(occurredAt instanceof Date) || !Number.isFinite(occurredAt.getTime())) throw new Error("Outbox occurredAt must be a valid Date");
      const maxAttempts = positive(enqueueOptions.maxAttempts ?? defaultMaxAttempts, "maxAttempts");
      prepare(`insert or ignore into slopmissle_outbox_events
        (id, event_name, payload, max_attempts, next_attempt_at, occurred_at)
        values (?1, ?2, ?3, ?4, ?5, ?5)`).run(id, event, encodePayload(payload), maxAttempts, occurredAt.toISOString());
      return id;
    },
    claim(eventNames, context) {
      return claim(eventNames, context.now, context.limit).map((event) => ({
        event: { id: event.id, event: event.event, payload: event.payload, occurredAt: event.occurredAt, attempt: event.attempt },
        lease: {
          durationMs: leaseMs,
          renew(_until: number) {
            const current = now().toISOString();
            const result = prepare(`update slopmissle_outbox_events set lease_until = max(
                lease_until, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?3)
              ), updated_at = ?4
              where id = ?1 and lease_owner = ?2 and status = 'running'
                and lease_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`).run(
              event.id, instanceId, `+${leaseMs / 1000} seconds`, current,
            );
            return result.changes !== 0 && result.changes !== 0n;
          },
        },
        begin() {
          const result = prepare(`insert or ignore into slopmissle_outbox_attempts (event_id, attempt, worker_id, status, started_at)
            select ?1, ?2, ?3, 'running', ?4 where exists (
              select 1 from slopmissle_outbox_events where id = ?1 and lease_owner = ?3 and status = 'running'
                and lease_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            )`).run(event.id, event.attempt, instanceId, now().toISOString());
          if (!changed(result)) throw new Error(`Outbox lease was lost: ${event.id}`);
        },
        succeed() {
          const completedAt = now().toISOString();
          client.exec("begin immediate");
          try {
            const result = prepare(`update slopmissle_outbox_events set status = 'succeeded', completed_at = ?3,
              lease_owner = null, lease_until = null, last_error = null, updated_at = ?3
              where id = ?1 and lease_owner = ?2 and status = 'running'
                and lease_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`).run(event.id, instanceId, completedAt);
            if (!changed(result)) throw new Error(`Outbox lease was lost: ${event.id}`);
            prepare(`update slopmissle_outbox_attempts set status = 'succeeded', completed_at = ?3
              where event_id = ?1 and attempt = ?2`).run(event.id, event.attempt, completedAt);
            client.exec("commit");
          } catch (error) { client.exec("rollback"); throw error; }
        },
        fail(error: Error) {
          const dead = event.attempt >= event.maxAttempts;
          const delay = options.backoff === "fixed" ? backoffMs : backoffMs * (2 ** Math.max(0, event.attempt - 1));
          const current = now();
          client.exec("begin immediate");
          try {
            const result = prepare(`update slopmissle_outbox_events set status = ?3, next_attempt_at = ?4,
              lease_owner = null, lease_until = null, last_error = ?5, updated_at = ?6
              where id = ?1 and lease_owner = ?2 and status = 'running'
                and lease_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`).run(
              event.id, instanceId, dead ? "dead" : "pending", new Date(current.getTime() + delay).toISOString(), error.message, current.toISOString(),
            );
            if (!changed(result)) throw new Error(`Outbox lease was lost: ${event.id}`);
            prepare(`update slopmissle_outbox_attempts set status = 'failed', completed_at = ?3, error = ?4
              where event_id = ?1 and attempt = ?2`).run(event.id, event.attempt, current.toISOString(), error.message);
            client.exec("commit");
          } catch (failure) { client.exec("rollback"); throw failure; }
        },
        release() {
          prepare(`update slopmissle_outbox_events set status = 'pending', lease_owner = null, lease_until = null, updated_at = ?3
            where id = ?1 and lease_owner = ?2 and status = 'running'`).run(event.id, instanceId, now().toISOString());
        },
      }));
    },
    async redrive(id) {
      const current = now().toISOString();
      const result = prepare(`update slopmissle_outbox_events set status = 'pending', max_attempts = attempts + max_attempts,
        next_attempt_at = ?2, lease_owner = null, lease_until = null, last_error = null,
        completed_at = null, updated_at = ?2 where id = ?1 and status = 'dead'`).run(id, current);
      return result.changes !== 0 && result.changes !== 0n;
    },
    async close() { owned?.close(); },
  };
  return store;
}

export async function createSqliteOutboxAdapter(options: SqliteOutboxOptions): Promise<SqliteOutboxAdapter> {
  const pollIntervalMs = positive(options.pollIntervalMs ?? 1_000, "pollIntervalMs");
  const batchSize = positive(options.batchSize ?? 32, "batchSize");
  const store = await createSqliteOutboxStore(options);
  const now = options.now ?? (() => new Date());
  const runtime = createRuntimeOutboxWorker(store, {
    name: store.instanceId,
    pollIntervalMs,
    batchSize,
    maxConcurrency: batchSize,
    now: () => now().getTime(),
    ...(options.onError ? { onError: options.onError } : {}),
  });
  return { ...runtime, async close() { await runtime.stop(); await store.close(); } };
}
