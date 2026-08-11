import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createRuntimeDurableSchedulerAdapter,
  type RuntimeSchedulerAdapter,
  type RuntimeSchedulerWorkStore,
} from "@slopmissle/runtime";

export const sqliteSchedulerSchema = `-- Slopmissle durable scheduler storage for SQLite.
create table if not exists slopmissle_scheduler_schedules (
  id text primary key,
  definition text not null check (json_valid(definition)),
  next_run_at integer not null,
  lease_owner text,
  lease_until integer,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists slopmissle_scheduler_due_idx on slopmissle_scheduler_schedules (next_run_at, lease_until, id);
create table if not exists slopmissle_scheduler_occurrences (
  schedule_id text not null references slopmissle_scheduler_schedules(id) on delete cascade,
  due_at integer not null,
  occurrence_id text not null unique,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  lease_owner text not null,
  attempts integer not null default 1,
  started_at integer not null,
  completed_at integer,
  error text,
  primary key (schedule_id, due_at)
);
create index if not exists slopmissle_scheduler_occurrences_status_idx
  on slopmissle_scheduler_occurrences (status, started_at);
`;

export interface SqliteSchedulerStatement {
  all(...values: unknown[]): Record<string, unknown>[];
  run(...values: unknown[]): { changes?: number | bigint };
}

export interface SqliteSchedulerClient {
  exec(sql: string): void;
  prepare(sql: string): SqliteSchedulerStatement;
  close?(): void;
}

export interface SqliteSchedulerStore extends RuntimeSchedulerWorkStore {
  readonly instanceId: string;
  readonly leaseMs: number;
  close(): Promise<void>;
}

export interface SqliteSchedulerAdapter extends RuntimeSchedulerAdapter {
  close(): Promise<void>;
}

export interface SqliteSchedulerOptions {
  client?: SqliteSchedulerClient;
  path?: string;
  instanceId?: string;
  pollIntervalMs?: number;
  leaseMs?: number;
  batchSize?: number;
  now?: () => Date;
  onError?: (error: Error) => void;
  initializeSchema?: boolean;
}

