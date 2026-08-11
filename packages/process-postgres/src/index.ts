import { randomUUID } from "node:crypto";
import { Pool, type PoolConfig } from "pg";
import {
  validateRuntimeProcessInstance,
  type RuntimeLeasedProcessStore,
  type RuntimeProcessInstance,
} from "@slopmissle/runtime";

export const postgresProcessSchema = `-- Slopmissle durable process storage.
create table if not exists slopmissle_process_instances (
  id text primary key,
  process_id text not null,
  process_name text not null,
  state text not null,
  status text not null check (status in ('running', 'completed', 'compensating', 'compensated', 'failed')),
  version integer not null,
  record jsonb not null,
  runnable_at timestamptz,
  timeout_due_at timestamptz,
  has_pending_activity boolean not null default false,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
alter table slopmissle_process_instances add column if not exists runnable_at timestamptz;
create index if not exists slopmissle_process_recovery_idx
  on slopmissle_process_instances (runnable_at, lease_until, id)
  where runnable_at is not null;
create index if not exists slopmissle_process_timeout_idx
  on slopmissle_process_instances (timeout_due_at, lease_until, id)
  where status = 'running' and timeout_due_at is not null;
`;

export interface PostgresProcessQueryResult<Row extends Record<string, unknown> = Record<string, unknown>> {
  rows: Row[];
}

export interface PostgresProcessClient {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PostgresProcessQueryResult<Row>>;
}

export interface PostgresProcessStore extends RuntimeLeasedProcessStore {
  readonly instanceId: string;
  close(): Promise<void>;
}

export interface PostgresProcessStoreOptions {
  connectionString?: string;
  poolConfig?: PoolConfig;
  client?: PostgresProcessClient;
  instanceId?: string;
  leaseMs?: number;
  now?: () => Date;
  initializeSchema?: boolean;
}

interface ProcessRow extends Record<string, unknown> {
  record: RuntimeProcessInstance | string;
}

