import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { validateRuntimeProcessInstance, type RuntimeLeasedProcessStore, type RuntimeProcessInstance } from "@slopmissle/runtime";

export const sqliteProcessSchema = `-- Slopmissle durable process storage for SQLite.
create table if not exists slopmissle_process_instances (
  id text primary key,
  process_id text not null,
  process_name text not null,
  state text not null,
  status text not null check (status in ('running', 'completed', 'compensating', 'compensated', 'failed')),
  version integer not null,
  record text not null check (json_valid(record)),
  runnable_at integer,
  timeout_due_at integer,
  has_pending_activity integer not null default 0,
  lease_owner text,
  lease_until integer,
  created_at integer not null,
  updated_at integer not null
);
create index if not exists slopmissle_process_recovery_idx
  on slopmissle_process_instances (runnable_at, lease_until, id) where runnable_at is not null;
create index if not exists slopmissle_process_timeout_idx
  on slopmissle_process_instances (timeout_due_at, lease_until, id)
  where status = 'running' and timeout_due_at is not null;
`;

export interface SqliteProcessStatement {
  all(...values: unknown[]): Record<string, unknown>[];
  get(...values: unknown[]): Record<string, unknown> | undefined;
  run(...values: unknown[]): { changes?: number | bigint };
}

export interface SqliteProcessClient {
  exec(sql: string): void;
  prepare(sql: string): SqliteProcessStatement;
  close?(): void;
}

export interface SqliteProcessStore extends RuntimeLeasedProcessStore {
  readonly instanceId: string;
  close(): Promise<void>;
}

export interface SqliteProcessStoreOptions {
  client?: SqliteProcessClient;
  path?: string;
  instanceId?: string;
  leaseMs?: number;
  now?: () => number;
  initializeSchema?: boolean;
}

function positive(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
  return value;
}

function decode(row: Record<string, unknown>): RuntimeProcessInstance {
  let parsed: unknown;
  try { parsed = JSON.parse(String(row.record)); }
  catch { throw new Error("Stored SQLite process record is not valid JSON"); }
  return validateRuntimeProcessInstance(parsed);
}

function changed(result: { changes?: number | bigint }): boolean {
  return result.changes !== 0 && result.changes !== 0n;
}

