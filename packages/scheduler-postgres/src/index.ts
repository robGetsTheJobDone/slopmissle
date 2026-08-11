import { randomUUID } from "node:crypto";
import { Pool, type PoolConfig } from "pg";
import {
  createRuntimeDurableSchedulerAdapter,
  type RuntimeScheduleDefinition,
  type RuntimeSchedulerAdapter,
  type RuntimeSchedulerWorkStore,
} from "@slopmissle/runtime";

export const postgresSchedulerSchema = `-- Slopmissle durable scheduler storage. Apply once per database.
create table if not exists slopmissle_scheduler_schedules (
  id text primary key,
  definition jsonb not null,
  next_run_at timestamptz not null,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists slopmissle_scheduler_due_idx
  on slopmissle_scheduler_schedules (next_run_at);

create table if not exists slopmissle_scheduler_occurrences (
  schedule_id text not null references slopmissle_scheduler_schedules(id) on delete cascade,
  due_at timestamptz not null,
  occurrence_id text not null unique,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  lease_owner text not null,
  attempts integer not null default 1,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error text,
  primary key (schedule_id, due_at)
);
create index if not exists slopmissle_scheduler_occurrences_status_idx
  on slopmissle_scheduler_occurrences (status, started_at);
`;

export interface PostgresSchedulerQueryResult<Row extends Record<string, unknown> = Record<string, unknown>> {
  rows: Row[];
}

export interface PostgresSchedulerClient {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PostgresSchedulerQueryResult<Row>>;
}

export interface PostgresSchedulerAdapter extends RuntimeSchedulerAdapter {
  close(): Promise<void>;
}

export interface PostgresSchedulerStore extends RuntimeSchedulerWorkStore {
  readonly instanceId: string;
  readonly leaseMs: number;
  close(): Promise<void>;
}

export interface PostgresSchedulerAdapterOptions {
  connectionString?: string;
  poolConfig?: PoolConfig;
  client?: PostgresSchedulerClient;
  instanceId?: string;
  pollIntervalMs?: number;
  leaseMs?: number;
  batchSize?: number;
  now?: () => Date;
  onError?: (error: Error) => void;
  initializeSchema?: boolean;
}

interface ClaimedScheduleRow extends Record<string, unknown> {
  id: string;
  definition: RuntimeScheduleDefinition | string;
  due_at: Date | string;
}

const claimDueSchedulesSql = `
with due as (
  select id
  from slopmissle_scheduler_schedules
  where id = any($1::text[])
    and next_run_at <= $2::timestamptz
    and (lease_until is null or lease_until <= now())
  order by next_run_at, id
  for update skip locked
  limit $3
)
update slopmissle_scheduler_schedules as schedule
set lease_owner = $4,
    lease_until = now() + ($5::integer * interval '1 millisecond'),
    updated_at = $2::timestamptz
from due
where schedule.id = due.id
returning schedule.id, schedule.definition, schedule.next_run_at as due_at
`;

function validatePositiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

export const minimumPostgresSchedulerLeaseMs = 3_000;