function positive(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

function changed(result: { changes?: number | bigint }): boolean {
  return result.changes !== 0 && result.changes !== 0n;
}

export const minimumSqliteSchedulerLeaseMs = 3_000;

export async function createSqliteSchedulerStore(options: SqliteSchedulerOptions): Promise<SqliteSchedulerStore> {
  if (!options.client && !options.path) throw new Error("SQLite scheduler client or path is required");
  const owned = options.client ? undefined : new DatabaseSync(options.path!);
  const client = (options.client ?? owned) as SqliteSchedulerClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = positive(options.leaseMs ?? 300_000, "leaseMs");
  if (leaseMs < minimumSqliteSchedulerLeaseMs) {
    throw new Error(`leaseMs must be at least ${minimumSqliteSchedulerLeaseMs} so heartbeats can renew it safely`);
  }
  const now = options.now ?? (() => new Date());
  const statements = new Map<string, SqliteSchedulerStatement>();
  const prepare = (sql: string): SqliteSchedulerStatement => {
    const cached = statements.get(sql);
    if (cached) return cached;
    const statement = client.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };
  if (options.initializeSchema !== false) client.exec(sqliteSchedulerSchema);

  return {
    instanceId,
    leaseMs,
    async upsert(schedule, nextRunAt) {
      const current = now().getTime();
      prepare(`insert into slopmissle_scheduler_schedules (id, definition, next_run_at, created_at, updated_at)
        values (?1, ?2, ?3, ?4, ?4)
        on conflict (id) do update set
          definition = excluded.definition,
          next_run_at = case
            when json_extract(slopmissle_scheduler_schedules.definition, '$.timing') is not json_extract(excluded.definition, '$.timing')
              or json_extract(slopmissle_scheduler_schedules.definition, '$.expression') is not json_extract(excluded.definition, '$.expression')
              or json_extract(slopmissle_scheduler_schedules.definition, '$.timezone') is not json_extract(excluded.definition, '$.timezone')
            then excluded.next_run_at else slopmissle_scheduler_schedules.next_run_at end,
          updated_at = excluded.updated_at`).run(schedule.id, JSON.stringify(schedule), nextRunAt, current);
    },
    async claim(scheduleIds, context) {
      if (scheduleIds.length === 0) return [];
      client.exec("begin immediate");
      try {
        const placeholders = scheduleIds.map((_, index) => `?${index + 1}`).join(", ");
        const nowIndex = scheduleIds.length + 1;
        const limitIndex = scheduleIds.length + 2;
        const rows = prepare(`select id, next_run_at from slopmissle_scheduler_schedules
          where id in (${placeholders}) and next_run_at <= ?${nowIndex}
            and (lease_until is null or lease_until <= cast((julianday('now') - 2440587.5) * 86400000 as integer))
          order by next_run_at, id limit ?${limitIndex}`).all(...scheduleIds, context.now, context.limit);
        const claimed: Array<{ id: string; dueAt: number }> = [];
        for (const row of rows) {
          const result = prepare(`update slopmissle_scheduler_schedules set lease_owner = ?2,
            lease_until = cast((julianday('now') - 2440587.5) * 86400000 as integer) + ?3, updated_at = ?4
            where id = ?1 and (lease_until is null or lease_until <= cast((julianday('now') - 2440587.5) * 86400000 as integer))`).run(
            row.id, instanceId, leaseMs, context.now,
          );
          if (changed(result)) claimed.push({ id: String(row.id), dueAt: Number(row.next_run_at) });
        }
        client.exec("commit");
        return claimed.map((row) => ({
          scheduleId: row.id,
          dueAt: row.dueAt,
          lease: {
            durationMs: leaseMs,
            renew(_until: number) {
              return changed(prepare(`update slopmissle_scheduler_schedules set lease_until = max(
                  lease_until, cast((julianday('now') - 2440587.5) * 86400000 as integer) + ?3
                ), updated_at = ?4
                where id = ?1 and lease_owner = ?2
                  and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer)`).run(row.id, instanceId, leaseMs, now().getTime()));
            },
          },
          begin(occurrenceId: string, occurrenceDueAt: number) {
            const result = prepare(`insert into slopmissle_scheduler_occurrences
              (schedule_id, due_at, occurrence_id, status, lease_owner, started_at)
              select ?1, ?2, ?3, 'running', ?4, ?5 from slopmissle_scheduler_schedules
              where id = ?1 and lease_owner = ?4
                and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer)
              on conflict (schedule_id, due_at) do update set
                status = 'running', lease_owner = excluded.lease_owner,
                attempts = slopmissle_scheduler_occurrences.attempts + 1,
                started_at = excluded.started_at, completed_at = null, error = null`).run(
              row.id, occurrenceDueAt, occurrenceId, instanceId, now().getTime(),
            );
            if (!changed(result)) throw new Error(`Scheduler lease was lost: ${row.id}`);
          },
          complete(completion) {
            client.exec("begin immediate");
            try {
              const occurrence = prepare(`update slopmissle_scheduler_occurrences set status = ?4, completed_at = ?3, error = ?5
                where schedule_id = ?1 and due_at = ?2 and lease_owner = ?6
                  and exists (select 1 from slopmissle_scheduler_schedules where id = ?1 and lease_owner = ?6
                    and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer))`).run(
                row.id, completion.occurrenceDueAt, completion.completedAt, completion.status,
                completion.error ?? null, instanceId,
              );
              if (changed(occurrence)) {
                const schedule = prepare(`update slopmissle_scheduler_schedules set next_run_at = ?3, lease_owner = null,
                  lease_until = null, updated_at = ?4
                  where id = ?1 and next_run_at = ?2 and lease_owner = ?5
                    and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer)`).run(
                  row.id, row.dueAt, completion.nextRunAt, completion.completedAt, instanceId,
                );
                if (!changed(schedule)) throw new Error(`Scheduler lease was lost: ${row.id}`);
              } else {
                throw new Error(`Scheduler lease was lost: ${row.id}`);
              }
              client.exec("commit");
            } catch (error) {
              client.exec("rollback");
              throw error;
            }
          },
          skip(nextRunAt: number, skippedAt: number) {
            const result = prepare(`update slopmissle_scheduler_schedules set next_run_at = ?3, lease_owner = null,
              lease_until = null, updated_at = ?4
              where id = ?1 and next_run_at = ?2 and lease_owner = ?5
                and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer)`).run(
              row.id, row.dueAt, nextRunAt, skippedAt, instanceId,
            );
            if (!changed(result)) throw new Error(`Scheduler lease was lost: ${row.id}`);
          },
          release() {
            prepare("update slopmissle_scheduler_schedules set lease_owner = null, lease_until = null where id = ?1 and lease_owner = ?2")
              .run(row.id, instanceId);
          },
        }));
      } catch (error) {
        client.exec("rollback");
        throw error;
      }
    },
    async close() { owned?.close(); },
  };
}

export async function createSqliteSchedulerAdapter(options: SqliteSchedulerOptions): Promise<SqliteSchedulerAdapter> {
  const pollIntervalMs = positive(options.pollIntervalMs ?? 1_000, "pollIntervalMs");
  const batchSize = positive(options.batchSize ?? 32, "batchSize");
  const store = await createSqliteSchedulerStore(options);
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