function positive(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

function decode(row: ProcessRow): RuntimeProcessInstance {
  let parsed: unknown;
  try { parsed = typeof row.record === "string" ? JSON.parse(row.record) : structuredClone(row.record); }
  catch { throw new Error("Stored PostgreSQL process record is not decodable"); }
  return validateRuntimeProcessInstance(parsed);
}

function encoded(instance: RuntimeProcessInstance): string {
  return JSON.stringify(instance);
}

function timeoutDate(instance: RuntimeProcessInstance): string | null {
  return instance.timeout ? new Date(instance.timeout.dueAt).toISOString() : null;
}

function runnableDate(instance: RuntimeProcessInstance): string | null {
  return instance.runnableAt === undefined ? null : new Date(instance.runnableAt).toISOString();
}

export async function createPostgresProcessStore(
  options: PostgresProcessStoreOptions,
): Promise<PostgresProcessStore> {
  if (!options.client && !options.connectionString && !options.poolConfig) {
    throw new Error("PostgreSQL process connection configuration is required");
  }
  const ownedPool = options.client
    ? undefined
    : new Pool({
        ...options.poolConfig,
        ...(options.connectionString ? { connectionString: options.connectionString } : {}),
      });
  const client = (options.client ?? ownedPool) as PostgresProcessClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = positive(options.leaseMs ?? 30_000, "leaseMs");

  if (options.initializeSchema !== false) await client.query(postgresProcessSchema);

  const list = async (predicate: string, values: readonly unknown[]): Promise<readonly RuntimeProcessInstance[]> => {
    const result = await client.query<ProcessRow>(
      `select record from slopmissle_process_instances where ${predicate}`,
      values,
    );
    return result.rows.map(decode);
  };

  const claim = async (
    predicate: string,
    through: number,
    leaseMs: number,
    limit: number,
  ): Promise<readonly RuntimeProcessInstance[]> => {
    positive(leaseMs, "leaseMs");
    positive(limit, "limit");
    const reference = new Date(through).toISOString();
    const result = await client.query<ProcessRow>(
      `with candidates as (
         select id from slopmissle_process_instances
         where ${predicate}
           and (lease_until is null or lease_until <= now())
         order by coalesce(timeout_due_at, updated_at), id
         for update skip locked
         limit $2
       )
       update slopmissle_process_instances as instance
       set lease_owner = $3,
           lease_until = now() + ($4::integer * interval '1 millisecond'),
           updated_at = greatest(instance.updated_at, $1::timestamptz)
       from candidates
       where instance.id = candidates.id
       returning instance.record`,
      [reference, limit, instanceId, leaseMs],
    );
    return result.rows.map(decode);
  };

  return {
    instanceId,
    async insert(instance) {
      const result = await client.query<{ id: string }>(
        `insert into slopmissle_process_instances
           (id, process_id, process_name, state, status, version, record, runnable_at, timeout_due_at,
            has_pending_activity, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::timestamptz, $9::timestamptz, $10,
                 $11::timestamptz, $12::timestamptz)
         on conflict (id) do nothing
         returning id`,
        [
          instance.id,
          instance.processId,
          instance.processName,
          instance.state,
          instance.status,
          instance.version,
          encoded(instance),
          runnableDate(instance),
          timeoutDate(instance),
          instance.pendingActivity !== undefined,
          new Date(instance.createdAt).toISOString(),
          new Date(instance.updatedAt).toISOString(),
        ],
      );
      return result.rows.length === 1;
    },
    async load(id) {
      const result = await client.query<ProcessRow>(
        "select record from slopmissle_process_instances where id = $1",
        [id],
      );
      const row = result.rows[0];
      return row ? decode(row) : undefined;
    },
    async compareAndSet(id, expectedVersion, instance) {
      const ownsWork = instance.pendingActivity !== undefined || instance.status === "compensating";
      const result = await client.query<{ id: string }>(
        `update slopmissle_process_instances
         set process_id = $3, process_name = $4, state = $5, status = $6,
             version = $7, record = $8::jsonb, runnable_at = $9::timestamptz,
             timeout_due_at = $10::timestamptz, has_pending_activity = $11,
             lease_owner = case when $12 then $13 else null end,
             lease_until = case when $12 then greatest(
               coalesce(lease_until, now()), now() + ($14::integer * interval '1 millisecond')
             ) else null end,
             updated_at = $15::timestamptz
         where id = $1 and version = $2
           and (lease_until is null
             or (lease_owner = $13 and lease_until > now())
             or (lease_owner is distinct from $13 and lease_until <= now()))
         returning id`,
        [
          id,
          expectedVersion,
          instance.processId,
          instance.processName,
          instance.state,
          instance.status,
          instance.version,
          encoded(instance),
          runnableDate(instance),
          timeoutDate(instance),
          instance.pendingActivity !== undefined,
          ownsWork,
          instanceId,
          leaseMs,
          new Date(instance.updatedAt).toISOString(),
        ],
      );
      return result.rows.length === 1;
    },
    listRecoverable(limit) {
      positive(limit, "limit");
      return list(
        "status in ('running', 'compensating') order by updated_at, id limit $1",
        [limit],
      );
    },
    listDueTimeouts(through, limit) {
      positive(limit, "limit");
      return list(
        "status = 'running' and timeout_due_at <= $1::timestamptz order by timeout_due_at, id limit $2",
        [new Date(through).toISOString(), limit],
      );
    },
    listRunnable(through, limit) {
      positive(limit, "limit");
      return list(
        "runnable_at <= $1::timestamptz order by runnable_at, id limit $2",
        [new Date(through).toISOString(), limit],
      );
    },
    claimRecoverable(through, leaseMs, limit) {
      return claim("status in ('running', 'compensating')", through, leaseMs, limit);
    },
    claimDueTimeouts(through, leaseMs, limit) {
      return claim("status = 'running' and timeout_due_at <= $1::timestamptz", through, leaseMs, limit);
    },
    claimRunnable(through, leaseMs, limit) {
      return claim("runnable_at <= $1::timestamptz", through, leaseMs, limit);
    },
    async renewLease(id, _leaseUntil) {
      const result = await client.query<{ id: string }>(
        `update slopmissle_process_instances
         set lease_until = greatest(lease_until, now() + ($3::integer * interval '1 millisecond')), updated_at = now()
         where id = $1 and lease_owner = $2::text and lease_until > now()
         returning id`,
        [id, instanceId, leaseMs],
      );
      return result.rows.length === 1;
    },
    async releaseLease(id) {
      await client.query(
        `update slopmissle_process_instances
         set lease_owner = null, lease_until = null
         where id = $1 and lease_owner = $2`,
        [id, instanceId],
      );
    },
    async close() {
      await ownedPool?.end();
    },
  };
}