export async function createPostgresSchedulerStore(
  options: PostgresSchedulerAdapterOptions,
): Promise<PostgresSchedulerStore> {
  if (!options.client && !options.connectionString && !options.poolConfig) {
    throw new Error("PostgreSQL scheduler connection configuration is required");
  }
  const ownedPool = options.client
    ? undefined
    : new Pool({ ...options.poolConfig, ...(options.connectionString ? { connectionString: options.connectionString } : {}) });
  const client = (options.client ?? ownedPool) as PostgresSchedulerClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = validatePositiveInteger(options.leaseMs ?? 300_000, "leaseMs");
  if (leaseMs < minimumPostgresSchedulerLeaseMs) {
    throw new Error(`leaseMs must be at least ${minimumPostgresSchedulerLeaseMs} so heartbeats can renew it safely`);
  }
  if (options.initializeSchema !== false) await client.query(postgresSchedulerSchema);

  return {
    instanceId,
    leaseMs,
    async upsert(schedule, nextRunAt) {
      await client.query(
        `insert into slopmissle_scheduler_schedules (id, definition, next_run_at)
         values ($1, $2::jsonb, $3::timestamptz)
         on conflict (id) do update
         set definition = excluded.definition,
             next_run_at = case
               when slopmissle_scheduler_schedules.definition ->> 'timing' is distinct from excluded.definition ->> 'timing'
                 or slopmissle_scheduler_schedules.definition ->> 'expression' is distinct from excluded.definition ->> 'expression'
                 or slopmissle_scheduler_schedules.definition ->> 'timezone' is distinct from excluded.definition ->> 'timezone'
               then excluded.next_run_at
               else slopmissle_scheduler_schedules.next_run_at
             end,
             updated_at = now()`,
        [schedule.id, JSON.stringify(schedule), new Date(nextRunAt).toISOString()],
      );
    },
    async claim(scheduleIds, context) {
      const result = await client.query<ClaimedScheduleRow>(claimDueSchedulesSql, [
        scheduleIds,
        new Date(context.now).toISOString(),
        context.limit,
        instanceId,
        leaseMs,
      ]);
      return result.rows.map((row) => {
        const claimedDueAt = new Date(row.due_at).getTime();
        return {
          scheduleId: row.id,
          dueAt: claimedDueAt,
          lease: {
            durationMs: leaseMs,
            async renew(_until: number) {
              const renewed = await client.query<{ id: string }>(
                `update slopmissle_scheduler_schedules set lease_until = greatest(lease_until, now() + ($3::integer * interval '1 millisecond')), updated_at = now()
                 where id = $1 and lease_owner = $2 and lease_until > now() returning id`,
                [row.id, instanceId, leaseMs],
              );
              return renewed.rows.length === 1;
            },
          },
          begin: async (occurrenceId: string, occurrenceDueAt: number) => {
            const result = await client.query<{ occurrence_id: string }>(
            `insert into slopmissle_scheduler_occurrences
               (schedule_id, due_at, occurrence_id, status, lease_owner)
             select $1, $2::timestamptz, $3, 'running', $4 from slopmissle_scheduler_schedules
             where id = $1 and lease_owner = $4 and lease_until > now()
             on conflict (schedule_id, due_at) do update
             set status = 'running', lease_owner = excluded.lease_owner,
                 attempts = slopmissle_scheduler_occurrences.attempts + 1,
                 started_at = now(), completed_at = null, error = null
             returning occurrence_id`,
            [row.id, new Date(occurrenceDueAt).toISOString(), occurrenceId, instanceId],
            );
            if (result.rows.length !== 1) throw new Error(`Scheduler lease was lost: ${row.id}`);
          },
          complete: async (completion) => {
            const result = await client.query<{ id: string }>(
            `with completed_occurrence as (
             update slopmissle_scheduler_occurrences
             set status = $4, completed_at = $3::timestamptz, error = $5
             where schedule_id = $1 and due_at = $2::timestamptz and lease_owner = $6
               and exists (select 1 from slopmissle_scheduler_schedules where id = $1 and lease_owner = $6 and lease_until > now())
             returning schedule_id
             )
             update slopmissle_scheduler_schedules
             set next_run_at = $7::timestamptz, lease_owner = null, lease_until = null, updated_at = $3::timestamptz
             where id = $1 and next_run_at = $8::timestamptz and lease_owner = $6 and lease_until > now()
               and exists (select 1 from completed_occurrence)
             returning id;`,
            [
              row.id,
              new Date(completion.occurrenceDueAt).toISOString(),
              new Date(completion.completedAt).toISOString(),
              completion.status,
              completion.error ?? null,
              instanceId,
              new Date(completion.nextRunAt).toISOString(),
              new Date(claimedDueAt).toISOString(),
            ],
            );
            if (result.rows.length !== 1) throw new Error(`Scheduler lease was lost: ${row.id}`);
          },
          skip: async (nextRunAt: number, skippedAt: number) => {
            const result = await client.query<{ id: string }>(
            `update slopmissle_scheduler_schedules
             set next_run_at = $4::timestamptz, lease_owner = null, lease_until = null, updated_at = $3::timestamptz
             where id = $1 and next_run_at = $2::timestamptz and lease_owner = $5 and lease_until > now()
             returning id`,
            [row.id, new Date(claimedDueAt).toISOString(), new Date(skippedAt).toISOString(), new Date(nextRunAt).toISOString(), instanceId],
            );
            if (result.rows.length !== 1) throw new Error(`Scheduler lease was lost: ${row.id}`);
          },
          release: () => client.query(
            `update slopmissle_scheduler_schedules set lease_owner = null, lease_until = null
             where id = $1 and lease_owner = $2`,
            [row.id, instanceId],
          ).then(() => undefined),
        };
      });
    },
    async close() { await ownedPool?.end(); },
  };
}

export async function createPostgresSchedulerAdapter(
  options: PostgresSchedulerAdapterOptions,
): Promise<PostgresSchedulerAdapter> {
  const pollIntervalMs = validatePositiveInteger(options.pollIntervalMs ?? 1_000, "pollIntervalMs");
  const batchSize = validatePositiveInteger(options.batchSize ?? 32, "batchSize");
  const store = await createPostgresSchedulerStore(options);
  const runtime = createRuntimeDurableSchedulerAdapter(store, {
    name: store.instanceId,
    pollIntervalMs,
    batchSize,
    maxConcurrency: batchSize,
    ...(options.now ? { now: options.now } : {}),
    ...(options.onError ? { onError: options.onError } : {}),
  });
  return { ...runtime, async close() { await runtime.stop(); await store.close(); } };
}
