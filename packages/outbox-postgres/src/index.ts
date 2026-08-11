import { randomUUID } from "node:crypto";
import { Pool, type PoolConfig } from "pg";
import type {
  RuntimeOutboxAdapter,
  RuntimeOutboxEnqueueOptions,
  RuntimeOutboxWorkStore,
} from "@slopmissle/runtime";
import { createRuntimeOutboxWorker } from "@slopmissle/runtime";

export const postgresOutboxSchema = `-- Slopmissle transactional outbox.
create table if not exists slopmissle_outbox_events (
  id text primary key,
  event_name text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null,
  next_attempt_at timestamptz not null,
  occurred_at timestamptz not null,
  lease_owner text,
  lease_until timestamptz,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists slopmissle_outbox_pending_idx
  on slopmissle_outbox_events (next_attempt_at, id) where status = 'pending';

create table if not exists slopmissle_outbox_attempts (
  event_id text not null references slopmissle_outbox_events(id) on delete cascade,
  attempt integer not null,
  worker_id text not null,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  started_at timestamptz not null,
  completed_at timestamptz,
  error text,
  primary key (event_id, attempt)
);
`;

export interface PostgresOutboxQueryResult<Row extends Record<string, unknown> = Record<string, unknown>> { rows: Row[] }
export interface PostgresOutboxClient {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<PostgresOutboxQueryResult<Row>>;
}
export interface PostgresOutboxAdapter extends RuntimeOutboxAdapter { close(): Promise<void> }
export interface PostgresOutboxStore extends RuntimeOutboxWorkStore {
  readonly instanceId: string;
  close(): Promise<void>;
}
export interface PostgresOutboxOptions {
  connectionString?: string;
  poolConfig?: PoolConfig;
  client?: PostgresOutboxClient;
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

interface ClaimedRow extends Record<string, unknown> {
  id: string;
  event_name: string;
  payload: unknown;
  attempts: number;
  occurred_at: Date | string;
  max_attempts: number;
}

const positive = (value: number, name: string): number => {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
};
function encodePayload(payload: unknown): string {
  try {
    const encoded = JSON.stringify(payload);
    if (encoded === undefined) throw new TypeError("undefined");
    return encoded;
  } catch {
    throw new TypeError("Outbox payload must be JSON-serializable");
  }
}
export async function createPostgresOutboxStore(options: PostgresOutboxOptions): Promise<PostgresOutboxStore> {
  if (!options.client && !options.connectionString && !options.poolConfig) throw new Error("PostgreSQL outbox connection configuration is required");
  const pool = options.client ? undefined : new Pool({ ...options.poolConfig, ...(options.connectionString ? { connectionString: options.connectionString } : {}) });
  const client = (options.client ?? pool) as PostgresOutboxClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = positive(options.leaseMs ?? 300_000, "leaseMs");
  if (leaseMs < 3_000) throw new Error("leaseMs must be at least 3000 so heartbeats can renew it safely");
  const defaultMaxAttempts = positive(options.maxAttempts ?? 8, "maxAttempts");
  const backoffMs = positive(options.backoffMs ?? 1_000, "backoffMs");
  const now = options.now ?? (() => new Date());
  if (options.initializeSchema !== false) await client.query(postgresOutboxSchema);

  const store: PostgresOutboxStore = {
    instanceId,
    async enqueue(event: string, payload: unknown, enqueueOptions: RuntimeOutboxEnqueueOptions = {}) {
      if (!event) throw new Error("Outbox event name is required");
      const id = enqueueOptions.id ?? randomUUID();
      const occurredAt = enqueueOptions.occurredAt ?? now();
      if (!id) throw new Error("Outbox event id is required");
      if (!(occurredAt instanceof Date) || !Number.isFinite(occurredAt.getTime())) throw new Error("Outbox occurredAt must be a valid Date");
      const maxAttempts = positive(enqueueOptions.maxAttempts ?? defaultMaxAttempts, "maxAttempts");
      await client.query(
        `insert into slopmissle_outbox_events (id, event_name, payload, max_attempts, next_attempt_at, occurred_at)
         values ($1, $2, $3::jsonb, $4, $5::timestamptz, $5::timestamptz)
         on conflict (id) do nothing`,
        [id, event, encodePayload(payload), maxAttempts, occurredAt.toISOString()],
      );
      return id;
    },
    async claim(names, context) {
      const reference = new Date(context.now);
      const result = await client.query<ClaimedRow>(
        `with due as (
           select id from slopmissle_outbox_events
           where event_name = any($1::text[]) and status in ('pending', 'running')
             and next_attempt_at <= $2::timestamptz and (lease_until is null or lease_until <= now())
           order by next_attempt_at, id for update skip locked limit $3
         )
         update slopmissle_outbox_events as event set status = 'running', attempts = attempts + 1,
           lease_owner = $4, lease_until = now() + ($5::integer * interval '1 millisecond'), updated_at = $2::timestamptz
         from due where event.id = due.id
         returning event.id, event.event_name, event.payload, event.attempts, event.occurred_at, event.max_attempts`,
        [names, reference.toISOString(), context.limit, instanceId, leaseMs],
      );
      return result.rows.map((row) => {
        const attempt = Number(row.attempts);
        return {
          event: { id: row.id, event: row.event_name, payload: row.payload, occurredAt: new Date(row.occurred_at).toISOString(), attempt },
          lease: {
            durationMs: leaseMs,
            async renew(_until: number) {
              const renewed = await client.query<{ id: string }>(
                `update slopmissle_outbox_events set lease_until = greatest(lease_until, now() + ($3::integer * interval '1 millisecond')), updated_at = now()
                 where id = $1 and lease_owner = $2 and status = 'running' and lease_until > now() returning id`,
                [row.id, instanceId, leaseMs],
              );
              return renewed.rows.length === 1;
            },
          },
          async begin() {
            const result = await client.query<{ event_id: string }>(
              `insert into slopmissle_outbox_attempts (event_id, attempt, worker_id, status, started_at)
               select $1, $2, $3, 'running', $4::timestamptz
               where exists (select 1 from slopmissle_outbox_events
                 where id = $1 and lease_owner = $3 and status = 'running' and lease_until > now())
               on conflict (event_id, attempt) do nothing returning event_id`,
              [row.id, attempt, instanceId, now().toISOString()],
            );
            if (result.rows.length !== 1) throw new Error(`Outbox lease was lost: ${row.id}`);
          },
          async succeed() {
            const completedAt = now().toISOString();
            const result = await client.query<{ id: string }>(
              `with completed_event as (
                 update slopmissle_outbox_events set status = 'succeeded', completed_at = $3::timestamptz,
                   lease_owner = null, lease_until = null, last_error = null, updated_at = $3::timestamptz
                 where id = $1 and lease_owner = $4 and status = 'running' and lease_until > now() returning id
               ), completed_attempt as (
                 update slopmissle_outbox_attempts set status = 'succeeded', completed_at = $3::timestamptz
                 where event_id = $1 and attempt = $2 and exists (select 1 from completed_event)
               ) select id from completed_event`,
              [row.id, attempt, completedAt, instanceId],
            );
            if (result.rows.length !== 1) throw new Error(`Outbox lease was lost: ${row.id}`);
          },
          async fail(error: Error) {
            const dead = attempt >= Number(row.max_attempts);
            const delay = options.backoff === "fixed" ? backoffMs : backoffMs * (2 ** Math.max(0, attempt - 1));
            const current = now();
            const result = await client.query<{ id: string }>(
              `with failed_event as (
                 update slopmissle_outbox_events set status = $3, next_attempt_at = $4::timestamptz,
                   lease_owner = null, lease_until = null, last_error = $5, updated_at = $6::timestamptz
                 where id = $1 and lease_owner = $7 and status = 'running' and lease_until > now() returning id
               ), failed_attempt as (
                 update slopmissle_outbox_attempts set status = 'failed', completed_at = $6::timestamptz, error = $5
                 where event_id = $1 and attempt = $2 and exists (select 1 from failed_event)
               ) select id from failed_event`,
              [row.id, attempt, dead ? "dead" : "pending", new Date(current.getTime() + delay).toISOString(), error.message, current.toISOString(), instanceId],
            );
            if (result.rows.length !== 1) throw new Error(`Outbox lease was lost: ${row.id}`);
          },
          release: () => client.query(
            `update slopmissle_outbox_events set status = 'pending', lease_owner = null, lease_until = null, updated_at = $3::timestamptz
             where id = $1 and lease_owner = $2 and status = 'running'`,
            [row.id, instanceId, now().toISOString()],
          ).then(() => undefined),
        };
      });
    },
    async redrive(id) {
      const result = await client.query<{ id: string }>(
        `update slopmissle_outbox_events set status = 'pending', max_attempts = attempts + max_attempts, next_attempt_at = $2::timestamptz,
         lease_owner = null, lease_until = null, last_error = null, completed_at = null, updated_at = $2::timestamptz
         where id = $1 and status = 'dead' returning id`, [id, now().toISOString()],
      );
      return result.rows.length === 1;
    },
    async close() { await pool?.end(); },
  };
  return store;
}

export async function createPostgresOutboxAdapter(options: PostgresOutboxOptions): Promise<PostgresOutboxAdapter> {
  const pollIntervalMs = positive(options.pollIntervalMs ?? 1_000, "pollIntervalMs");
  const batchSize = positive(options.batchSize ?? 32, "batchSize");
  const store = await createPostgresOutboxStore(options);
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