export async function createSqliteProcessStore(options: SqliteProcessStoreOptions): Promise<SqliteProcessStore> {
  if (!options.client && !options.path) throw new Error("SQLite process client or path is required");
  const owned = options.client ? undefined : new DatabaseSync(options.path!);
  const client = (options.client ?? owned) as SqliteProcessClient;
  const instanceId = options.instanceId ?? randomUUID();
  const leaseMs = positive(options.leaseMs ?? 30_000, "leaseMs");
  const now = options.now ?? Date.now;
  const statements = new Map<string, SqliteProcessStatement>();
  const prepare = (sql: string): SqliteProcessStatement => {
    const cached = statements.get(sql);
    if (cached) return cached;
    const statement = client.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };
  if (options.initializeSchema !== false) client.exec(sqliteProcessSchema);

  const list = (predicate: string, values: readonly unknown[]): readonly RuntimeProcessInstance[] =>
    prepare(`select record from slopmissle_process_instances where ${predicate}`).all(...values).map(decode);
  const claim = (
    predicate: string,
    through: number,
    durationMs: number,
    limit: number,
  ): readonly RuntimeProcessInstance[] => {
    positive(durationMs, "leaseMs");
    positive(limit, "limit");
    client.exec("begin immediate");
    try {
      const rows = prepare(`select id, record from slopmissle_process_instances
        where ${predicate} and (lease_until is null or lease_until <= cast((julianday('now') - 2440587.5) * 86400000 as integer))
        order by coalesce(timeout_due_at, runnable_at, updated_at), id limit ?2`).all(through, limit);
      const claimed: RuntimeProcessInstance[] = [];
      for (const row of rows) {
        const result = prepare(`update slopmissle_process_instances set lease_owner = ?2,
          lease_until = cast((julianday('now') - 2440587.5) * 86400000 as integer) + ?3,
          updated_at = max(updated_at, ?4)
          where id = ?1 and (lease_until is null or lease_until <= cast((julianday('now') - 2440587.5) * 86400000 as integer))`).run(
          row.id, instanceId, durationMs, through,
        );
        if (changed(result)) claimed.push(decode(row));
      }
      client.exec("commit");
      return claimed;
    } catch (error) {
      client.exec("rollback");
      throw error;
    }
  };

  return {
    instanceId,
    async insert(instance) {
      return changed(prepare(`insert or ignore into slopmissle_process_instances
        (id, process_id, process_name, state, status, version, record, runnable_at, timeout_due_at,
         has_pending_activity, created_at, updated_at)
        values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`).run(
        instance.id, instance.processId, instance.processName, instance.state, instance.status,
        instance.version, JSON.stringify(instance), instance.runnableAt ?? null,
        instance.timeout?.dueAt ?? null, instance.pendingActivity ? 1 : 0,
        instance.createdAt, instance.updatedAt,
      ));
    },
    async load(id) {
      const row = prepare("select record from slopmissle_process_instances where id = ?1").get(id);
      return row ? decode(row) : undefined;
    },
    async compareAndSet(id, expectedVersion, instance) {
      const ownsWork = instance.pendingActivity !== undefined || instance.status === "compensating";
      return changed(prepare(`update slopmissle_process_instances set
        process_id = ?3, process_name = ?4, state = ?5, status = ?6, version = ?7,
        record = ?8, runnable_at = ?9, timeout_due_at = ?10, has_pending_activity = ?11,
        lease_owner = case when ?12 then ?13 else null end,
        lease_until = case when ?12 then max(
          coalesce(lease_until, 0), cast((julianday('now') - 2440587.5) * 86400000 as integer) + ?14
        ) else null end,
        updated_at = ?15
        where id = ?1 and version = ?2
          and (lease_until is null
            or (lease_owner = ?13 and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer))
            or (lease_owner is not ?13 and lease_until <= cast((julianday('now') - 2440587.5) * 86400000 as integer)))`).run(
        id, expectedVersion, instance.processId, instance.processName, instance.state, instance.status,
        instance.version, JSON.stringify(instance), instance.runnableAt ?? null,
        instance.timeout?.dueAt ?? null, instance.pendingActivity ? 1 : 0, ownsWork ? 1 : 0,
        instanceId, leaseMs, instance.updatedAt,
      ));
    },
    async listRecoverable(limit) {
      positive(limit, "limit");
      return list("status in ('running', 'compensating') order by updated_at, id limit ?1", [limit]);
    },
    async listDueTimeouts(through, limit) {
      positive(limit, "limit");
      return list("status = 'running' and timeout_due_at <= ?1 order by timeout_due_at, id limit ?2", [through, limit]);
    },
    async listRunnable(through, limit) {
      positive(limit, "limit");
      return list("runnable_at <= ?1 order by runnable_at, id limit ?2", [through, limit]);
    },
    async claimRecoverable(through, durationMs, limit) {
      return claim("status in ('running', 'compensating')", through, durationMs, limit);
    },
    async claimDueTimeouts(through, durationMs, limit) {
      return claim("status = 'running' and timeout_due_at <= ?1", through, durationMs, limit);
    },
    async claimRunnable(through, durationMs, limit) {
      return claim("runnable_at <= ?1", through, durationMs, limit);
    },
    async renewLease(id, _leaseUntil) {
      return changed(prepare(`update slopmissle_process_instances set lease_until = max(
          lease_until, cast((julianday('now') - 2440587.5) * 86400000 as integer) + ?3
        ), updated_at = ?4
        where id = ?1 and lease_owner = ?2
          and lease_until > cast((julianday('now') - 2440587.5) * 86400000 as integer)`).run(id, instanceId, leaseMs, now()));
    },
    async releaseLease(id) {
      prepare("update slopmissle_process_instances set lease_owner = null, lease_until = null where id = ?1 and lease_owner = ?2")
        .run(id, instanceId);
    },
    async close() { owned?.close(); },
  };
}
